"""Chargement des requêtes de démonstration depuis le répertoire examples/."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.models.ir import Example


@lru_cache
def load_examples(directory: Path) -> list[Example]:
    index_file = directory / "index.json"
    if not index_file.exists():
        return []
    entries = json.loads(index_file.read_text(encoding="utf-8"))
    examples = []
    for entry in entries:
        sql = (directory / entry["file"]).read_text(encoding="utf-8").strip() + "\n"
        examples.append(Example(id=entry["id"], title=entry["title"], description=entry["description"],
                                dialect=entry.get("dialect", "postgres"), sql=sql))
    return examples
