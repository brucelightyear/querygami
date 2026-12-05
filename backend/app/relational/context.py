"""Structures internes au constructeur : portée des relations et plans partiels."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.models.ir import AmbiguousReference, ColumnOrigin


class OrderedSet(dict):
    """Ensemble ordonné minimal (ordre d'insertion), pour garantir la stabilité."""

    def add(self, item: str) -> None:
        self[item] = None

    def update_from(self, items) -> None:
        for i in items:
            self[i] = None


@dataclass
class Origins:
    """Accumulateur de provenance : colonnes d'origine, nœuds traversés, ambiguïtés."""

    columns: dict[tuple[str, str], ColumnOrigin] = field(default_factory=dict)
    nodes: OrderedSet = field(default_factory=OrderedSet)
    ambiguities: list[AmbiguousReference] = field(default_factory=list)

    def add_column(self, origin: ColumnOrigin) -> None:
        key = (origin.table.lower(), origin.column.lower())
        if key not in self.columns:
            self.columns[key] = origin
        if origin.node_id:
            self.nodes.add(origin.node_id)

    def merge(self, other: "Origins") -> None:
        for origin in other.columns.values():
            self.add_column(origin)
        self.nodes.update_from(other.nodes)
        for amb in other.ambiguities:
            if amb not in self.ambiguities:
                self.ambiguities.append(amb)

    def copy(self) -> "Origins":
        o = Origins()
        o.merge(self)
        return o


@dataclass
class PlanColumn:
    name: str
    value: Origins


@dataclass
class QueryPlan:
    """Résultat de la construction d'une requête (SELECT ou opération ensembliste)."""

    root: str
    columns: list[PlanColumn]
    has_star: bool = False
    rows: Origins = field(default_factory=Origins)
    context: Origins = field(default_factory=Origins)
    correlated: list[str] = field(default_factory=list)

    def column(self, name: str) -> PlanColumn | None:
        lowered = name.lower()
        for c in self.columns:
            if c.name.lower() == lowered:
                return c
        return None


@dataclass
class Source:
    """Relation visible dans une clause FROM."""

    alias: str
    kind: str  # table | cte | subquery | values | unsupported | setop
    node_id: str
    table: str | None = None
    plan: QueryPlan | None = None
    columns: list[str] | None = None  # noms connus (None = inconnus, ex. table de base)

    def knows(self, name: str) -> bool | None:
        """True/False si les colonnes sont connues, None si elles ne le sont pas."""
        if self.columns is None:
            if self.plan is not None and self.plan.has_star:
                return True if self.plan.column(name) else None
            return None
        return name.lower() in (c.lower() for c in self.columns)


@dataclass
class ProjectionAlias:
    expression_sql: str
    value: Origins
    is_plain_same_column: bool


@dataclass
class Ctx:
    """Portée de résolution des noms d'un bloc SELECT."""

    sources: list[Source] = field(default_factory=list)
    parent: "Ctx | None" = None
    aliases: dict[str, ProjectionAlias] = field(default_factory=dict)
    projections: list[ProjectionAlias] = field(default_factory=list)
    correlated: list[str] = field(default_factory=list)
    nullable: dict[str, str] = field(default_factory=dict)  # alias → jointure externe qui peut le compléter par NULL

    def find(self, alias: str) -> Source | None:
        lowered = alias.lower()
        for s in self.sources:
            if s.alias.lower() == lowered:
                return s
        # Référence par le nom complet de table (ex. schema.table.col)
        for s in self.sources:
            if s.table and s.table.lower() == lowered:
                return s
        return None
