"""Vérification d'hypothèses sémantiques sur des données synthétiques (DuckDB, développement uniquement).

L'application n'exécute jamais le SQL de l'utilisateur ; ces tests valident seulement
les règles que le modèle intermédiaire et ses diagnostics supposent.
"""

import duckdb
import pytest

from .conftest import by_type


@pytest.fixture
def db():
    con = duckdb.connect(":memory:")
    con.execute("CREATE TABLE clients(id INT, nom TEXT)")
    con.execute("CREATE TABLE commandes(id INT, client_id INT, statut TEXT, montant INT)")
    con.execute("INSERT INTO clients VALUES (1,'A'),(2,'B'),(3,'C')")
    con.execute("INSERT INTO commandes VALUES (10,1,'PAYEE',100),(11,1,'ANNULEE',50),(12,2,'ANNULEE',30)")
    yield con
    con.close()


def test_left_join_with_right_filter_behaves_as_inner(db, run):
    """Justifie le diagnostic OUTER_JOIN_NULL_REJECTED."""
    left = "SELECT c.nom, o.id FROM clients c LEFT JOIN commandes o ON o.client_id = c.id WHERE o.statut = 'PAYEE'"
    inner = "SELECT c.nom, o.id FROM clients c JOIN commandes o ON o.client_id = c.id WHERE o.statut = 'PAYEE'"
    assert sorted(db.execute(left).fetchall()) == sorted(db.execute(inner).fetchall())
    assert any(d.code == "OUTER_JOIN_NULL_REJECTED" for d in run(left).diagnostics)


def test_condition_in_on_keeps_outer_semantics(db, run):
    sql = "SELECT c.nom, o.id FROM clients c LEFT JOIN commandes o ON o.client_id = c.id AND o.statut = 'PAYEE'"
    assert len(db.execute(sql).fetchall()) == 3
    assert not any(d.code == "OUTER_JOIN_NULL_REJECTED" for d in run(sql).diagnostics)


def test_where_precedes_group_and_having_follows(db, run):
    """Le plan logique place WHERE avant l'agrégation et HAVING après : vérifié sur données."""
    sql = ("SELECT o.client_id, SUM(o.montant) AS s FROM commandes o WHERE o.statut = 'ANNULEE' "
           "GROUP BY o.client_id HAVING SUM(o.montant) > 40")
    assert db.execute(sql).fetchall() == [(1, 50)]
    m = run(sql).model
    order = [n.type.value for n in m.nodes]
    assert order.index("FILTER") < order.index("AGGREGATE")
    having = [f for f in by_type(m, "FILTER") if f.parameters["phase"] == "HAVING"][0]
    assert by_type(m, "AGGREGATE")[0].id in having.inputs


def test_not_in_is_anti_semi_join(db, run):
    sql = "SELECT c.id FROM clients c WHERE c.id NOT IN (SELECT o.client_id FROM commandes o)"
    assert db.execute(sql).fetchall() == [(3,)]
    f = by_type(run(sql).model, "FILTER")[0]
    assert f.parameters["subqueries"][0]["role"] == "ANTI"
