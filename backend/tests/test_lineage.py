from .conftest import by_type


def _cols(facet):
    return [f"{c.table}.{c.column}" for c in facet.columns]


def _entry(r, name):
    return next(e for e in r.lineage if e.attribute == name)


SPEC_SQL = """SELECT
    c.nom,
    SUM(l.quantite * l.prix) AS total
FROM clients c
JOIN commandes o ON o.client_id = c.id
JOIN lignes l ON l.commande_id = o.id
GROUP BY c.nom;"""


def test_total_lineage_from_spec(run):
    r = run(SPEC_SQL)
    total = _entry(r, "total")
    assert _cols(total.value) == ["lignes.prix", "lignes.quantite"]
    agg = by_type(r.model, "AGGREGATE")[0]
    proj = by_type(r.model, "PROJECT")[0]
    assert agg.id in total.value.nodes and proj.id in total.value.nodes and "result" in total.value.nodes
    joins = [j.id for j in by_type(r.model, "JOIN")]
    assert all(j in total.filter.nodes for j in joins)
    assert "commandes.client_id" in _cols(total.filter)
    assert agg.id in total.context.nodes
    assert "clients.nom" in _cols(total.context)
    assert not total.ambiguities


def test_unqualified_column_with_several_tables_is_ambiguous(run):
    r = run("SELECT nom FROM clients c JOIN commandes o ON o.client_id = c.id")
    nom = _entry(r, "nom")
    assert nom.value.columns == []
    assert nom.ambiguities and set(nom.ambiguities[0].candidates) == {"c", "o"}
    proj = by_type(r.model, "PROJECT")[0]
    assert proj.attributes_used[0].ambiguous is True


def test_unqualified_column_single_table(run):
    r = run("SELECT nom FROM clients")
    assert _cols(_entry(r, "nom").value) == ["clients.nom"]


def test_unqualified_column_resolved_through_known_subquery_columns(run):
    r = run("SELECT total FROM (SELECT o.id, o.montant AS total FROM commandes o) s "
            "JOIN (SELECT p.id, p.nom FROM produits p) q ON q.id = s.id")
    assert _cols(_entry(r, "total").value) == ["commandes.montant"]


def test_lineage_through_cte(run):
    r = run("WITH v AS (SELECT o.client_id, SUM(o.montant) AS ca FROM commandes o GROUP BY o.client_id) "
            "SELECT c.nom, v.ca FROM clients c JOIN v ON v.client_id = c.id")
    ca = _entry(r, "ca")
    assert _cols(ca.value) == ["commandes.montant"]
    assert by_type(r.model, "CTE_REF")[0].id in ca.value.nodes
    cte_agg = by_type(r.model, "AGGREGATE")[0]
    assert cte_agg.id in ca.value.nodes


def test_lineage_through_union(run):
    r = run("SELECT a.x AS v FROM a UNION ALL SELECT b.y FROM b")
    assert _cols(r.lineage[0].value) == ["a.x", "b.y"]


def test_star_is_ambiguous_without_schema(run):
    r = run("SELECT * FROM clients")
    assert r.lineage[0].attribute == "*"
    assert "schema" in r.lineage[0].ambiguities[0].reason


def test_star_expands_known_subquery(run):
    r = run("SELECT * FROM (SELECT t.a, t.b AS bb FROM t) s")
    assert [e.attribute for e in r.lineage] == ["a", "bb"]
    assert _cols(r.lineage[1].value) == ["t.b"]


def test_order_by_alias_resolves_to_projection(run):
    r = run("SELECT o.client_id, SUM(o.montant) AS total FROM commandes o GROUP BY o.client_id ORDER BY total DESC")
    sort = by_type(r.model, "SORT")[0]
    assert sort.attributes_used[0].reference == "total"
    assert "commandes.montant" in _cols(r.lineage[0].context)


def test_filter_columns_from_exists_subquery(run):
    r = run("SELECT c.id FROM clients c WHERE EXISTS (SELECT 1 FROM commandes o WHERE o.client_id = c.id)")
    assert "commandes.client_id" in _cols(r.lineage[0].filter)
