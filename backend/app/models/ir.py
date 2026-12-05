"""Contrats de données : modèle relationnel intermédiaire, provenance, diagnostics.

Le modèle est indépendant du moteur graphique. Il décrit un plan logique
(et non un plan d'exécution) sous forme de graphe orienté acyclique.
Les champs sont sérialisés en camelCase.
"""

from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.i18n import Locale

MODEL_VERSION = "1.0"


class Contract(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        # Les champs avec valeur par défaut sont toujours présents dans les réponses.
        json_schema_serialization_defaults_required=True,
    )


class Span(Contract):
    """Intervalle dans le texte SQL, en unités UTF-16 (compatibles JavaScript), fin exclue."""

    start: int
    end: int


class Severity(str, Enum):
    ERROR = "error"
    WARNING = "warning"
    INFO = "info"


class Diagnostic(Contract):
    code: str
    severity: Severity
    message: str
    span: Span | None = None
    node_id: str | None = None


class NodeType(str, Enum):
    TABLE_SCAN = "TABLE_SCAN"
    VALUES = "VALUES"
    CTE_REF = "CTE_REF"
    SUBQUERY = "SUBQUERY"
    JOIN = "JOIN"
    FILTER = "FILTER"
    AGGREGATE = "AGGREGATE"
    WINDOW = "WINDOW"
    PROJECT = "PROJECT"
    DISTINCT = "DISTINCT"
    SORT = "SORT"
    LIMIT = "LIMIT"
    SET_OP = "SET_OP"
    RESULT = "RESULT"
    UNSUPPORTED = "UNSUPPORTED"


class EdgeKind(str, Enum):
    DATA = "DATA"
    """Flux d'ensemble de lignes."""
    PREDICATE = "PREDICATE"
    """Sous-requête utilisée par un prédicat ou une expression (EXISTS, IN, scalaire)."""


class EdgeRole(str, Enum):
    INPUT = "INPUT"
    LEFT = "LEFT"
    RIGHT = "RIGHT"
    SEMI = "SEMI"
    ANTI = "ANTI"
    SCALAR = "SCALAR"


class ScopeKind(str, Enum):
    ROOT = "ROOT"
    CTE = "CTE"
    SUBQUERY = "SUBQUERY"


class AttributeRef(Contract):
    """Référence à un attribut, résolue vers sa table d'origine lorsque c'est possible."""

    reference: str
    table: str | None = None
    column: str
    ambiguous: bool = False
    candidates: list[str] = Field(default_factory=list)
    correlated: bool = False


class ExpressionItem(Contract):
    role: str
    sql: str
    alias: str | None = None
    span: Span | None = None


class OutputAttribute(Contract):
    name: str
    expression: str
    kind: str  # COLUMN | COMPUTED | AGGREGATE | WINDOW | STAR | CONSTANT | SUBQUERY
    conditional: bool = False
    span: Span | None = None


class Node(Contract):
    id: str
    type: NodeType
    label: str
    alias: str | None = None
    scope: str
    inputs: list[str] = Field(default_factory=list)
    parameters: dict[str, Any] = Field(default_factory=dict)
    expressions: list[ExpressionItem] = Field(default_factory=list)
    attributes_used: list[AttributeRef] = Field(default_factory=list)
    output_attributes: list[OutputAttribute] = Field(default_factory=list)
    span: Span | None = None
    business: str | None = None


class Edge(Contract):
    source: str
    target: str
    kind: EdgeKind = EdgeKind.DATA
    role: EdgeRole = EdgeRole.INPUT


class Scope(Contract):
    id: str
    kind: ScopeKind
    name: str | None = None
    parent: str | None = None


class RelationalModel(Contract):
    version: str = MODEL_VERSION
    dialect: str
    nodes: list[Node]
    edges: list[Edge]
    scopes: list[Scope]
    outputs: list[str]


class ColumnOrigin(Contract):
    table: str
    column: str
    node_id: str | None = None


class LineageFacet(Contract):
    columns: list[ColumnOrigin] = Field(default_factory=list)
    nodes: list[str] = Field(default_factory=list)


class AmbiguousReference(Contract):
    reference: str
    candidates: list[str]
    reason: str


class LineageEntry(Contract):
    """Provenance d'un attribut du résultat.

    - value : provenance directe des valeurs ;
    - filter : dépendances liées à la sélection des lignes ;
    - context : dépendances liées au regroupement, au partitionnement et à l'ordre.
    """

    attribute: str
    index: int
    value: LineageFacet
    filter: LineageFacet
    context: LineageFacet
    ambiguities: list[AmbiguousReference] = Field(default_factory=list)


class AnalyzeRequest(Contract):
    sql: str
    dialect: str = "postgres"
    locale: Locale = Field(default="en", description="Language of messages and labels: en or fr.")


class AnalyzeResponse(Contract):
    ok: bool
    model: RelationalModel | None = None
    lineage: list[LineageEntry] = Field(default_factory=list)
    diagnostics: list[Diagnostic] = Field(default_factory=list)


class FormatRequest(Contract):
    sql: str
    dialect: str = "postgres"
    locale: Locale = Field(default="en", description="Language of messages: en or fr.")


class FormatResponse(Contract):
    ok: bool
    sql: str
    diagnostics: list[Diagnostic] = Field(default_factory=list)


class DialectInfo(Contract):
    id: str
    label: str
    priority: bool = False


class Example(Contract):
    id: str
    title: str
    description: str
    dialect: str
    sql: str


class Health(Contract):
    status: str
    version: str
    sqlglot: str
