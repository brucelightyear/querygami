"""Point d'entrée FastAPI — SQL Transformation Matrix."""

from __future__ import annotations

import sqlglot
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config import get_settings
from app.models.ir import Health

VERSION = "0.1.0"

settings = get_settings()

app = FastAPI(
    title="SQL Transformation Matrix API",
    version=VERSION,
    description="Analyse des requêtes SQL (sans exécution) et production d'un modèle relationnel intermédiaire.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.include_router(router)


@app.get("/health", response_model=Health, summary="État du service")
async def health() -> Health:
    return Health(status="ok", version=VERSION, sqlglot=sqlglot.__version__)
