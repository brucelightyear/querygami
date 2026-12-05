"""Descriptions métier déterministes, produites par gabarits (aucun LLM), en anglais ou en français."""

from __future__ import annotations

from app.i18n import q, t
from app.models.ir import Node, NodeType


def _short(text: str | None, limit: int = 60) -> str:
    if not text:
        return ""
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _list(items: list[str], limit: int = 4) -> str:
    items = [i for i in items if i]
    if not items:
        return ""
    shown = items[:limit]
    more = len(items) - len(shown)
    if len(shown) == 1:
        text = shown[0]
    else:
        text = ", ".join(shown[:-1]) + t(" et ", " and ") + shown[-1]
    return text + (f" (+{more})" if more > 0 else "")


def _bare(expr: str) -> str:
    """c.nom → nom"""
    return expr.split(".")[-1] if expr and "(" not in expr else expr


def _relation(node: Node | None) -> str:
    if node is None:
        return t("l'ensemble", "the input")
    if node.type in (NodeType.TABLE_SCAN, NodeType.CTE_REF):
        return f"{node.label} ({node.alias})" if node.alias and node.alias != node.label else node.label
    if node.type == NodeType.SUBQUERY:
        return node.alias or t("la sous-requête", "the subquery")
    return t("l'ensemble intermédiaire", "the intermediate result")


def _plural(n: int, fr_one: str, fr_many: str, en_one: str, en_many: str) -> str:
    return t(fr_one if n == 1 else fr_many, en_one if n == 1 else en_many)


def describe(node: Node, index: dict[str, Node]) -> str | None:
    p = node.parameters
    tp = node.type
    if tp == NodeType.TABLE_SCAN:
        return t(f"Lire la table {node.label}", f"Read table {node.label}")
    if tp == NodeType.VALUES:
        if p.get("implicit"):
            return t("Partir d'une ligne unique", "Start from a single row")
        n = p.get("rows", 0)
        return _plural(n, f"Utiliser {n} ligne littérale", f"Utiliser {n} lignes littérales",
                       f"Use {n} literal row", f"Use {n} literal rows")
    if tp == NodeType.CTE_REF:
        return t(f"Reprendre le résultat de la CTE {node.label}", f"Reuse the result of CTE {node.label}")
    if tp == NodeType.SUBQUERY:
        return t(f"Nommer le résultat intermédiaire {q(node.label)}", f"Name the intermediate result {q(node.label)}")
    if tp == NodeType.JOIN:
        left = index.get(node.inputs[0]) if node.inputs else None
        right = index.get(node.inputs[1]) if len(node.inputs) > 1 else None
        l, r = _relation(left), _relation(right)
        cond = _short(p.get("condition"), 50)
        jt = p.get("joinType")
        if left is not None and left.type == NodeType.JOIN:
            l = t("l'ensemble précédent", "the previous result")
            if jt == "INNER":
                if cond:
                    return t(f"Ajouter {r} lorsque {cond}", f"Add {r} when {cond}")
                return t(f"Ajouter {r}", f"Add {r}")
        if jt == "CROSS":
            return t(f"Combiner chaque ligne de {l} avec chaque ligne de {r}", f"Combine every row of {l} with every row of {r}")
        if jt == "LEFT":
            return t(f"Conserver toutes les lignes de {l} et compléter avec {r} si {cond}",
                     f"Keep all rows of {l} and add {r} when {cond}")
        if jt == "RIGHT":
            return t(f"Conserver toutes les lignes de {r} et compléter avec {l} si {cond}",
                     f"Keep all rows of {r} and add {l} when {cond}")
        if jt == "FULL":
            return t(f"Conserver toutes les lignes de {l} et de {r}, associées si {cond}",
                     f"Keep all rows of {l} and {r}, matched when {cond}")
        if jt == "SEMI":
            return t(f"Garder les lignes de {l} ayant une correspondance dans {r}", f"Keep rows of {l} that have a match in {r}")
        if jt == "ANTI":
            return t(f"Garder les lignes de {l} sans correspondance dans {r}", f"Keep rows of {l} with no match in {r}")
        if cond:
            return t(f"Associer {l} et {r} lorsque {cond}", f"Match {l} with {r} when {cond}")
        return t(f"Associer {l} et {r}", f"Match {l} with {r}")
    if tp == NodeType.FILTER:
        cond = _short(p.get("condition"), 70)
        if p.get("phase") == "HAVING":
            return t(f"Garder les groupes où {cond}", f"Keep groups where {cond}")
        if p.get("phase") == "QUALIFY":
            return t(f"Garder les lignes où {cond} (après fenêtrage)", f"Keep rows where {cond} (after windowing)")
        return t(f"Garder les lignes où {cond}", f"Keep rows where {cond}")
    if tp == NodeType.AGGREGATE:
        keys = [_bare(k) for k in p.get("groupBy", [])]
        aggs = [a.get("alias") or _short(a.get("expression"), 30) for a in p.get("aggregates", [])]
        parts = []
        if keys:
            parts.append(t(f"Regrouper par {_list(keys)}", f"Group by {_list(keys)}"))
        if aggs:
            parts.append(t(f"calculer {_list(aggs)}", f"compute {_list(aggs)}"))
        text = t(" ; ", "; ").join(parts) if parts else t("Regrouper les lignes", "Group the rows")
        return text[0].upper() + text[1:]
    if tp == NodeType.WINDOW:
        fns = p.get("functions", [])
        names = [f.get("alias") or _short(f.get("function"), 30) for f in fns]
        parts = sorted({x for f in fns for x in f.get("partitionBy", [])})
        by = _list([_bare(x) for x in parts])
        if parts:
            return t(f"Calculer {_list(names)} sur une fenêtre par {by}, sans réduire les lignes",
                     f"Compute {_list(names)} over a window by {by}, keeping every row")
        return t(f"Calculer {_list(names)} sur une fenêtre, sans réduire les lignes",
                 f"Compute {_list(names)} over a window, keeping every row")
    if tp == NodeType.PROJECT:
        cols = [c.get("name") for c in p.get("columns", [])]
        computed = [c.get("name") for c in p.get("columns", []) if c.get("kind") == "COMPUTED"]
        text = t(f"Produire {_list(cols, 5)}", f"Output {_list(cols, 5)}")
        if computed:
            text += t(f" ; calculer {_list(computed)}", f"; compute {_list(computed)}")
        return text
    if tp == NodeType.DISTINCT:
        on = p.get("on")
        if on:
            return t(f"Éliminer les doublons selon {_list(on)}", f"Remove duplicates on {_list(on)}")
        return t("Éliminer les doublons", "Remove duplicates")
    if tp == NodeType.SORT:
        keys = [f"{_bare(k['expression'])} "
                + (t("décroissant", "descending") if k["direction"] == "DESC" else t("croissant", "ascending"))
                for k in p.get("keys", [])]
        return t(f"Trier les résultats par {_list(keys)}", f"Sort the results by {_list(keys)}")
    if tp == NodeType.LIMIT:
        lim, off = p.get("limit"), p.get("offset")
        if lim and off:
            return t(f"Ignorer les {off} premières lignes puis en garder {lim}", f"Skip the first {off} rows, then keep {lim}")
        if lim:
            return t(f"Garder les {lim} premières lignes", f"Keep the first {lim} rows")
        return t(f"Ignorer les {off} premières lignes", f"Skip the first {off} rows")
    if tp == NodeType.SET_OP:
        op, distinct = p.get("operator"), p.get("distinct")
        if op == "UNION":
            if distinct:
                return t("Empiler les deux ensembles et éliminer les doublons", "Stack both inputs and remove duplicates")
            return t("Empiler les deux ensembles (doublons conservés)", "Stack both inputs (duplicates kept)")
        if op == "INTERSECT":
            return t("Garder les lignes présentes dans les deux ensembles", "Keep rows present in both inputs")
        if op == "EXCEPT":
            return t("Garder les lignes du premier ensemble absentes du second", "Keep rows of the first input missing from the second")
    if tp == NodeType.RESULT:
        n = len(node.output_attributes)
        return _plural(n, f"Résultat : {n} attribut", f"Résultat : {n} attributs",
                       f"Result: {n} attribute", f"Result: {n} attributes")
    if tp == NodeType.UNSUPPORTED:
        return t(f"Opération non représentée : {node.label}", f"Operation not represented: {node.label}")
    return None
