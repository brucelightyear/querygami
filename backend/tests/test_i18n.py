"""Messages et libellés localisés : anglais par défaut, français sur demande."""

from fastapi.testclient import TestClient

from app.i18n import current_locale
from app.main import app
from tests.conftest import REFERENCE_SQL, by_type

client = TestClient(app)


def test_english_is_the_default(run):
    r = run(REFERENCE_SQL)
    assert by_type(r.model, "RESULT")[0].label == "RESULT"
    assert by_type(r.model, "TABLE_SCAN")[0].business == "Read table clients"
    assert by_type(r.model, "SORT")[0].business == "Sort the results by total descending"


def test_french_labels_and_business_phrases(run):
    r = run(REFERENCE_SQL, locale="fr")
    assert by_type(r.model, "RESULT")[0].label == "RÉSULTAT"
    assert by_type(r.model, "TABLE_SCAN")[0].business == "Lire la table clients"
    assert by_type(r.model, "SORT")[0].business == "Trier les résultats par total décroissant"


def test_diagnostics_follow_the_locale(run):
    sql = "SELECT a.x FROM a LEFT JOIN b ON a.id = b.id WHERE b.y = 1"
    en = next(d for d in run(sql).diagnostics if d.code == "OUTER_JOIN_NULL_REJECTED")
    fr = next(d for d in run(sql, locale="fr").diagnostics if d.code == "OUTER_JOIN_NULL_REJECTED")
    assert "behaves like an inner join" in en.message
    assert "se comporte comme une jointure interne" in fr.message


def test_syntax_errors_follow_the_locale(run):
    assert run("SELECT (a FROM t").diagnostics[0].message.startswith("Syntax error")
    assert run("SELECT (a FROM t", locale="fr").diagnostics[0].message.startswith("Erreur de syntaxe")


def test_locale_does_not_leak_between_analyses(run):
    run("SELECT 1", locale="fr")
    assert current_locale() == "en"


def test_api_locale_and_examples():
    body = {"sql": "SELECT a FROM t", "dialect": "postgres"}
    en = client.post("/api/v1/sql/analyze", json=body).json()
    fr = client.post("/api/v1/sql/analyze", json={**body, "locale": "fr"}).json()
    label = lambda r: next(n["label"] for n in r["model"]["nodes"] if n["type"] == "RESULT")  # noqa: E731
    assert (label(en), label(fr)) == ("RESULT", "RÉSULTAT")
    assert client.post("/api/v1/sql/analyze", json={**body, "locale": "de"}).status_code == 422

    ex_en = client.get("/api/v1/examples").json()
    ex_fr = client.get("/api/v1/examples", params={"locale": "fr"}).json()
    assert ex_en[0]["title"] == "Simple selection" and ex_fr[0]["title"] == "Sélection simple"
    assert ex_en[0]["sql"] == ex_fr[0]["sql"]
