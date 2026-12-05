from fastapi.testclient import TestClient

from app.main import app

from .conftest import REFERENCE_SQL

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_dialects():
    ids = [d["id"] for d in client.get("/api/v1/dialects").json()]
    assert ids[:2] == ["postgres", "tsql"]
    assert set(ids) >= {"mysql", "sqlite", "oracle", "snowflake", "bigquery", "spark", "duckdb"}


def test_examples():
    ex = client.get("/api/v1/examples").json()
    assert len(ex) == 15 and all(e["sql"].strip() for e in ex)


def test_analyze_camel_case_contract():
    r = client.post("/api/v1/sql/analyze", json={"sql": REFERENCE_SQL, "dialect": "postgres"})
    body = r.json()
    assert r.status_code == 200 and body["ok"] is True
    n = next(n for n in body["model"]["nodes"] if n["type"] == "JOIN")
    assert "attributesUsed" in n and n["parameters"]["joinType"] == "INNER"
    assert body["model"]["version"] == "1.0"
    assert body["lineage"][0]["value"]["columns"][0] == {"table": "clients", "column": "nom", "nodeId": "source_1"}


def test_analyze_error_is_200_with_diagnostics():
    body = client.post("/api/v1/sql/analyze", json={"sql": "SELECT FROM WHERE", "dialect": "postgres"}).json()
    assert body["ok"] is False and body["model"] is None
    assert body["diagnostics"][0]["severity"] == "error"


def test_format():
    body = client.post("/api/v1/sql/format", json={"sql": "select a from t", "dialect": "postgres"}).json()
    assert body["ok"] and body["sql"] == "SELECT\n  a\nFROM t;\n"
    body = client.post("/api/v1/sql/format", json={"sql": "select (", "dialect": "postgres"}).json()
    assert not body["ok"] and body["sql"] == "select ("


def test_openapi_documents_endpoints():
    paths = client.get("/openapi.json").json()["paths"]
    assert {"/api/v1/sql/analyze", "/api/v1/sql/format", "/api/v1/dialects", "/api/v1/examples", "/health"} <= set(paths)
