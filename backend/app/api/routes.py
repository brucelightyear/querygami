"""Endpoints de l'API v1."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, Query
from starlette.concurrency import run_in_threadpool

from app.config import Settings, get_settings
from app.examples import load_examples
from app.i18n import Locale, t, use_locale
from app.models.ir import (
    AnalyzeRequest,
    AnalyzeResponse,
    DialectInfo,
    Diagnostic,
    Example,
    FormatRequest,
    FormatResponse,
    Severity,
)
from app.parser.dialects import DIALECTS
from app.parser.parsing import AnalysisRejected, format_sql
from app.service import analyze

router = APIRouter(prefix="/api/v1")

_semaphore: asyncio.Semaphore | None = None


def _sem(settings: Settings) -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(settings.max_concurrent_analyses)
    return _semaphore


def _timeout_diag(settings: Settings, locale: str) -> Diagnostic:
    with use_locale(locale):
        message = t(f"L'analyse a dépassé le délai maximal ({settings.analyze_timeout_ms} ms).",
                    f"The analysis exceeded the time limit ({settings.analyze_timeout_ms} ms).")
    return Diagnostic(code="ANALYSIS_TIMEOUT", severity=Severity.ERROR, message=message)


@router.post("/sql/analyze", response_model=AnalyzeResponse, response_model_exclude_none=False,
             summary="Analyze a SQL query and produce the intermediate relational model")
async def analyze_sql(req: AnalyzeRequest, settings: Settings = Depends(get_settings)) -> AnalyzeResponse:
    async with _sem(settings):
        try:
            return await asyncio.wait_for(
                run_in_threadpool(analyze, req.sql, req.dialect, settings, req.locale),
                timeout=settings.analyze_timeout_ms / 1000,
            )
        except asyncio.TimeoutError:
            return AnalyzeResponse(ok=False, diagnostics=[_timeout_diag(settings, req.locale)])


@router.post("/sql/format", response_model=FormatResponse, summary="Format a SQL query")
async def format_endpoint(req: FormatRequest, settings: Settings = Depends(get_settings)) -> FormatResponse:
    async with _sem(settings):
        try:
            sql = await asyncio.wait_for(
                run_in_threadpool(format_sql, req.sql, req.dialect, settings, req.locale),
                timeout=settings.analyze_timeout_ms / 1000,
            )
            return FormatResponse(ok=True, sql=sql)
        except AnalysisRejected as e:
            return FormatResponse(ok=False, sql=req.sql, diagnostics=e.diagnostics)
        except asyncio.TimeoutError:
            return FormatResponse(ok=False, sql=req.sql, diagnostics=[_timeout_diag(settings, req.locale)])


@router.get("/dialects", response_model=list[DialectInfo], summary="Available SQL dialects")
async def dialects() -> list[DialectInfo]:
    return DIALECTS


@router.get("/examples", response_model=list[Example], summary="Demo queries")
async def examples(locale: Locale = Query("en", description="Language of titles and descriptions: en or fr."),
                   settings: Settings = Depends(get_settings)) -> list[Example]:
    return load_examples(settings.examples_dir, locale)
