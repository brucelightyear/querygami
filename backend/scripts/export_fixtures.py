"""Produit les modèles intermédiaires de référence utilisés par les tests du moteur de disposition.

Les tests TypeScript s'appuient ainsi sur de vrais modèles produits par le backend.
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import Settings  # noqa: E402
from app.examples import load_examples  # noqa: E402
from app.service import analyze  # noqa: E402

EXTRA = {
    "outer_joins": "SELECT * FROM a LEFT JOIN b ON a.id = b.id RIGHT JOIN c ON c.id = b.id FULL JOIN d ON d.id = a.id",
    "predicates": ("SELECT c.id FROM clients c WHERE EXISTS (SELECT 1 FROM commandes o WHERE o.client_id = c.id) "
                   "AND c.pays NOT IN (SELECT p.code FROM pays p)"),
    "nested": "SELECT x.a FROM (SELECT y.a FROM (SELECT t.a FROM t) y JOIN u ON u.a = y.a) x",
    "set_ops": "SELECT a FROM t UNION SELECT b FROM u INTERSECT SELECT c FROM v",
    "cte_three_refs": ("WITH p AS (SELECT o.id FROM commandes o) "
                       "SELECT a.id FROM p a JOIN p b ON a.id = b.id JOIN p c ON c.id = a.id"),
    "insert": "INSERT INTO cible SELECT a FROM t",
}

settings = Settings()
out = {}
def dump(sql: str, dialect: str):
    r = analyze(sql, dialect, settings)
    return r.model.model_dump(mode="json", by_alias=True) if r.model else None


for ex in load_examples(settings.examples_dir):
    out[f"ex{ex.id}"] = dump(ex.sql, ex.dialect)
for key, sql in EXTRA.items():
    out[key] = dump(sql, "postgres")

target = Path(__file__).resolve().parents[2] / "frontend" / "src" / "matrix" / "layout" / "__fixtures__" / "models.json"
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"{len(out)} modèles écrits dans {target}")
