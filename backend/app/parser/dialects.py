"""Dialectes exposés par l'application (sous-ensemble de ceux de SQLGlot)."""

from app.models.ir import DialectInfo

DIALECTS: list[DialectInfo] = [
    DialectInfo(id="postgres", label="PostgreSQL", priority=True),
    DialectInfo(id="tsql", label="SQL Server / T-SQL", priority=True),
    DialectInfo(id="mysql", label="MySQL"),
    DialectInfo(id="sqlite", label="SQLite"),
    DialectInfo(id="oracle", label="Oracle"),
    DialectInfo(id="snowflake", label="Snowflake"),
    DialectInfo(id="bigquery", label="BigQuery"),
    DialectInfo(id="spark", label="Spark SQL"),
    DialectInfo(id="duckdb", label="DuckDB"),
]

DIALECT_IDS = {d.id for d in DIALECTS}
