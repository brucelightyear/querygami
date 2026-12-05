"""Construction du modèle relationnel intermédiaire à partir de l'AST SQLGlot.

Chaque bloc SELECT est traduit selon l'ordre logique :
sources → jointures → WHERE → agrégation → HAVING → fenêtrage → QUALIFY
→ projection → DISTINCT → ORDER BY → LIMIT/OFFSET.

Il s'agit d'un plan logique : il ne prétend pas refléter l'ordre d'exécution du moteur.
Toute construction non reconnue produit un nœud UNSUPPORTED et un diagnostic,
jamais une omission silencieuse.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Iterator

from sqlglot import exp
from sqlglot.tokens import TokenType

from app.config import Settings
from app.i18n import t
from app.models.ir import (
    AmbiguousReference,
    AttributeRef,
    ColumnOrigin,
    Diagnostic,
    Edge,
    EdgeKind,
    EdgeRole,
    ExpressionItem,
    LineageEntry,
    LineageFacet,
    Node,
    NodeType,
    OutputAttribute,
    RelationalModel,
    Scope,
    ScopeKind,
    Severity,
    Span,
)
from app.parser.parsing import AnalysisRejected, ParsedSql
from app.relational.context import Ctx, Origins, PlanColumn, ProjectionAlias, QueryPlan, Source

JOIN_TOKENS = (
    TokenType.JOIN,
    TokenType.LEFT,
    TokenType.RIGHT,
    TokenType.FULL,
    TokenType.OUTER,
    TokenType.INNER,
    TokenType.CROSS,
    TokenType.NATURAL,
    TokenType.SEMI,
    TokenType.ANTI,
)
ORDER_TRAIL = (TokenType.DESC, TokenType.ASC)

_ID_PREFIX = {
    NodeType.TABLE_SCAN: "source",
    NodeType.VALUES: "source",
    NodeType.CTE_REF: "cteref",
    NodeType.SUBQUERY: "subquery",
    NodeType.JOIN: "join",
    NodeType.FILTER: "filter",
    NodeType.AGGREGATE: "aggregate",
    NodeType.WINDOW: "window",
    NodeType.PROJECT: "project",
    NodeType.DISTINCT: "distinct",
    NodeType.SORT: "sort",
    NodeType.LIMIT: "limit",
    NodeType.SET_OP: "setop",
    NodeType.RESULT: "result",
    NodeType.UNSUPPORTED: "unsupported",
}

# Arguments d'un SELECT traités explicitement ou sans effet sur le plan logique.
_SELECT_HANDLED = {
    "expressions", "from_", "joins", "where", "group", "having", "qualify", "order",
    "limit", "offset", "distinct", "with_", "windows", "hint", "kind",
}
_SELECT_INFO_ONLY = {
    "locks": ("Clause de verrouillage ignorée (sans effet sur le plan logique).",
              "Locking clause ignored (no effect on the logical plan)."),
    "options": ("Options de requête ignorées (sans effet sur le plan logique).",
                "Query options ignored (no effect on the logical plan)."),
}
_SETOP_HANDLED = {"this", "expression", "distinct", "order", "limit", "offset", "with_"}


@dataclass
class CteInfo:
    name: str
    expression: exp.CTE
    scope_parent: str
    visible: list[dict[str, "CteInfo"]]
    parent_ctx: Ctx | None
    plan: QueryPlan | None = None
    scope_id: str | None = None
    references: int = 0
    recursive: bool = False


def _local_walk(root: exp.Expression) -> Iterator[exp.Expression]:
    """Parcours préfixe qui ne descend pas dans les sous-requêtes (elles sont rendues comme frontières)."""
    stack = [root]
    while stack:
        node = stack.pop()
        yield node
        if node is not root and isinstance(node, (exp.Query, exp.Subquery)):
            continue
        children = list(node.iter_expressions())
        stack.extend(reversed(children))


def _is_boundary(node: exp.Expression) -> bool:
    return isinstance(node, (exp.Query, exp.Subquery))


def _local_columns(root: exp.Expression) -> list[exp.Column]:
    return [n for n in _local_walk(root) if isinstance(n, exp.Column) and not _inside_boundary(n, root)]


def _inside_boundary(node: exp.Expression, root: exp.Expression) -> bool:
    if node is root:
        return False
    p = node.parent
    while p is not None and p is not root:
        if _is_boundary(p):
            return True
        p = p.parent
    return False


def _local_nodes(root: exp.Expression, kind) -> list[exp.Expression]:
    return [n for n in _local_walk(root) if isinstance(n, kind) and n is not root and not _inside_boundary(n, root)] + (
        [root] if isinstance(root, kind) else []
    )


def _aggregates(root: exp.Expression) -> list[exp.AggFunc]:
    out = []
    for n in _local_nodes(root, exp.AggFunc):
        p = n.parent
        in_window = False
        while p is not None and p is not root.parent:
            if isinstance(p, exp.Window):
                in_window = True
                break
            p = p.parent
        if not in_window:
            out.append(n)
    return out


def _contains(root: exp.Expression, kind) -> bool:
    return bool(_local_nodes(root, kind))


class ModelBuilder:
    def __init__(self, parsed: ParsedSql, settings: Settings):
        self.parsed = parsed
        self.dialect = parsed.dialect
        self.loc = parsed.locator
        self.settings = settings
        self.nodes: list[Node] = []
        self.node_index: dict[str, Node] = {}
        self.edges: list[Edge] = []
        self.scopes: list[Scope] = []
        self.diagnostics: list[Diagnostic] = []
        self.counters: dict[str, int] = defaultdict(int)
        self.scope_counter = 0
        self.cte_stack: list[dict[str, CteInfo]] = []
        self.all_ctes: list[CteInfo] = []

    # ------------------------------------------------------------------ utilitaires

    def sql(self, e: exp.Expression | None) -> str:
        return "" if e is None else e.sql(dialect=self.dialect)

    def diag(self, code: str, severity: Severity, message: str, span: Span | None = None, node_id: str | None = None):
        d = Diagnostic(code=code, severity=severity, message=message, span=span, node_id=node_id)
        if d not in self.diagnostics:
            self.diagnostics.append(d)

    def new_scope(self, kind: ScopeKind, name: str | None, parent: str | None) -> str:
        if kind == ScopeKind.ROOT:
            sid = "root"
        else:
            self.scope_counter += 1
            sid = f"{kind.value.lower()}_{self.scope_counter}"
        self.scopes.append(Scope(id=sid, kind=kind, name=name, parent=parent))
        return sid

    def add_node(self, type_: NodeType, label: str, scope: str, inputs: list[tuple[str, EdgeKind, EdgeRole]] = (), **kw) -> Node:
        if type_ == NodeType.RESULT:
            nid = "result"
        else:
            prefix = _ID_PREFIX[type_]
            self.counters[prefix] += 1
            nid = f"{prefix}_{self.counters[prefix]}"
        node = Node(id=nid, type=type_, label=label, scope=scope, inputs=[i[0] for i in inputs], **kw)
        self.nodes.append(node)
        self.node_index[nid] = node
        for source, kind, role in inputs:
            self.edges.append(Edge(source=source, target=nid, kind=kind, role=role))
        if len(self.nodes) > self.settings.max_nodes:
            raise AnalysisRejected(
                [Diagnostic(code="SQL_TOO_COMPLEX", severity=Severity.ERROR,
                            message=t(f"La requête produit plus de {self.settings.max_nodes} opérateurs.",
                                      f"The query produces more than {self.settings.max_nodes} operators."))]
            )
        return node

    def unsupported(self, construct: str, fragment: exp.Expression | None, scope: str,
                    inputs: list[tuple[str, EdgeKind, EdgeRole]] = (), severity: Severity = Severity.WARNING) -> Node:
        span = self.loc.span(fragment) if fragment is not None else None
        node = self.add_node(
            NodeType.UNSUPPORTED, construct, scope, list(inputs),
            parameters={"construct": construct, "fragment": self.sql(fragment)[:2000]},
            span=span,
        )
        self.diag("UNSUPPORTED_CONSTRUCT", severity,
                  t(f"Construction non prise en charge : {construct}. Elle est représentée par une cellule rouge ; "
                    "le reste de la requête est conservé.",
                    f"Unsupported construct: {construct}. It is shown as a red cell; the rest of the query is kept."),
                  span, node.id)
        return node

    # ------------------------------------------------------------------ point d'entrée

    def build(self) -> tuple[RelationalModel | None, list[LineageEntry], list[Diagnostic]]:
        statements = self.parsed.statements
        if len(statements) > 1:
            self.diag("MULTIPLE_STATEMENTS", Severity.INFO,
                      t(f"{len(statements)} instructions détectées : seule la première est représentée.",
                        f"{len(statements)} statements found: only the first one is represented."))
        stmt = statements[0]
        root_scope = self.new_scope(ScopeKind.ROOT, None, None)

        sink_label = None
        query: exp.Expression | None = None
        if isinstance(stmt, exp.Query):
            query = stmt
        elif isinstance(stmt, exp.Insert) and isinstance(stmt.expression, exp.Query):
            query = stmt.expression
            sink_label = f"INSERT INTO {self.sql(stmt.this)}"
        elif isinstance(stmt, exp.Create) and isinstance(stmt.expression, exp.Query):
            query = stmt.expression
            sink_label = f"CREATE {stmt.args.get('kind') or ''} {self.sql(stmt.this)} AS".replace("  ", " ")
        if query is None:
            kind = type(stmt).__name__.upper()
            self.diag("UNSUPPORTED_STATEMENT", Severity.ERROR,
                      t(f"Instruction non prise en charge : {kind}. Seules les requêtes SELECT (et leurs combinaisons) "
                        "sont représentées dans cette version.",
                        f"Unsupported statement: {kind}. Only SELECT queries (and their combinations) "
                        "are represented in this version."), self.loc.span(stmt))
            return None, [], self.diagnostics

        plan = self.build_query(query, root_scope, None)
        chain = self._tail_chain(plan.root)
        producer = self.node_index[chain[-1]]
        result = self.add_node(
            NodeType.RESULT, t("RÉSULTAT", "RESULT"), root_scope, [(plan.root, EdgeKind.DATA, EdgeRole.INPUT)],
            output_attributes=[a.model_copy() for a in producer.output_attributes] or self._result_attributes(plan),
        )
        final = result.id
        if sink_label:
            sink = self.unsupported(sink_label.strip(), stmt.this, root_scope,
                                    [(result.id, EdgeKind.DATA, EdgeRole.INPUT)])
            self.diag("PARTIAL_STATEMENT", Severity.WARNING,
                      t("Seule la partie SELECT de l'instruction est représentée ; l'écriture des données ne l'est pas.",
                        "Only the SELECT part of the statement is represented; the data write is not."),
                      node_id=sink.id)
            final = sink.id

        for cte in self.all_ctes:
            if cte.references == 0:
                self.diag("CTE_UNUSED", Severity.INFO, t(f"La CTE « {cte.name} » n'est pas utilisée ; elle n'est pas représentée.",
                            f"CTE “{cte.name}” is not used; it is not represented."),
                          self.loc.span(cte.expression.args.get("alias")))

        lineage = self._lineage(plan, result.id)
        from app.business.phrases import describe

        for node in self.nodes:
            node.business = describe(node, self.node_index)
        model = RelationalModel(dialect=self.dialect, nodes=self.nodes, edges=self.edges, scopes=self.scopes, outputs=[final])
        return model, lineage, self.diagnostics

    def _result_attributes(self, plan: QueryPlan) -> list[OutputAttribute]:
        return [OutputAttribute(name=c.name, expression=c.name, kind="COLUMN") for c in plan.columns]

    # ------------------------------------------------------------------ requêtes

    def build_query(self, q: exp.Expression, scope: str, parent_ctx: Ctx | None) -> QueryPlan:
        if isinstance(q, exp.Subquery):
            return self.build_query(q.this, scope, parent_ctx)
        pushed = self._push_ctes(q, scope, parent_ctx)
        try:
            if isinstance(q, exp.Select):
                return self.build_select(q, scope, parent_ctx)
            if isinstance(q, exp.SetOperation):
                return self.build_setop(q, scope, parent_ctx)
            node = self.unsupported(type(q).__name__.upper(), q, scope)
            return QueryPlan(root=node.id, columns=[], has_star=True)
        finally:
            if pushed:
                self.cte_stack.pop()

    def _push_ctes(self, q: exp.Expression, scope: str, parent_ctx: Ctx | None) -> bool:
        with_ = q.args.get("with_")
        if not with_:
            return False
        frame: dict[str, CteInfo] = {}
        recursive = bool(with_.args.get("recursive"))
        for cte in with_.expressions:
            name = cte.alias_or_name
            info = CteInfo(
                name=name, expression=cte, scope_parent=scope,
                visible=[dict(f) for f in self.cte_stack] + [dict(frame)],
                parent_ctx=parent_ctx,
            )
            if recursive and any(
                isinstance(t, exp.Table) and not t.args.get("db") and t.name.lower() == name.lower()
                for t in cte.this.find_all(exp.Table)
            ):
                info.recursive = True
            frame[name.lower()] = info
            self.all_ctes.append(info)
        self.cte_stack.append(frame)
        return True

    def _lookup_cte(self, name: str) -> CteInfo | None:
        for frame in reversed(self.cte_stack):
            if name.lower() in frame:
                return frame[name.lower()]
        return None

    def _materialize_cte(self, cte: CteInfo) -> QueryPlan:
        if cte.plan is not None:
            return cte.plan
        cte.scope_id = self.new_scope(ScopeKind.CTE, cte.name, cte.scope_parent)
        if cte.recursive:
            node = self.unsupported(t(f"CTE récursive {cte.name}", f"recursive CTE {cte.name}"), cte.expression, cte.scope_id)
            cte.plan = QueryPlan(root=node.id, columns=[], has_star=True)
            return cte.plan
        saved = self.cte_stack
        self.cte_stack = cte.visible
        try:
            plan = self.build_query(cte.expression.this, cte.scope_id, cte.parent_ctx)
        finally:
            self.cte_stack = saved
        alias_cols = [c.name for c in (cte.expression.args.get("alias").columns if cte.expression.args.get("alias") else [])]
        if alias_cols:
            plan = self._rename(plan, alias_cols)
        cte.plan = plan
        return plan

    @staticmethod
    def _rename(plan: QueryPlan, names: list[str]) -> QueryPlan:
        cols = [PlanColumn(name=n, value=plan.columns[i].value if i < len(plan.columns) else Origins())
                for i, n in enumerate(names)]
        return QueryPlan(root=plan.root, columns=cols, has_star=False, rows=plan.rows, context=plan.context,
                         correlated=plan.correlated)

    # ------------------------------------------------------------------ sources

    def build_source(self, src: exp.Expression, scope: str, ctx: Ctx) -> Source:
        alias_expr = src.args.get("alias")
        alias = src.alias_or_name if hasattr(src, "alias_or_name") else ""

        if isinstance(src, exp.Table) and isinstance(src.this, exp.Identifier):
            source = self._table_source(src, scope, ctx)
        elif isinstance(src, exp.Subquery):
            sub_scope = self.new_scope(ScopeKind.SUBQUERY, src.alias or None, scope)
            plan = self.build_query(src.this, sub_scope, ctx.parent)
            if alias_expr is not None and alias_expr.columns:
                plan = self._rename(plan, [c.name for c in alias_expr.columns])
            node = self.add_node(
                NodeType.SUBQUERY, src.alias or t("(sous-requête)", "(subquery)"), scope,
                [(plan.root, EdgeKind.DATA, EdgeRole.INPUT)], alias=src.alias or None,
                parameters={"scope": sub_scope},
                output_attributes=[OutputAttribute(name=c.name, expression=c.name, kind="COLUMN") for c in plan.columns],
                span=self.loc.span(alias_expr) if alias_expr is not None else None,
            )
            source = Source(alias=src.alias or node.id, kind="subquery", node_id=node.id, plan=plan,
                            columns=None if plan.has_star else [c.name for c in plan.columns])
        elif isinstance(src, exp.Values):
            cols = [c.name for c in alias_expr.columns] if alias_expr is not None and alias_expr.columns else []
            node = self.add_node(
                NodeType.VALUES, "VALUES", scope, alias=alias or None,
                parameters={"rows": len(src.expressions), "columns": cols},
                span=self.loc.span(src),
            )
            source = Source(alias=alias or node.id, kind="values", node_id=node.id, columns=cols)
        else:
            construct = {exp.Lateral: "LATERAL", exp.Unnest: "UNNEST"}.get(type(src), f"source {type(src).__name__}")
            if isinstance(src, exp.Table):
                construct = t("fonction table", "table function")
            node = self.unsupported(construct, src, scope)
            source = Source(alias=alias or node.id, kind="unsupported", node_id=node.id)

        # PIVOT / UNPIVOT / TABLESAMPLE attachés à la source
        pivots = src.args.get("pivots") or []
        for pivot in pivots:
            construct = "UNPIVOT" if pivot.args.get("unpivot") else "PIVOT"
            node = self.unsupported(construct, pivot, scope, [(source.node_id, EdgeKind.DATA, EdgeRole.INPUT)])
            p_alias = pivot.alias or source.alias
            source = Source(alias=p_alias, kind="unsupported", node_id=node.id)
        if src.args.get("sample"):
            node = self.unsupported("TABLESAMPLE", src.args["sample"], scope, [(source.node_id, EdgeKind.DATA, EdgeRole.INPUT)])
            source = Source(alias=source.alias, kind="unsupported", node_id=node.id)
        return source

    def _table_source(self, t: exp.Table, scope: str, ctx: Ctx) -> Source:
        name = t.name
        parts = [p for p in (t.args.get("catalog"), t.args.get("db")) if p is not None]
        alias = t.alias or None
        cte = self._lookup_cte(name) if not parts else None
        if cte is not None:
            plan = self._materialize_cte(cte)
            cte.references += 1
            node = self.add_node(
                NodeType.CTE_REF, name, scope, [(plan.root, EdgeKind.DATA, EdgeRole.INPUT)], alias=alias,
                parameters={"cte": cte.name, "reference": cte.references, "cteScope": cte.scope_id},
                output_attributes=[OutputAttribute(name=c.name, expression=c.name, kind="COLUMN") for c in plan.columns],
                span=self.loc.span(t),
            )
            return Source(alias=alias or name, kind="cte", node_id=node.id, table=name, plan=plan,
                          columns=None if plan.has_star else [c.name for c in plan.columns])
        full = ".".join([p.name for p in parts] + [name])
        node = self.add_node(
            NodeType.TABLE_SCAN, full, scope, alias=alias,
            parameters={"table": name, "schema": t.args["db"].name if t.args.get("db") else None,
                        "catalog": t.args["catalog"].name if t.args.get("catalog") else None},
            span=self.loc.span(t),
        )
        return Source(alias=alias or name, kind="table", node_id=node.id, table=full)

    # ------------------------------------------------------------------ résolution des colonnes

    def source_column(self, src: Source, column: str, reference: str) -> tuple[Origins, AttributeRef]:
        o = Origins()
        o.nodes.add(src.node_id)
        if src.kind == "table":
            o.add_column(ColumnOrigin(table=src.table or src.alias, column=column, node_id=src.node_id))
            return o, AttributeRef(reference=reference, table=src.table, column=column)
        if src.kind in ("cte", "subquery", "setop") and src.plan is not None:
            pc = src.plan.column(column)
            if pc is not None:
                o.merge(pc.value)
            else:
                reason = (t(f"la colonne provient d'un SELECT * dans « {src.alias} » ; son origine dépend du schéma",
                            f"the column comes from a SELECT * in “{src.alias}”; its origin depends on the schema")
                          if src.plan.has_star else
                          t(f"colonne introuvable dans « {src.alias} »", f"column not found in “{src.alias}”"))
                o.ambiguities.append(AmbiguousReference(reference=reference, candidates=[src.alias], reason=reason))
                if not src.plan.has_star:
                    self.diag("COLUMN_NOT_FOUND", Severity.WARNING,
                              t(f"La colonne « {column} » n'existe pas dans « {src.alias} ».",
                                f"Column “{column}” does not exist in “{src.alias}”."))
            return o, AttributeRef(reference=reference, table=src.table or src.alias, column=column)
        if src.kind == "unsupported":
            o.ambiguities.append(AmbiguousReference(reference=reference, candidates=[src.alias],
                                                    reason=t("la source n'est pas prise en charge", "the source is not supported")))
        return o, AttributeRef(reference=reference, table=src.alias, column=column)

    def resolve_column(self, col: exp.Column, ctx: Ctx, allow_alias: bool = False) -> tuple[Origins, AttributeRef]:
        reference = self.sql(col)
        name = col.name
        qualifier = col.table

        if isinstance(col.this, exp.Star):
            return self._resolve_star(ctx, qualifier, reference)

        if qualifier:
            current: Ctx | None = ctx
            depth = 0
            while current is not None:
                src = current.find(qualifier)
                if src is not None:
                    o, ref = self.source_column(src, name, reference)
                    if depth > 0:
                        ref.correlated = True
                        self._mark_correlated(ctx, depth, reference)
                    return o, ref
                current = current.parent
                depth += 1
            self.diag("UNKNOWN_RELATION", Severity.WARNING, t(f"Relation inconnue dans la référence « {reference} ».",
                        f"Unknown relation in reference “{reference}”."),
                      self.loc.span(col))
            o = Origins()
            o.ambiguities.append(AmbiguousReference(reference=reference, candidates=[], reason=t("relation inconnue", "unknown relation")))
            return o, AttributeRef(reference=reference, column=name, ambiguous=True)

        # Alias de projection (ORDER BY, GROUP BY, HAVING, QUALIFY)
        if allow_alias and name.lower() in ctx.aliases:
            pa = ctx.aliases[name.lower()]
            if not pa.is_plain_same_column:
                return pa.value.copy(), AttributeRef(reference=reference, column=name)

        current = ctx
        depth = 0
        while current is not None:
            if current.sources:
                known = [s for s in current.sources if s.knows(name) is True]
                unknown = [s for s in current.sources if s.knows(name) is None]
                if len(current.sources) == 1 and (known or unknown):
                    chosen = current.sources[0]
                elif len(known) == 1 and not unknown:
                    chosen = known[0]
                elif known or unknown:
                    candidates = [s.alias for s in known + unknown]
                    o = Origins()
                    for s in known + unknown:
                        o.nodes.add(s.node_id)
                    o.ambiguities.append(AmbiguousReference(
                        reference=reference, candidates=candidates,
                        reason=t("colonne non qualifiée et plusieurs relations possibles sans schéma",
                                 "unqualified column and several possible relations without a schema")))
                    return o, AttributeRef(reference=reference, column=name, ambiguous=True,
                                           candidates=[self._source_label(s) for s in known + unknown])
                else:
                    chosen = None
                if chosen is not None:
                    o, ref = self.source_column(chosen, name, reference)
                    if depth > 0:
                        ref.correlated = True
                        self._mark_correlated(ctx, depth, reference)
                    return o, ref
            current = current.parent
            depth += 1

        o = Origins()
        if not ctx.sources and ctx.parent is None:
            reason = t("aucune relation dans la portée", "no relation in scope")
        else:
            reason = t("colonne introuvable dans les relations connues", "column not found in the known relations")
        o.ambiguities.append(AmbiguousReference(reference=reference, candidates=[], reason=reason))
        return o, AttributeRef(reference=reference, column=name, ambiguous=True)

    @staticmethod
    def _source_label(s: Source) -> str:
        return s.table or s.alias

    def _mark_correlated(self, ctx: Ctx, depth: int, reference: str):
        current = ctx
        for _ in range(depth):
            if current is None:
                break
            if reference not in current.correlated:
                current.correlated.append(reference)
            current = current.parent

    def _resolve_star(self, ctx: Ctx, qualifier: str, reference: str) -> tuple[Origins, AttributeRef]:
        o = Origins()
        sources = [ctx.find(qualifier)] if qualifier else ctx.sources
        for s in sources:
            if s is None:
                continue
            o.nodes.add(s.node_id)
            if s.plan is not None and not s.plan.has_star:
                for c in s.plan.columns:
                    o.merge(c.value)
            else:
                o.ambiguities.append(AmbiguousReference(
                    reference=reference, candidates=[self._source_label(s)],
                    reason=t(f"les colonnes de « {self._source_label(s)} » dépendent du schéma de la base",
                             f"the columns of “{self._source_label(s)}” depend on the database schema")))
        return o, AttributeRef(reference=reference, table=qualifier or None, column="*")

    def expression_origins(self, e: exp.Expression, ctx: Ctx, allow_alias: bool = False) -> tuple[Origins, list[AttributeRef]]:
        o = Origins()
        refs: list[AttributeRef] = []
        for col in _local_columns(e):
            co, ref = self.resolve_column(col, ctx, allow_alias)
            o.merge(co)
            if ref not in refs:
                refs.append(ref)
        return o, refs

    # ------------------------------------------------------------------ sous-requêtes de prédicat

    def predicate_subqueries(self, e: exp.Expression) -> list[tuple[exp.Expression, EdgeRole, exp.Expression]]:
        """Retourne (requête, rôle, expression englobante) pour chaque sous-requête directe."""
        found = []
        for n in _local_walk(e):
            if n is e or not _is_boundary(n) or _inside_boundary(n, e):
                continue
            parent = n.parent
            if isinstance(n, exp.Subquery):
                query = n.this
                if isinstance(parent, exp.In):
                    role = EdgeRole.ANTI if isinstance(parent.parent, exp.Not) else EdgeRole.SEMI
                    found.append((query, role, parent))
                elif isinstance(parent, (exp.Any, exp.All)):
                    found.append((query, EdgeRole.SEMI, parent.parent or parent))
                elif isinstance(parent, exp.Exists):
                    role = EdgeRole.ANTI if isinstance(parent.parent, exp.Not) else EdgeRole.SEMI
                    found.append((query, role, parent))
                else:
                    found.append((query, EdgeRole.SCALAR, n))
            elif isinstance(parent, exp.Exists):
                role = EdgeRole.ANTI if isinstance(parent.parent, exp.Not) else EdgeRole.SEMI
                found.append((n, role, parent))
            else:
                found.append((n, EdgeRole.SCALAR, n))
        return found

    def build_predicate_subqueries(self, e: exp.Expression, scope: str, ctx: Ctx):
        inputs, infos, plans = [], [], []
        for query, role, holder in self.predicate_subqueries(e):
            sub_scope = self.new_scope(ScopeKind.SUBQUERY, None, scope)
            sub_ctx_parent = ctx
            plan = self.build_query(query, sub_scope, sub_ctx_parent)
            inputs.append((plan.root, EdgeKind.PREDICATE, role))
            kind = {"SEMI": "EXISTS / IN", "ANTI": "NOT EXISTS / NOT IN", "SCALAR": t("SCALAIRE", "SCALAR")}[role.value]
            if isinstance(holder, exp.Exists):
                kind = "NOT EXISTS" if role == EdgeRole.ANTI else "EXISTS"
            elif isinstance(holder, exp.In):
                kind = "NOT IN" if role == EdgeRole.ANTI else "IN"
            infos.append({"role": role.value, "kind": kind, "expression": self.sql(holder)[:500],
                          "correlated": bool(plan.correlated), "correlatedReferences": plan.correlated,
                          "input": plan.root, "scope": sub_scope})
            if plan.correlated:
                outer_refs = [r for r in plan.correlated if r not in ctx.correlated]
                self.diag("CORRELATED_SUBQUERY", Severity.INFO,
                          t(f"Sous-requête corrélée ({', '.join(plan.correlated)}) : elle est représentée comme une "
                            "convergence ; la corrélation est détaillée dans l'inspection.",
                            f"Correlated subquery ({', '.join(plan.correlated)}): it is shown as a convergence; "
                            "the correlation is detailed in the inspection panel."), self.loc.span(holder))
                if any(r in ctx.correlated for r in plan.correlated) or outer_refs != plan.correlated:
                    self.diag("COMPLEX_CORRELATION", Severity.WARNING,
                              t("Corrélation sur plusieurs niveaux : la représentation est simplifiée.",
                                "Correlation across several levels: the representation is simplified."), self.loc.span(holder))
            plans.append(plan)
        return inputs, infos, plans

    # ------------------------------------------------------------------ SELECT

    def build_select(self, sel: exp.Select, scope: str, parent_ctx: Ctx | None) -> QueryPlan:
        ctx = Ctx(parent=parent_ctx)
        rows = Origins()
        context = Origins()

        for key, value in sel.args.items():
            if value in (None, [], False) or key in _SELECT_HANDLED:
                continue
            if key in _SELECT_INFO_ONLY:
                self.diag("IGNORED_CLAUSE", Severity.INFO, t(*_SELECT_INFO_ONLY[key]))

        # Sources
        from_ = sel.args.get("from_")
        if from_ is not None:
            first = self.build_source(from_.this, scope, ctx)
            ctx.sources.append(first)
            current = first.node_id
        else:
            node = self.add_node(NodeType.VALUES, t("(ligne unique)", "(single row)"), scope, parameters={"implicit": True, "rows": 1})
            current = node.id

        # Jointures
        for join in sel.args.get("joins") or []:
            current = self._build_join(join, current, scope, ctx, rows)

        # Clauses non prises en charge positionnées après les sources
        for key, label in (("laterals", "LATERAL VIEW"), ("match", "MATCH_RECOGNIZE"), ("connect", "CONNECT BY"),
                           ("prewhere", "PREWHERE")):
            value = sel.args.get(key)
            if value:
                frag = value[0] if isinstance(value, list) else value
                node = self.unsupported(label, frag, scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)])
                current = node.id

        # WHERE
        where = sel.args.get("where")
        if where is not None:
            current = self._build_filter(where.this, "WHERE", current, scope, ctx, rows, TokenType.WHERE, False)

        projections = list(sel.expressions)
        having = sel.args.get("having")
        qualify = sel.args.get("qualify")
        order = sel.args.get("order")

        # Alias de projection, nécessaires à ORDER BY / HAVING / GROUP BY
        for p in projections:
            if isinstance(p, exp.Alias):
                is_plain = isinstance(p.this, exp.Column) and p.this.name.lower() == p.alias.lower()
                early, _ = self.expression_origins(p.this, ctx)
                ctx.aliases[p.alias.lower()] = ProjectionAlias(self.sql(p.this), early, is_plain)

        # Agrégation
        group = sel.args.get("group")
        agg_holders = projections + [x for x in (having, qualify, order) if x is not None]
        aggregates: list[exp.AggFunc] = []
        for h in agg_holders:
            for a in _aggregates(h):
                if self.sql(a) not in [self.sql(x) for x in aggregates]:
                    aggregates.append(a)
        aggregate_node = None
        if group is not None or aggregates:
            current, aggregate_node = self._build_aggregate(sel, group, aggregates, projections, current, scope, ctx, context)

        # HAVING
        if having is not None:
            current = self._build_filter(having.this, "HAVING", current, scope, ctx, rows, TokenType.HAVING, True)

        # Fenêtrage
        windows: list[exp.Window] = []
        for h in projections + [x for x in (qualify, order) if x is not None]:
            for w in _local_nodes(h, exp.Window):
                if self.sql(w) not in [self.sql(x) for x in windows]:
                    windows.append(w)
        window_node = None
        if windows:
            current, window_node = self._build_window(sel, windows, projections, current, scope, ctx, context)

        # QUALIFY
        if qualify is not None:
            current = self._build_filter(qualify.this, "QUALIFY", current, scope, ctx, rows, TokenType.QUALIFY, True)

        # Projection
        current, columns, has_star = self._build_project(projections, current, scope, ctx, aggregate_node, window_node)

        # DISTINCT
        distinct = sel.args.get("distinct")
        if distinct is not None:
            on = distinct.args.get("on")
            on_list = [self.sql(e) for e in (on.expressions if isinstance(on, exp.Tuple) else [on])] if on else []
            node = self.add_node(
                NodeType.DISTINCT, "DISTINCT ON" if on_list else "DISTINCT", scope,
                [(current, EdgeKind.DATA, EdgeRole.INPUT)], parameters={"on": on_list},
                span=self.loc.span(on) if on is not None else None,
            )
            rows.nodes.add(node.id)
            current = node.id

        # ORDER BY
        if order is not None:
            current = self._build_sort(order, current, scope, ctx, context, columns)

        # LIMIT / OFFSET
        current = self._build_limit(sel, current, scope, rows)

        # SELECT INTO (T-SQL) et clauses inconnues
        if sel.args.get("into"):
            node = self.unsupported("SELECT INTO", sel.args["into"], scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)])
            current = node.id
        for key, value in sel.args.items():
            if value in (None, [], False) or key in _SELECT_HANDLED or key in _SELECT_INFO_ONLY:
                continue
            if key in ("laterals", "match", "connect", "prewhere", "into"):
                continue
            frag = value[0] if isinstance(value, list) else value
            if isinstance(frag, exp.Expression):
                node = self.unsupported(f"clause {key.upper()}", frag, scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)])
                current = node.id

        for s in ctx.sources:
            if s.plan is not None:
                rows.merge(s.plan.rows)
                context.merge(s.plan.context)
        return QueryPlan(root=current, columns=columns, has_star=has_star, rows=rows, context=context,
                         correlated=list(ctx.correlated))

    def _build_join(self, join: exp.Join, current: str, scope: str, ctx: Ctx, rows: Origins) -> str:
        left_aliases = [s.alias for s in ctx.sources]
        right = self.build_source(join.this, scope, ctx)
        if isinstance(join.this, exp.Lateral):
            self.diag("LATERAL", Severity.WARNING, t("LATERAL n'est pas pris en charge.", "LATERAL is not supported."))
        side = (join.side or "").upper()
        kind = (join.kind or "").upper()
        method = (join.method or "").upper()
        on = join.args.get("on")
        using = join.args.get("using") or []
        implicit = False
        if kind in ("SEMI", "ANTI"):
            join_type = kind
        elif side == "LEFT":
            join_type = "LEFT"
        elif side == "RIGHT":
            join_type = "RIGHT"
        elif side == "FULL":
            join_type = "FULL"
        elif kind == "CROSS" or (on is None and not using and method != "NATURAL"):
            join_type = "CROSS"
            implicit = kind != "CROSS"
        else:
            join_type = "INNER"
        preserved = {"LEFT": "LEFT", "RIGHT": "RIGHT", "FULL": "BOTH", "SEMI": "LEFT", "ANTI": "LEFT"}.get(join_type, "NONE")
        label = {"FULL": "FULL OUTER JOIN", "SEMI": "SEMI JOIN", "ANTI": "ANTI JOIN"}.get(join_type, f"{join_type} JOIN")
        if method == "NATURAL":
            label = f"NATURAL {label}"

        ctx.sources.append(right)
        attrs: list[AttributeRef] = []
        cond_sql = None
        exprs: list[ExpressionItem] = []
        if on is not None:
            o, attrs = self.expression_origins(on, ctx)
            rows.merge(o)
            cond_sql = self.sql(on)
            exprs.append(ExpressionItem(role="condition", sql=cond_sql, span=self.loc.span(on)))
        using_names = [u.name for u in using]
        for u in using_names:
            for s in (ctx.find(a) for a in left_aliases + [right.alias]):
                if s is None:
                    continue
                if s.knows(u) is not False:
                    o, ref = self.source_column(s, u, f"{s.alias}.{u}")
                    rows.merge(o)
                    attrs.append(ref)
        if using_names:
            cond_sql = f"USING ({', '.join(using_names)})"
            exprs.append(ExpressionItem(role="condition", sql=cond_sql))
        if method == "NATURAL":
            self.diag("NATURAL_JOIN", Severity.INFO,
                      t("NATURAL JOIN : les colonnes de jointure dépendent du schéma et ne peuvent pas être déterminées.",
                        "NATURAL JOIN: the join columns depend on the schema and cannot be determined."))
        node = self.add_node(
            NodeType.JOIN, label, scope,
            [(current, EdgeKind.DATA, EdgeRole.LEFT), (right.node_id, EdgeKind.DATA, EdgeRole.RIGHT)],
            parameters={
                "joinType": join_type, "condition": cond_sql, "using": using_names, "natural": method == "NATURAL",
                "implicit": implicit, "preserved": preserved, "leftRelations": left_aliases,
                "rightRelation": right.alias,
            },
            expressions=exprs, attributes_used=attrs,
            span=self.loc.span(join, leading=JOIN_TOKENS),
        )
        rows.nodes.add(node.id)
        if join_type in ("LEFT", "FULL"):
            ctx.nullable[right.alias.lower()] = node.id
        if join_type in ("RIGHT", "FULL"):
            for a in left_aliases:
                ctx.nullable[a.lower()] = node.id
        return node.id

    def _null_rejecting(self, cond: exp.Expression, ctx: Ctx) -> list[tuple[str, str, str]]:
        """Conjoncts du WHERE qui éliminent les lignes complétées par NULL d'une jointure externe."""
        if not ctx.nullable:
            return []
        conjuncts = list(cond.flatten()) if isinstance(cond, exp.And) else [cond]
        found = []
        for c in conjuncts:
            if _local_nodes(c, (exp.Or, exp.Is, exp.Coalesce, exp.Case, exp.If, exp.NullSafeEQ, exp.Not)):
                continue
            for col in _local_columns(c):
                q = (col.table or "").lower()
                if q in ctx.nullable:
                    found.append((self.sql(c), col.table, ctx.nullable[q]))
                    break
        return found

    def _build_filter(self, cond: exp.Expression, phase: str, current: str, scope: str, ctx: Ctx, rows: Origins,
                      keyword: TokenType, allow_alias: bool) -> str:
        sub_inputs, sub_infos, sub_plans = self.build_predicate_subqueries(cond, scope, ctx)
        o, attrs = self.expression_origins(cond, ctx, allow_alias)
        rows.merge(o)
        for p in sub_plans:
            for c in p.columns:
                rows.merge(c.value)
            rows.merge(p.rows)
            rows.nodes.add(p.root)
        node = self.add_node(
            NodeType.FILTER, phase, scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)] + sub_inputs,
            parameters={"phase": phase, "condition": self.sql(cond), "subqueries": sub_infos},
            expressions=[ExpressionItem(role="condition", sql=self.sql(cond), span=self.loc.span(cond))],
            attributes_used=attrs,
            span=self.loc.span(cond, leading=(keyword,)),
        )
        rows.nodes.add(node.id)
        if phase == "WHERE":
            rejects = self._null_rejecting(cond, ctx)
            if rejects:
                node.parameters["nullRejecting"] = [{"condition": c, "relation": a, "join": j} for c, a, j in rejects]
                for c, a, j in rejects:
                    self.diag("OUTER_JOIN_NULL_REJECTED", Severity.WARNING,
                              t(f"La condition « {c} » porte sur « {a} », côté non préservé de la jointure externe "
                                f"{self.node_index[j].label} : les lignes complétées par NULL sont éliminées et la "
                                "jointure se comporte comme une jointure interne.",
                                f"Condition “{c}” applies to “{a}”, on the non-preserved side of outer join "
                                f"{self.node_index[j].label}: the NULL-extended rows are removed and the join "
                                "behaves like an inner join."), node.span, node.id)
        return node.id

    def _build_aggregate(self, sel, group, aggregates, projections, current, scope, ctx, context):
        keys: list[exp.Expression] = list(group.expressions) if group is not None else []
        modifiers = []
        if group is not None:
            for mod in ("rollup", "cube", "grouping_sets"):
                if group.args.get(mod):
                    modifiers.append(mod.upper().replace("_", " "))
                    val = group.args[mod]
                    if isinstance(val, list):
                        keys.extend(val)
        attrs: list[AttributeRef] = []
        key_items = []
        for k in keys:
            o, refs = self.expression_origins(k, ctx, allow_alias=True)
            context.merge(o)
            attrs.extend(r for r in refs if r not in attrs)
            key_items.append(ExpressionItem(role="group key", sql=self.sql(k), span=self.loc.span(k)))
        agg_items = []
        for a in aggregates:
            o, refs = self.expression_origins(a, ctx)
            attrs.extend(r for r in refs if r not in attrs)
            alias = a.parent.alias if isinstance(a.parent, exp.Alias) else None
            agg_items.append(ExpressionItem(role="aggregate", sql=self.sql(a), alias=alias, span=self.loc.span(a)))
        span = self.loc.span(group, leading=(TokenType.GROUP_BY,)) if group is not None else None
        node = self.add_node(
            NodeType.AGGREGATE, "GROUP BY" if keys else t("AGRÉGATION", "AGGREGATION"), scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)],
            parameters={"groupBy": [i.sql for i in key_items], "aggregates": [
                {"expression": i.sql, "alias": i.alias} for i in agg_items], "modifiers": modifiers},
            expressions=key_items + agg_items, attributes_used=attrs, span=span,
        )
        context.nodes.add(node.id)
        return node.id, node.id

    def _build_window(self, sel, windows, projections, current, scope, ctx, context):
        named = {w.alias.lower(): w for w in (sel.args.get("windows") or []) if w.alias}
        functions = []
        attrs: list[AttributeRef] = []
        items = []
        for w in windows:
            spec = w
            ref_name = None
            if isinstance(w.args.get("alias"), exp.Identifier) and w.alias.lower() in named:
                ref_name = w.alias
                spec = named[w.alias.lower()]
            partition = [self.sql(p) for p in (spec.args.get("partition_by") or [])]
            order = self.sql(spec.args.get("order")) if spec.args.get("order") else None
            frame = self.sql(spec.args.get("spec")) if spec.args.get("spec") else None
            alias = w.parent.alias if isinstance(w.parent, exp.Alias) else None
            for p in spec.args.get("partition_by") or []:
                o, refs = self.expression_origins(p, ctx, allow_alias=False)
                context.merge(o)
                attrs.extend(r for r in refs if r not in attrs)
            if spec.args.get("order") is not None:
                o, refs = self.expression_origins(spec.args["order"], ctx)
                context.merge(o)
                attrs.extend(r for r in refs if r not in attrs)
            o, refs = self.expression_origins(w.this, ctx)
            attrs.extend(r for r in refs if r not in attrs)
            functions.append({"function": self.sql(w.this), "partitionBy": partition, "orderBy": order,
                              "frame": frame, "window": ref_name, "alias": alias, "expression": self.sql(w)})
            items.append(ExpressionItem(role="window", sql=self.sql(w), alias=alias, span=self.loc.span(w)))
        node = self.add_node(
            NodeType.WINDOW, t("FENÊTRAGE", "WINDOW"), scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)],
            parameters={"functions": functions}, expressions=items, attributes_used=attrs,
            span=items[0].span if len(items) == 1 else None,
        )
        context.nodes.add(node.id)
        return node.id, node.id

    def _build_project(self, projections, current, scope, ctx: Ctx, aggregate_node, window_node):
        sub_inputs_all = []
        sub_infos_all = []
        outputs: list[OutputAttribute] = []
        columns: list[PlanColumn] = []
        attrs: list[AttributeRef] = []
        items: list[ExpressionItem] = []
        has_star = False
        pending_alias: list[tuple[str, Origins]] = []

        for p in projections:
            inner = p.this if isinstance(p, exp.Alias) else p
            sub_inputs, sub_infos, sub_plans = self.build_predicate_subqueries(p, scope, ctx)
            sub_inputs_all += sub_inputs
            sub_infos_all += sub_infos
            o, refs = self.expression_origins(p, ctx)
            attrs.extend(r for r in refs if r not in attrs)
            for sp in sub_plans:
                for c in sp.columns:
                    o.merge(c.value)
                o.nodes.add(sp.root)
                o.merge(sp.rows)
            is_star = isinstance(inner, exp.Star) or (isinstance(inner, exp.Column) and isinstance(inner.this, exp.Star))
            if is_star:
                qualifier = inner.table if isinstance(inner, exp.Column) else ""
                srcs = [ctx.find(qualifier)] if qualifier else list(ctx.sources)
                expandable = all(s is not None and s.plan is not None and not s.plan.has_star for s in srcs) and srcs
                if expandable:
                    for s in srcs:
                        for c in s.plan.columns:
                            v = c.value.copy()
                            v.nodes.add(s.node_id)
                            columns.append(PlanColumn(name=c.name, value=v))
                            outputs.append(OutputAttribute(name=c.name, expression=f"{s.alias}.{c.name}", kind="COLUMN",
                                                           span=self.loc.span(p)))
                else:
                    has_star = True
                    star_o, _ = self._resolve_star(ctx, qualifier, self.sql(inner))
                    o.merge(star_o)
                    columns.append(PlanColumn(name=self.sql(inner), value=o))
                    outputs.append(OutputAttribute(name=self.sql(inner), expression=self.sql(inner), kind="STAR",
                                                   span=self.loc.span(p)))
                items.append(ExpressionItem(role="projection", sql=self.sql(p), span=self.loc.span(p)))
                continue

            if _aggregates(inner):
                kind = "AGGREGATE"
                if aggregate_node:
                    o.nodes.add(aggregate_node)
            elif _contains(inner, exp.Window):
                kind = "WINDOW"
            elif isinstance(inner, exp.Column):
                kind = "COLUMN"
            elif sub_plans:
                kind = "SUBQUERY"
            elif not _local_columns(inner):
                kind = "CONSTANT"
            else:
                kind = "COMPUTED"
            if window_node and _contains(inner, exp.Window):
                o.nodes.add(window_node)
            if aggregate_node and kind != "AGGREGATE" and kind != "CONSTANT":
                # Une clé de regroupement traverse aussi l'agrégation.
                o.nodes.add(aggregate_node)
            name = p.alias_or_name if (isinstance(p, exp.Alias) or isinstance(inner, exp.Column)) else self.sql(inner)
            conditional = _contains(inner, exp.Case) or _contains(inner, exp.If)
            outputs.append(OutputAttribute(name=name, expression=self.sql(inner), kind=kind, conditional=conditional,
                                           span=self.loc.span(p)))
            items.append(ExpressionItem(role="projection", sql=self.sql(inner),
                                        alias=p.alias if isinstance(p, exp.Alias) else None, span=self.loc.span(p)))
            columns.append(PlanColumn(name=name, value=o))
            pending_alias.append((name, o))

        span = None
        if projections:
            span = self.loc.span(*projections, leading=(TokenType.SELECT, TokenType.DISTINCT))
        node = self.add_node(
            NodeType.PROJECT, "SELECT", scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)] + sub_inputs_all,
            parameters={"columns": [{"name": o.name, "expression": o.expression, "kind": o.kind} for o in outputs],
                        "subqueries": sub_infos_all},
            expressions=items, attributes_used=attrs, output_attributes=outputs, span=span,
        )
        for c in columns:
            c.value.nodes.add(node.id)
        for name, o in pending_alias:
            pa = ctx.aliases.get(name.lower())
            if pa is not None:
                pa.value = o
        ctx.projections = [ProjectionAlias(c.name, c.value, False) for c in columns]
        return node.id, columns, has_star

    def _build_sort(self, order: exp.Order, current, scope, ctx: Ctx, context: Origins, columns: list[PlanColumn]):
        keys = []
        attrs: list[AttributeRef] = []
        items = []
        for o_expr in order.expressions:
            target = o_expr.this if isinstance(o_expr, exp.Ordered) else o_expr
            desc = bool(o_expr.args.get("desc")) if isinstance(o_expr, exp.Ordered) else False
            nulls_first = o_expr.args.get("nulls_first") if isinstance(o_expr, exp.Ordered) else None
            if isinstance(target, exp.Literal) and target.is_int and 0 < int(target.this) <= len(columns):
                col = columns[int(target.this) - 1]
                context.merge(col.value)
                attrs.append(AttributeRef(reference=self.sql(target), column=col.name))
                position_of = col.name
            else:
                o, refs = self.expression_origins(target, ctx, allow_alias=True)
                context.merge(o)
                attrs.extend(r for r in refs if r not in attrs)
                position_of = None
            keys.append({"expression": self.sql(target), "direction": "DESC" if desc else "ASC",
                         "nulls": None if nulls_first is None else ("FIRST" if nulls_first else "LAST"),
                         "position": position_of})
            items.append(ExpressionItem(role="sort key", sql=self.sql(o_expr), span=self.loc.span(o_expr, trailing=ORDER_TRAIL)))
        node = self.add_node(
            NodeType.SORT, "ORDER BY", scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)],
            parameters={"keys": keys}, expressions=items, attributes_used=attrs,
            span=self.loc.span(order, leading=(TokenType.ORDER_BY,), trailing=ORDER_TRAIL),
        )
        context.nodes.add(node.id)
        return node.id

    def _build_limit(self, q: exp.Expression, current, scope, rows: Origins):
        limit = q.args.get("limit")
        offset = q.args.get("offset")
        if limit is None and offset is None:
            return current
        params = {"limit": None, "offset": None, "style": "LIMIT", "withTies": False, "percent": False}
        if isinstance(limit, exp.Fetch):
            params["limit"] = self.sql(limit.args.get("count")) or None
            params["style"] = "FETCH"
            opts = limit.args.get("limit_options")
            if opts is not None:
                params["withTies"] = bool(opts.args.get("with_ties"))
                params["percent"] = bool(opts.args.get("percent"))
        elif isinstance(limit, exp.Limit):
            params["limit"] = self.sql(limit.expression)
            if self.dialect == "tsql":
                params["style"] = "TOP"
            if limit.args.get("offset") is not None and offset is None:
                params["offset"] = self.sql(limit.args["offset"])
        if offset is not None:
            params["offset"] = self.sql(offset.expression)
        label = params["style"] if params["limit"] else "OFFSET"
        if params["limit"] and params["offset"]:
            label = f"{params['style']} / OFFSET"
        span = self.loc.span(*(x for x in (limit, offset) if x is not None),
                             leading=(TokenType.LIMIT, TokenType.OFFSET, TokenType.FETCH, TokenType.TOP))
        node = self.add_node(NodeType.LIMIT, label, scope, [(current, EdgeKind.DATA, EdgeRole.INPUT)],
                             parameters=params, span=span)
        rows.nodes.add(node.id)
        return node.id

    # ------------------------------------------------------------------ opérations ensemblistes

    def build_setop(self, q: exp.SetOperation, scope: str, parent_ctx: Ctx | None) -> QueryPlan:
        left = self.build_query(q.this, scope, parent_ctx)
        right = self.build_query(q.expression, scope, parent_ctx)
        op = {exp.Union: "UNION", exp.Intersect: "INTERSECT", exp.Except: "EXCEPT"}.get(type(q), type(q).__name__.upper())
        distinct = bool(q.args.get("distinct"))
        label = op if distinct else f"{op} ALL"
        for key, value in q.args.items():
            if value not in (None, [], False) and key not in _SETOP_HANDLED:
                self.diag("UNSUPPORTED_MODIFIER", Severity.WARNING,
                          t(f"Modificateur d'opération ensembliste non pris en charge : {key}.",
                            f"Unsupported set operation modifier: {key}."), self.loc.span(q))
        if not left.has_star and not right.has_star and len(left.columns) != len(right.columns):
            self.diag("SETOP_ARITY", Severity.ERROR,
                      t(f"{label} : les deux branches n'ont pas le même nombre de colonnes "
                        f"({len(left.columns)} et {len(right.columns)}).",
                        f"{label}: the two branches do not have the same number of columns "
                        f"({len(left.columns)} and {len(right.columns)})."))
        columns = []
        for i, lc in enumerate(left.columns):
            v = lc.value.copy()
            if i < len(right.columns):
                v.merge(right.columns[i].value)
            columns.append(PlanColumn(name=lc.name, value=v))
        rows = Origins()
        rows.merge(left.rows)
        rows.merge(right.rows)
        context = Origins()
        context.merge(left.context)
        context.merge(right.context)
        span = self._setop_keyword_span(q)
        node = self.add_node(
            NodeType.SET_OP, label, scope,
            [(left.root, EdgeKind.DATA, EdgeRole.LEFT), (right.root, EdgeKind.DATA, EdgeRole.RIGHT)],
            parameters={"operator": op, "distinct": distinct, "branches": 2},
            output_attributes=[OutputAttribute(name=c.name, expression=c.name, kind="COLUMN") for c in columns],
            span=span,
        )
        if op != "UNION":
            rows.nodes.add(node.id)
        for c in columns:
            c.value.nodes.add(node.id)
        plan = QueryPlan(root=node.id, columns=columns, has_star=left.has_star or right.has_star, rows=rows,
                         context=context, correlated=left.correlated + [r for r in right.correlated if r not in left.correlated])

        current = node.id
        order = q.args.get("order")
        if order is not None:
            ctx = Ctx(parent=parent_ctx)
            ctx.sources.append(Source(alias="", kind="setop", node_id=node.id, plan=plan,
                                      columns=None if plan.has_star else [c.name for c in columns]))
            current = self._build_sort(order, current, scope, ctx, context, columns)
        current = self._build_limit(q, current, scope, rows)
        plan.root = current
        return plan

    def _setop_keyword_span(self, q: exp.SetOperation) -> Span | None:
        """Localise le mot-clé UNION/INTERSECT/EXCEPT entre les deux branches."""
        left = self.loc.raw_bounds(q.this)
        right = self.loc.raw_bounds(q.expression)
        if left is None or right is None:
            return None
        kw = {TokenType.UNION, TokenType.INTERSECT, TokenType.EXCEPT}
        tokens = [t for t in self.loc.tokens if left[1] < t.start < right[0]]
        hit = [t for t in tokens if t.token_type in kw]
        if not hit:
            return None
        first = hit[-1]
        last = first
        for t in tokens:
            if t.start > first.start and t.token_type in (TokenType.ALL, TokenType.DISTINCT):
                last = t
                break
        return Span(start=self.loc._u16(first.start), end=self.loc._u16(last.end + 1))

    # ------------------------------------------------------------------ provenance

    def _order(self, ids) -> list[str]:
        index = {n.id: i for i, n in enumerate(self.nodes)}
        return sorted({i for i in ids if i in index}, key=lambda i: index[i])

    def _facet(self, o: Origins, extra: list[str] = ()) -> LineageFacet:
        cols = sorted(o.columns.values(), key=lambda c: (c.table.lower(), c.column.lower()))
        return LineageFacet(columns=cols, nodes=self._order(list(o.nodes) + list(extra)))

    def _tail_chain(self, root: str) -> list[str]:
        """Nœuds unaires situés entre la projection (ou l'opération ensembliste) et la racine."""
        chain = [root]
        node = self.node_index[root]
        while node.type in (NodeType.SORT, NodeType.LIMIT, NodeType.DISTINCT, NodeType.UNSUPPORTED) and node.inputs:
            node = self.node_index[node.inputs[0]]
            chain.append(node.id)
        return chain

    def _lineage(self, plan: QueryPlan, result_id: str) -> list[LineageEntry]:
        entries = []
        tail = self._tail_chain(plan.root) + [result_id]
        for i, col in enumerate(plan.columns):
            filt = plan.rows.copy()
            entries.append(LineageEntry(
                attribute=col.name, index=i,
                value=self._facet(col.value, tail),
                filter=self._facet(filt),
                context=self._facet(plan.context),
                ambiguities=col.value.ambiguities,
            ))
        return entries
