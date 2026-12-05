"""Affiche le modèle intermédiaire de chaque exemple (outil de développement)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import Settings  # noqa: E402
from app.examples import load_examples  # noqa: E402
from app.service import analyze  # noqa: E402

settings = Settings()
only = sys.argv[1:] or None
for ex in load_examples(settings.examples_dir):
    if only and ex.id not in only:
        continue
    r = analyze(ex.sql, ex.dialect, settings)
    print(f"===== {ex.id} {ex.title} ok={r.ok}")
    if r.model:
        for n in r.model.nodes:
            frag = ex.sql[n.span.start:n.span.end].replace("\n", " ")[:50] if n.span else "-"
            print(f"  {n.id:14} {n.type.value:11} {n.label[:22]:22} in={n.inputs} scope={n.scope} | {frag} | {n.business}")
    for line in r.lineage:
        print(f"  L {line.attribute}: V={[c.table + '.' + c.column for c in line.value.columns]} "
              f"amb={[a.reference for a in line.ambiguities]}")
    for d in r.diagnostics:
        print(f"  D {d.severity.value} {d.code}: {d.message} {d.span}")
