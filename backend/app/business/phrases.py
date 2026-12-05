"""Descriptions métier déterministes, produites par gabarits (aucun LLM)."""

from __future__ import annotations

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
        text = ", ".join(shown[:-1]) + " et " + shown[-1]
    return text + (f" (+{more})" if more > 0 else "")


def _bare(expr: str) -> str:
    """c.nom → nom"""
    return expr.split(".")[-1] if expr and "(" not in expr else expr


def _relation(node: Node | None) -> str:
    if node is None:
        return "l'ensemble"
    if node.type in (NodeType.TABLE_SCAN, NodeType.CTE_REF):
        return f"{node.label} ({node.alias})" if node.alias and node.alias != node.label else node.label
    if node.type == NodeType.SUBQUERY:
        return node.alias or "la sous-requête"
    return "l'ensemble intermédiaire"


def describe(node: Node, index: dict[str, Node]) -> str | None:
    p = node.parameters
    t = node.type
    if t == NodeType.TABLE_SCAN:
        return f"Lire la table {node.label}"
    if t == NodeType.VALUES:
        return "Partir d'une ligne unique" if p.get("implicit") else f"Utiliser {p.get('rows', 0)} ligne(s) littérale(s)"
    if t == NodeType.CTE_REF:
        return f"Reprendre le résultat de la CTE {node.label}"
    if t == NodeType.SUBQUERY:
        return f"Nommer le résultat intermédiaire « {node.label} »"
    if t == NodeType.JOIN:
        left = index.get(node.inputs[0]) if node.inputs else None
        right = index.get(node.inputs[1]) if len(node.inputs) > 1 else None
        l, r = _relation(left), _relation(right)
        cond = _short(p.get("condition"), 50)
        jt = p.get("joinType")
        if left is not None and left.type == NodeType.JOIN:
            l = "l'ensemble précédent"
            if jt == "INNER":
                return f"Ajouter {r} lorsque {cond}" if cond else f"Ajouter {r}"
        if jt == "CROSS":
            return f"Combiner chaque ligne de {l} avec chaque ligne de {r}"
        if jt == "LEFT":
            return f"Conserver toutes les lignes de {l} et compléter avec {r} si {cond}"
        if jt == "RIGHT":
            return f"Conserver toutes les lignes de {r} et compléter avec {l} si {cond}"
        if jt == "FULL":
            return f"Conserver toutes les lignes de {l} et de {r}, associées si {cond}"
        if jt == "SEMI":
            return f"Garder les lignes de {l} ayant une correspondance dans {r}"
        if jt == "ANTI":
            return f"Garder les lignes de {l} sans correspondance dans {r}"
        return f"Associer {l} et {r} lorsque {cond}" if cond else f"Associer {l} et {r}"
    if t == NodeType.FILTER:
        cond = _short(p.get("condition"), 70)
        if p.get("phase") == "HAVING":
            return f"Garder les groupes où {cond}"
        if p.get("phase") == "QUALIFY":
            return f"Garder les lignes où {cond} (après fenêtrage)"
        return f"Garder les lignes où {cond}"
    if t == NodeType.AGGREGATE:
        keys = [_bare(k) for k in p.get("groupBy", [])]
        aggs = [a.get("alias") or _short(a.get("expression"), 30) for a in p.get("aggregates", [])]
        parts = []
        if keys:
            parts.append(f"Regrouper par {_list(keys)}")
        if aggs:
            parts.append(f"calculer {_list(aggs)}")
        text = " ; ".join(parts) if parts else "Regrouper les lignes"
        return text[0].upper() + text[1:]
    if t == NodeType.WINDOW:
        fns = p.get("functions", [])
        names = [f.get("alias") or _short(f.get("function"), 30) for f in fns]
        parts = sorted({x for f in fns for x in f.get("partitionBy", [])})
        suffix = f" par {_list([_bare(x) for x in parts])}" if parts else ""
        return f"Calculer {_list(names)} sur une fenêtre{suffix}, sans réduire les lignes"
    if t == NodeType.PROJECT:
        cols = [c.get("name") for c in p.get("columns", [])]
        computed = [c.get("name") for c in p.get("columns", []) if c.get("kind") == "COMPUTED"]
        text = f"Produire {_list(cols, 5)}"
        if computed:
            text += f" ; calculer {_list(computed)}"
        return text
    if t == NodeType.DISTINCT:
        return "Éliminer les doublons" + (f" selon {_list(p.get('on', []))}" if p.get("on") else "")
    if t == NodeType.SORT:
        keys = [f"{_bare(k['expression'])} {'décroissant' if k['direction'] == 'DESC' else 'croissant'}"
                for k in p.get("keys", [])]
        return f"Trier les résultats par {_list(keys)}"
    if t == NodeType.LIMIT:
        lim, off = p.get("limit"), p.get("offset")
        if lim and off:
            return f"Ignorer les {off} premières lignes puis en garder {lim}"
        if lim:
            return f"Garder les {lim} premières lignes"
        return f"Ignorer les {off} premières lignes"
    if t == NodeType.SET_OP:
        op, distinct = p.get("operator"), p.get("distinct")
        if op == "UNION":
            return "Empiler les deux ensembles" + (" et éliminer les doublons" if distinct else " (doublons conservés)")
        if op == "INTERSECT":
            return "Garder les lignes présentes dans les deux ensembles"
        if op == "EXCEPT":
            return "Garder les lignes du premier ensemble absentes du second"
    if t == NodeType.RESULT:
        return f"Résultat : {len(node.output_attributes)} attribut(s)"
    if t == NodeType.UNSUPPORTED:
        return f"Opération non représentée : {node.label}"
    return None
