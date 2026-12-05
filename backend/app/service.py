"""Orchestration : analyse syntaxique → modèle intermédiaire → provenance."""

from __future__ import annotations

import logging

from app.config import Settings
from app.models.ir import AnalyzeResponse, Diagnostic, Severity
from app.parser.parsing import AnalysisRejected, parse_sql
from app.relational.builder import ModelBuilder

log = logging.getLogger("stm.analyze")


def analyze(sql: str, dialect: str, settings: Settings) -> AnalyzeResponse:
    if settings.log_sql:
        log.info("analyse (%s) : %s", dialect, sql)
    try:
        parsed = parse_sql(sql, dialect, settings)
        model, lineage, diagnostics = ModelBuilder(parsed, settings).build()
    except AnalysisRejected as e:
        return AnalyzeResponse(ok=False, diagnostics=e.diagnostics)
    except RecursionError:
        return AnalyzeResponse(ok=False, diagnostics=[Diagnostic(
            code="SQL_TOO_DEEP", severity=Severity.ERROR, message="Requête trop profondément imbriquée.")])
    except Exception:  # pragma: no cover — filet de sécurité, sans journaliser le SQL
        log.exception("Erreur interne pendant l'analyse")
        return AnalyzeResponse(ok=False, diagnostics=[Diagnostic(
            code="INTERNAL_ERROR", severity=Severity.ERROR,
            message="Erreur interne pendant l'analyse. La requête n'a pas pu être représentée.")])
    ok = model is not None and not any(d.severity == Severity.ERROR for d in diagnostics)
    return AnalyzeResponse(ok=ok, model=model, lineage=lineage, diagnostics=diagnostics)
