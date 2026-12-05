import pytest

from app.config import Settings
from app.parser.parsing import AnalysisRejected, format_sql, parse_sql


def test_parse_valid(settings):
    parsed = parse_sql("SELECT a FROM t", "postgres", settings)
    assert len(parsed.statements) == 1


def test_syntax_error_is_located(run):
    sql = "SELECT nom\nFROM clients\nWHERE (ville = 'Paris'\nORDER BY nom"
    r = run(sql)
    assert not r.ok
    assert r.model is None
    d = r.diagnostics[0]
    assert d.code == "SQL_SYNTAX_ERROR"
    assert d.span is not None
    assert sql[d.span.start:d.span.end] == "ORDER BY"


def test_unknown_dialect(run):
    r = run("SELECT 1", "cobol")
    assert not r.ok and r.diagnostics[0].code == "DIALECT_UNKNOWN"


def test_empty_sql(run):
    r = run("   \n")
    assert not r.ok and r.diagnostics[0].code == "SQL_EMPTY"


def test_size_limit():
    s = Settings(max_sql_bytes=50)
    with pytest.raises(AnalysisRejected) as e:
        parse_sql("SELECT " + ", ".join(f"c{i}" for i in range(50)) + " FROM t", "postgres", s)
    assert e.value.diagnostics[0].code == "SQL_TOO_LARGE"


def test_nesting_limit():
    s = Settings(max_nesting_depth=10)
    sql = "SELECT " + "(" * 20 + "1" + ")" * 20
    with pytest.raises(AnalysisRejected) as e:
        parse_sql(sql, "postgres", s)
    assert e.value.diagnostics[0].code == "SQL_TOO_DEEP"


def test_token_limit():
    s = Settings(max_tokens=10)
    with pytest.raises(AnalysisRejected) as e:
        parse_sql("SELECT a, b, c, d, e, f, g FROM t", "postgres", s)
    assert e.value.diagnostics[0].code == "SQL_TOO_COMPLEX"


def test_format(settings):
    out = format_sql("select a,b from t where x=1", "postgres", settings)
    assert "SELECT\n  a,\n  b\nFROM t\nWHERE\n  x = 1;" in out


def test_spans_are_utf16(run):
    # Un caractère hors BMP occupe deux unités UTF-16 en JavaScript.
    sql = "SELECT '😀' AS e, nom FROM clients"
    r = run(sql)
    scan = next(n for n in r.model.nodes if n.type.value == "TABLE_SCAN")
    js = sql.encode("utf-16-le")
    assert js[scan.span.start * 2:scan.span.end * 2].decode("utf-16-le") == "clients"


def test_spans_cover_keywords(run):
    sql = "SELECT id FROM clients WHERE actif = TRUE AND NOT EXISTS (SELECT 1 FROM t WHERE t.x = clients.id)"
    r = run(sql)
    f = next(n for n in r.model.nodes if n.type.value == "FILTER" and n.scope == "root")
    assert sql[f.span.start:f.span.end] == sql[sql.index("WHERE"):]


@pytest.mark.parametrize("dialect", ["postgres", "tsql", "mysql", "sqlite", "oracle", "snowflake", "bigquery",
                                     "spark", "duckdb"])
def test_all_dialects_parse_basic_join(run, dialect):
    r = run("SELECT a.x, b.y FROM a JOIN b ON a.id = b.id WHERE a.z > 1", dialect)
    assert r.ok
    assert r.model.dialect == dialect
