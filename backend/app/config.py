"""Configuration par variables d'environnement (préfixe STM_)."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_EXAMPLES = Path(__file__).resolve().parents[2] / "examples"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="STM_", env_file=".env", extra="ignore")

    # Limites d'analyse
    max_sql_bytes: int = 100_000
    max_tokens: int = 20_000
    max_nesting_depth: int = 64
    max_ast_depth: int = 400
    max_nodes: int = 2_000
    analyze_timeout_ms: int = 5_000
    max_concurrent_analyses: int = 4

    # Réseau
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Journalisation : le SQL n'est jamais journalisé sauf activation explicite
    log_sql: bool = False

    examples_dir: Path = _DEFAULT_EXAMPLES

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
