import pytest

from app.config import Settings
from app.service import analyze

REFERENCE_SQL = """SELECT
    c.nom,
    p.categorie,
    SUM(l.quantite * l.prix) AS total
FROM clients c
JOIN commandes o
    ON o.client_id = c.id
JOIN lignes l
    ON l.commande_id = o.id
JOIN produits p
    ON p.id = l.produit_id
WHERE o.statut = 'PAYEE'
GROUP BY
    c.nom,
    p.categorie
ORDER BY total DESC;
"""


@pytest.fixture
def settings() -> Settings:
    return Settings()


@pytest.fixture
def run(settings):
    def _run(sql: str, dialect: str = "postgres", locale: str = "en"):
        return analyze(sql, dialect, settings, locale)

    return _run


def by_type(model, type_: str):
    return [n for n in model.nodes if n.type.value == type_]


def node(model, node_id: str):
    return next(n for n in model.nodes if n.id == node_id)
