import json

import pytest

from app.config import Settings
from app.examples import load_examples
from app.service import analyze

from .conftest import REFERENCE_SQL, by_type, node


def _assert_dag(model):
    ids = {n.id for n in model.nodes}
    assert len(ids) == len(model.nodes), "identifiants dupliqués"
    for n in model.nodes:
        for i in n.inputs:
            assert i in ids
    edges = {(e.source, e.target) for e in model.edges}
    for n in model.nodes:
        for i in n.inputs:
            assert (i, n.id) in edges
    # Acyclicité (tri topologique)
    indeg = {n.id: len(n.inputs) for n in model.nodes}
    out = {n.id: [] for n in model.nodes}
    for n in model.nodes:
        for i in n.inputs:
            out[i].append(n.id)
    queue = [i for i, d in indeg.items() if d == 0]
    seen = 0
    while queue:
        x = queue.pop()
        seen += 1
        for y in out[x]:
            indeg[y] -= 1
            if indeg[y] == 0:
                queue.append(y)
    assert seen == len(model.nodes), "cycle détecté"


def test_reference_query_logical_order(run):
    r = run(REFERENCE_SQL)
    assert r.ok
    m = r.model
    _assert_dag(m)
    chain = []
    cur = m.outputs[0]
    while True:
        n = node(m, cur)
        chain.append(n.type.value)
        if not n.inputs:
            break
        cur = n.inputs[0]
    assert chain == ["RESULT", "SORT", "PROJECT", "AGGREGATE", "FILTER", "JOIN", "JOIN", "JOIN", "TABLE_SCAN"]
    joins = by_type(m, "JOIN")
    assert [j.parameters["joinType"] for j in joins] == ["INNER"] * 3
    assert joins[0].parameters["condition"] == "o.client_id = c.id"
    assert [node(m, j.inputs[1]).label for j in joins] == ["commandes", "lignes", "produits"]
    agg = by_type(m, "AGGREGATE")[0]
    assert agg.parameters["groupBy"] == ["c.nom", "p.categorie"]
    assert agg.parameters["aggregates"] == [{"expression": "SUM(l.quantite * l.prix)", "alias": "total"}]
    res = node(m, "result")
    assert [a.name for a in res.output_attributes] == ["nom", "categorie", "total"]


def test_alias_resolution(run):
    r = run(REFERENCE_SQL)
    join1 = by_type(r.model, "JOIN")[0]
    refs = {(a.reference, a.table, a.column) for a in join1.attributes_used}
    assert refs == {("o.client_id", "commandes", "client_id"), ("c.id", "clients", "id")}


def test_outer_joins_preserved_side(run):
    r = run("SELECT * FROM a LEFT JOIN b ON a.id = b.id RIGHT JOIN c ON c.id = b.id FULL OUTER JOIN d ON d.id = a.id")
    joins = by_type(r.model, "JOIN")
    assert [(j.label, j.parameters["preserved"]) for j in joins] == [
        ("LEFT JOIN", "LEFT"), ("RIGHT JOIN", "RIGHT"), ("FULL OUTER JOIN", "BOTH")]
    assert joins[0].parameters["leftRelations"] == ["a"]
    assert joins[0].parameters["rightRelation"] == "b"
    edges = [(e.source, e.role.value) for e in r.model.edges if e.target == joins[0].id]
    assert edges == [("source_1", "LEFT"), ("source_2", "RIGHT")]


def test_cross_and_implicit_join(run):
    r = run("SELECT * FROM a, b CROSS JOIN c")
    joins = by_type(r.model, "JOIN")
    assert [(j.parameters["joinType"], j.parameters["implicit"]) for j in joins] == [("CROSS", True), ("CROSS", False)]


def test_self_join_keeps_distinct_sources(run):
    r = run("SELECT e.nom, m.nom FROM employes e LEFT JOIN employes m ON m.id = e.manager_id")
    scans = by_type(r.model, "TABLE_SCAN")
    assert [(s.label, s.alias) for s in scans] == [("employes", "e"), ("employes", "m")]
    assert len({s.id for s in scans}) == 2


def test_cte_reused_has_single_plan(run):
    sql = """WITH p AS (SELECT o.id, o.client_id FROM commandes o WHERE o.statut = 'PAYEE')
             SELECT a.id, b.id FROM p a JOIN p b ON a.client_id = b.client_id"""
    r = run(sql)
    _assert_dag(r.model)
    refs = by_type(r.model, "CTE_REF")
    assert len(refs) == 2
    assert refs[0].inputs == refs[1].inputs
    assert len(by_type(r.model, "TABLE_SCAN")) == 1
    cte_scope = [s for s in r.model.scopes if s.kind.value == "CTE"]
    assert cte_scope[0].name == "p"


def test_unused_cte_reported(run):
    r = run("WITH x AS (SELECT 1 AS a) SELECT 2")
    assert any(d.code == "CTE_UNUSED" for d in r.diagnostics)
    assert not by_type(r.model, "CTE_REF")


def test_cte_column_list(run):
    r = run("WITH x(a, b) AS (SELECT t.p, t.q FROM t) SELECT x.b FROM x")
    assert [c.table + "." + c.column for c in r.lineage[0].value.columns] == ["t.q"]


def test_subquery_in_from(run):
    r = run("SELECT s.n FROM (SELECT o.client_id, COUNT(*) AS n FROM commandes o GROUP BY o.client_id) AS s WHERE s.n > 1")
    sub = by_type(r.model, "SUBQUERY")[0]
    assert sub.label == "s"
    scope = next(s for s in r.model.scopes if s.id == sub.parameters["scope"])
    assert scope.kind.value == "SUBQUERY" and scope.parent == "root"
    inner = node(r.model, sub.inputs[0])
    assert inner.type.value == "PROJECT" and inner.scope == scope.id


def test_nested_subqueries(run):
    r = run("SELECT x.a FROM (SELECT y.a FROM (SELECT t.a FROM t) y) x")
    _assert_dag(r.model)
    assert len(by_type(r.model, "SUBQUERY")) == 2
    assert [c.table + "." + c.column for c in r.lineage[0].value.columns] == ["t.a"]


@pytest.mark.parametrize("op,label", [("UNION", "UNION"), ("UNION ALL", "UNION ALL"), ("INTERSECT", "INTERSECT"),
                                      ("EXCEPT", "EXCEPT")])
def test_set_operations(run, op, label):
    r = run(f"SELECT a FROM t {op} SELECT b FROM u")
    s = by_type(r.model, "SET_OP")[0]
    assert s.label == label
    roles = [e.role.value for e in r.model.edges if e.target == s.id]
    assert roles == ["LEFT", "RIGHT"]


def test_set_operation_arity_error(run):
    r = run("SELECT a, b FROM t UNION SELECT c FROM u")
    assert any(d.code == "SETOP_ARITY" and d.severity.value == "error" for d in r.diagnostics)
    assert not r.ok


def test_window_function(run):
    r = run("SELECT ROW_NUMBER() OVER (PARTITION BY o.c ORDER BY o.d) AS rn FROM commandes o")
    w = by_type(r.model, "WINDOW")[0]
    f = w.parameters["functions"][0]
    assert f["partitionBy"] == ["o.c"] and f["alias"] == "rn"
    assert node(r.model, by_type(r.model, "PROJECT")[0].inputs[0]).id == w.id


def test_aggregate_inside_window_is_not_grouping(run):
    r = run("SELECT SUM(x) OVER () FROM t")
    assert not by_type(r.model, "AGGREGATE")


def test_predicate_subqueries_converge(run):
    sql = ("SELECT c.id FROM clients c WHERE EXISTS (SELECT 1 FROM commandes o WHERE o.client_id = c.id) "
           "AND c.pays NOT IN (SELECT p.code FROM pays_exclus p) AND c.score > (SELECT AVG(score) FROM clients)")
    r = run(sql)
    _assert_dag(r.model)
    f = by_type(r.model, "FILTER")[-1]
    assert f.scope == "root"
    roles = [e.role.value for e in r.model.edges if e.target == f.id]
    assert roles == ["INPUT", "SEMI", "ANTI", "SCALAR"]
    subs = f.parameters["subqueries"]
    assert [s["kind"] for s in subs] == ["EXISTS", "NOT IN", "SCALAIRE"]
    assert subs[0]["correlated"] is True and subs[0]["correlatedReferences"] == ["c.id"]
    assert subs[1]["correlated"] is False
    assert any(d.code == "CORRELATED_SUBQUERY" for d in r.diagnostics)


def test_scalar_subquery_in_projection(run):
    r = run("SELECT c.id, (SELECT COUNT(*) FROM commandes o WHERE o.client_id = c.id) AS nb FROM clients c")
    p = by_type(r.model, "PROJECT")[-1]
    assert [e.role.value for e in r.model.edges if e.target == p.id] == ["INPUT", "SCALAR"]
    assert p.output_attributes[1].kind == "SUBQUERY"


def test_case_when_is_conditional(run):
    r = run("SELECT CASE WHEN t.x > 0 THEN 'P' ELSE 'N' END AS signe FROM t")
    assert by_type(r.model, "PROJECT")[0].output_attributes[0].conditional is True


def test_distinct_limit_offset(run):
    r = run("SELECT DISTINCT a FROM t ORDER BY a LIMIT 10 OFFSET 5")
    types = [n.type.value for n in r.model.nodes]
    assert types == ["TABLE_SCAN", "PROJECT", "DISTINCT", "SORT", "LIMIT", "RESULT"]
    lim = by_type(r.model, "LIMIT")[0]
    assert (lim.parameters["limit"], lim.parameters["offset"]) == ("10", "5")


def test_tsql_top_and_fetch(run):
    r = run("SELECT TOP 5 a FROM t ORDER BY a", "tsql")
    assert by_type(r.model, "LIMIT")[0].label == "TOP"
    r = run("SELECT a FROM t ORDER BY a OFFSET 10 ROWS FETCH NEXT 5 ROWS ONLY", "tsql")
    lim = by_type(r.model, "LIMIT")[0]
    assert lim.parameters["style"] == "FETCH" and lim.parameters["offset"] == "10" and lim.parameters["limit"] == "5"


def test_select_without_from(run):
    r = run("SELECT 1 AS un")
    assert r.ok
    assert by_type(r.model, "VALUES")[0].parameters["implicit"] is True


def test_outer_join_null_rejection_warning(run):
    r = run("SELECT c.nom FROM clients c LEFT JOIN commandes o ON o.client_id = c.id WHERE o.statut = 'PAYEE'")
    assert any(d.code == "OUTER_JOIN_NULL_REJECTED" for d in r.diagnostics)
    r = run("SELECT c.nom FROM clients c LEFT JOIN commandes o ON o.client_id = c.id WHERE o.id IS NULL")
    assert not any(d.code == "OUTER_JOIN_NULL_REJECTED" for d in r.diagnostics)


# ------------------------------------------------------------------ constructions non prises en charge

def test_recursive_cte_unsupported_but_rest_kept(run):
    r = run("WITH RECURSIVE h AS (SELECT 1 AS n UNION ALL SELECT n + 1 FROM h WHERE n < 5) SELECT n FROM h ORDER BY n")
    u = by_type(r.model, "UNSUPPORTED")
    assert len(u) == 1 and "récursive" in u[0].label
    assert by_type(r.model, "SORT")
    assert any(d.code == "UNSUPPORTED_CONSTRUCT" for d in r.diagnostics)


@pytest.mark.parametrize("sql,construct", [
    ("SELECT * FROM t1 LEFT JOIN LATERAL (SELECT 1) s ON TRUE", "LATERAL"),
    ("SELECT * FROM generate_series(1, 3) g", "fonction table"),
])
def test_unsupported_sources(run, sql, construct):
    r = run(sql)
    assert any(n.label == construct for n in by_type(r.model, "UNSUPPORTED"))


def test_pivot_unsupported(run):
    r = run("SELECT * FROM ventes PIVOT (SUM(montant) FOR mois IN ('jan', 'fev')) p", "snowflake")
    u = by_type(r.model, "UNSUPPORTED")
    assert u and u[0].label == "PIVOT"
    assert node(r.model, u[0].inputs[0]).type.value == "TABLE_SCAN"


@pytest.mark.parametrize("sql", [
    "UPDATE t SET a = 1 WHERE b = 2",
    "DELETE FROM t WHERE a = 1",
    "MERGE INTO t USING s ON t.id = s.id WHEN MATCHED THEN UPDATE SET a = s.a",
])
def test_unsupported_statements(run, sql):
    r = run(sql)
    assert not r.ok and r.model is None
    assert r.diagnostics[0].code == "UNSUPPORTED_STATEMENT"


@pytest.mark.parametrize("sql", ["INSERT INTO cible SELECT a FROM t", "CREATE TABLE cible AS SELECT a FROM t"])
def test_insert_and_ctas_keep_select(run, sql):
    r = run(sql)
    final = node(r.model, r.model.outputs[0])
    assert final.type.value == "UNSUPPORTED"
    assert node(r.model, final.inputs[0]).type.value == "RESULT"
    assert any(d.code == "PARTIAL_STATEMENT" for d in r.diagnostics)


def test_multiple_statements(run):
    r = run("SELECT 1; SELECT 2")
    assert any(d.code == "MULTIPLE_STATEMENTS" for d in r.diagnostics)


# ------------------------------------------------------------------ stabilité et corpus

def test_stability(run):
    a = run(REFERENCE_SQL).model_dump_json()
    b = run(REFERENCE_SQL).model_dump_json()
    assert a == b


def test_node_limit():
    s = Settings(max_nodes=5)
    r = analyze(REFERENCE_SQL, "postgres", s)
    assert not r.ok and r.diagnostics[0].code == "SQL_TOO_COMPLEX"


def test_all_examples(settings):
    examples = load_examples(settings.examples_dir)
    assert len(examples) == 15
    for ex in examples:
        r = analyze(ex.sql, ex.dialect, settings)
        if ex.id == "14":
            assert not r.ok and r.diagnostics[0].code == "SQL_SYNTAX_ERROR"
            continue
        assert r.model is not None, ex.id
        _assert_dag(r.model)
        json.loads(r.model_dump_json(by_alias=True))
        if ex.id == "15":
            assert by_type(r.model, "UNSUPPORTED")
        else:
            assert not by_type(r.model, "UNSUPPORTED"), ex.id
            assert r.ok, (ex.id, r.diagnostics)
