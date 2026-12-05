<div align="center">

<img src="docs/assets/fr/social-card.png" alt="Querygami : voir une requête SQL au lieu de la déchiffrer. Une matrice de transformation où chaque table est une ligne, chaque étape une colonne et chaque jointure une cellule fusionnée." width="100%">

# Querygami

**Lire le SQL comme une recette.**<br>
Querygami transforme les requêtes SQL en *matrices de transformation* : les sources empilées à gauche, les opérations qui progressent vers la droite, les jointures dessinées comme des cellules fusionnées.

[![CI](https://github.com/brucelightyear/querygami/actions/workflows/ci.yml/badge.svg)](https://github.com/brucelightyear/querygami/actions/workflows/ci.yml)
[![Licence : AGPL v3](https://img.shields.io/badge/licence-AGPLv3-blue.svg)](LICENSE)
![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-3776ab)
![Node 22+](https://img.shields.io/badge/node-22%2B-339933)
![SQLGlot](https://img.shields.io/badge/analyseur-SQLGlot-7c3aed)
[![Contributions bienvenues](https://img.shields.io/badge/contributions-bienvenues-brightgreen.svg)](CONTRIBUTING.md)

[English](README.md) · **Français**

</div>

## Pourquoi Querygami ?

Les visualiseurs de requêtes dessinent en général des boîtes reliées par des flèches. Sur une vraie requête, on obtient vite un enchevêtrement où il devient difficile de voir *quelles données se rencontrent*, et à quel moment.

Querygami (nom interne : **SQL Transformation Matrix**, STM) emprunte plutôt la disposition des diagrammes de recettes :

- **Ingrédients** : chaque occurrence de table occupe sa propre ligne dans la première colonne.
- **Étapes** : chaque opérateur est une cellule ; la lecture de gauche à droite suit le plan logique.
- **Mélange** : une jointure ou une opération ensembliste est une cellule **fusionnée verticalement** sur exactement les lignes qu'elle combine. La géométrie *est* le graphe de dépendances.
- **Attente** : un ensemble pas encore utilisé traverse des cellules neutres de *transit* jusqu'au moment où il intervient.
- **Assiette** : la dernière colonne liste les attributs du résultat.

Sur la requête de l'image ci-dessus, on voit immédiatement que `lignes` est jointe après la combinaison de `clients` et `commandes`, et que `produits` intervient en dernier. Aucune flèche n'est nécessaire.

> [!NOTE]
> L'interface existe en **français** et en **anglais**. Elle suit la langue du navigateur et se change depuis la barre supérieure. La [grammaire visuelle](docs/fr/grammaire-visuelle.md) décrit chaque élément.

## Fonctionnalités

- **Moteur de disposition matricielle** : déterministe et validé. Une cellule fusionnée ne couvre jamais une relation étrangère à l'opération, et le pavage est vérifié (ni chevauchement, ni trou) avant tout affichage.
- **Éditeur SQL en direct** (Monaco) : coloration syntaxique, formatage, soulignement des erreurs, analyse 400 ms après la dernière frappe.
- **Sélection bidirectionnelle** : cliquer une cellule surligne son fragment SQL et ses dépendances amont et aval ; placer le curseur dans une clause met en évidence les cellules correspondantes.
- **Panneau d'inspection** : opérateur, expression SQL complète, entrées, attributs utilisés (rattachés à leur table), paramètres, condition de jointure et côté préservé, alias, fragment source.
- **Provenance au niveau des colonnes** : cliquer un attribut du résultat montre d'où viennent ses **valeurs**, quels opérateurs **sélectionnent ses lignes** et lesquels définissent son **contexte de regroupement**. Les références ambiguës sont signalées, jamais devinées.
- **Trois modes d'affichage** : *compact*, *détaillé* et *métier* (phrases en langage courant produites par gabarits, sans LLM).
- **Diagnostics sémantiques** : par exemple, un avertissement lorsqu'un filtre `WHERE` sur le côté non préservé d'un `LEFT JOIN` le transforme silencieusement en jointure interne.
- **Exportations** : SVG autonome, PNG, JSON du modèle relationnel, JSON de la disposition, SQL formaté, impression.
- **Neuf dialectes** grâce à SQLGlot : PostgreSQL, SQL Server / T-SQL, MySQL, SQLite, Oracle, Snowflake, BigQuery, Spark SQL, DuckDB.
- **Sûr par conception** : le SQL n'est **jamais exécuté**, ni journalisé par défaut, ni transmis à un tiers. Tout fonctionne en local, sans CDN externe.
- **Interface en français et en anglais** : libellés, diagnostics et descriptions métier dans les deux langues, selon la langue du navigateur.
- **Thèmes clair et sombre**, navigation au clavier, couleurs toujours doublées de pictogrammes et de libellés.

## Démarrage rapide

Avec les images publiées sur [Docker Hub](https://hub.docker.com/r/artificifrancis/querygami-frontend) (`linux/amd64` et `linux/arm64`), sans cloner le dépôt :

```bash
curl -fsSLO https://raw.githubusercontent.com/brucelightyear/querygami/main/deploy/compose.yaml
docker compose up -d
```

Ou à partir du code source :

```bash
git clone https://github.com/brucelightyear/querygami.git
cd querygami
docker compose up -d --build
```

Ouvrez ensuite <http://localhost:8080>, puis choisissez l'un des 15 exemples intégrés ou collez votre propre requête.

Pour changer de port, définissez `STM_WEB_PORT` (voir [.env.example](.env.example)). Pour fixer une version des images publiées, définissez `QUERYGAMI_VERSION`, par exemple `QUERYGAMI_VERSION=0.2.0`.

## Captures d'écran

![Interface de Querygami : éditeur SQL à gauche, matrice de transformation au centre, panneau d'inspection à droite](docs/assets/fr/screenshot-reference.png)

| Provenance de l'attribut `total` | CTE, mode détaillé, thème sombre |
| --- | --- |
| ![Provenance de l'attribut total : valeur, sélection des lignes et contexte mis en évidence](docs/assets/fr/screenshot-lineage.png) | ![Deux CTE alignées par nature d'opération, puis jointes](docs/assets/fr/screenshot-cte-dark.png) |

## Lire une matrice

| Ce que l'on voit | Signification |
| --- | --- |
| Cellule ▤ en première colonne | Une source de données (une ligne par occurrence de table ; une autojointure occupe deux lignes) |
| Cellule de même hauteur que son entrée | Étape unaire : `WHERE`, `GROUP BY`, `HAVING`, fenêtrage, `SELECT`, `DISTINCT`, `ORDER BY`, `LIMIT` |
| Cellule ⋈ / ∪ sur plusieurs lignes | Convergence : jointure ou opération ensembliste portant exactement sur ces lignes |
| ◧ préserve … | Côté préservé d'une jointure externe |
| Trait en tirets dans une cellule vide | Transit : l'ensemble attend ; aucune opération SQL |
| Cadre en tirets « CTE … » ou « sous-requête … » | Portée d'une CTE ou d'une sous-requête |
| Cellule ↗ et connecteur en tirets | Réutilisation d'un résultat déjà dessiné (CTE référencée deux fois) |
| Cellule rouge ⚠ | Construction pas encore prise en charge ; le reste de la requête est tout de même dessiné |

Les colonnes suivent l'ordre **logique** d'un bloc SELECT (sources → jointures → `WHERE` → agrégation → `HAVING` → fenêtrage → projection → `DISTINCT` → `ORDER BY` → `LIMIT`). Ce n'est pas le plan d'exécution de votre moteur de base de données.

Référence complète : [grammaire visuelle](docs/fr/grammaire-visuelle.md).

## Prise en charge du SQL

| État | Constructions |
| --- | --- |
| ✅ Pris en charge | `SELECT`, `DISTINCT` / `DISTINCT ON`, alias de tables et de colonnes, expressions calculées, `WHERE`, jointures `INNER` / `LEFT` / `RIGHT` / `FULL` / `CROSS` / implicites / `NATURAL` / `USING`, `GROUP BY` (y compris `ROLLUP`, `CUBE`, `GROUPING SETS`), agrégats, `HAVING`, `ORDER BY`, `LIMIT` / `OFFSET` / `TOP` / `FETCH`, CTE non récursives (y compris réutilisées), sous-requêtes dans `FROM`, `UNION [ALL]`, `INTERSECT`, `EXCEPT`, `CASE WHEN`, fonctions de fenêtrage, `QUALIFY`, sous-requêtes scalaires, `EXISTS`, `[NOT] IN (sous-requête)`, `ANY` / `ALL` |
| 🟡 Partiel | Sous-requêtes corrélées (représentées comme une convergence ; corrélation sur plusieurs niveaux simplifiée), `INSERT … SELECT` et `CREATE TABLE … AS SELECT` (la partie SELECT est dessinée) |
| ⛔ Diagnostiqué, non dessiné | CTE récursives, `LATERAL`, `UNNEST`, fonctions table, `PIVOT` / `UNPIVOT`, `TABLESAMPLE`, `MATCH_RECOGNIZE`, `CONNECT BY`, `UPDATE`, `DELETE`, `MERGE` |

Une construction non prise en charge produit toujours un diagnostic explicite. Querygami ne dessine jamais silencieusement une matrice sémantiquement fausse.

## Fonctionnement

```text
              backend (Python · FastAPI)                         frontend (React · TypeScript)
┌─────────┐   ┌──────────┐   ┌──────────────────────────┐        ┌───────────────────┐   ┌──────────────────┐
│   SQL   │──►│ SQLGlot  │──►│ modèle relationnel       │──JSON─►│ moteur de         │──►│ cellules CSS Grid│
│         │   │ AST      │   │ indépendant du dialecte, │        │ disposition (pur, │   │ + connecteurs SVG│
└─────────┘   └──────────┘   │ graphe, provenance,      │        │ déterministe)     │   └──────────────────┘
                             │ diagnostics              │        └───────────────────┘
                             └──────────────────────────┘
```

1. **Analyse** : SQLGlot tokenise et analyse la requête après des contrôles de taille, de nombre de jetons et d'imbrication. Les positions dans le source sont reconstruites à partir du flux de jetons, puis converties en UTF-16 pour l'éditeur.
2. **Modèle relationnel** : chaque bloc SELECT devient une chaîne d'opérateurs typés (`TABLE_SCAN`, `JOIN`, `FILTER`, `AGGREGATE`, `WINDOW`, `PROJECT`, `SORT`, `SET_OP`…), avec alias résolus, portées et provenance en trois facettes.
3. **Disposition** : un parcours en profondeur attribue une ligne à chaque feuille ; les entrées d'un opérateur occupent donc des lignes contiguës et fusionnent sans ambiguïté. Les opérateurs sont ensuite alignés par nature entre les branches, les écarts sont comblés par des cellules de transit, et une grille d'occupation valide le résultat.
4. **Rendu** : CSS Grid avec de vraies cellules `grid-row: span n`. L'export SVG redessine la même géométrie avec de simples rectangles et du texte.

Les choix de conception, les hypothèses et les limitations connues sont documentés dans les [décisions techniques](docs/fr/decisions.md).

## API

Le backend expose une petite API REST, documentée en OpenAPI sur `/docs` :

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `POST` | `/api/v1/sql/analyze` | `{ "sql": "...", "dialect": "postgres", "locale": "fr" }` → modèle relationnel, arêtes, provenance, diagnostics, localisations |
| `POST` | `/api/v1/sql/format` | SQL formaté dans le dialecte indiqué |
| `GET` | `/api/v1/dialects` | Dialectes disponibles |
| `GET` | `/api/v1/examples?locale=fr` | Requêtes de démonstration |
| `GET` | `/health` | État du service |

Une requête invalide est un résultat attendu, pas une erreur du serveur : la réponse est `200` avec `ok: false` et des diagnostics localisés. Le paramètre facultatif `locale` (`en` par défaut, ou `fr`) fixe la langue des diagnostics, des libellés et des descriptions métier.

```bash
curl -s localhost:8080/api/v1/sql/analyze \
  -H 'Content-Type: application/json' \
  -d '{"sql": "SELECT c.nom FROM clients c JOIN commandes o ON o.client_id = c.id", "dialect": "postgres", "locale": "fr"}'
```

## Configuration

Tous les réglages sont des variables d'environnement préfixées par `STM_` :

| Variable | Défaut | Description |
| --- | --- | --- |
| `STM_WEB_PORT` | `8080` | Port publié par Docker Compose |
| `STM_MAX_SQL_BYTES` | `100000` | Taille maximale d'une requête |
| `STM_MAX_TOKENS` | `20000` | Nombre maximal de jetons |
| `STM_MAX_NESTING_DEPTH` | `64` | Profondeur maximale de parenthèses |
| `STM_MAX_NODES` | `2000` | Nombre maximal d'opérateurs dans un modèle |
| `STM_ANALYZE_TIMEOUT_MS` | `5000` | Délai maximal d'une analyse |
| `STM_MAX_CONCURRENT_ANALYSES` | `4` | Analyses simultanées |
| `STM_LOG_SQL` | `false` | Journalisation du SQL soumis (désactivée par défaut) |
| `STM_CORS_ORIGINS` | `http://localhost:5173,…` | Origines autorisées lorsque le frontend est servi séparément |

## Développement

Prérequis : Python 3.11 ou plus récent, Node.js 22.22 (ou 24.15) ou plus récent.

```bash
# Backend : http://127.0.0.1:8000 (OpenAPI sur /docs)
cd backend
python -m venv .venv
.venv/bin/pip install -r requirements.txt pytest httpx duckdb     # Windows : .venv\Scripts\pip
.venv/bin/python -m uvicorn app.main:app --reload --port 8000

# Frontend : http://localhost:5173 (relaie /api vers le backend)
cd frontend
npm install
npm run dev
```

### Tests

| Commande | Portée |
| --- | --- |
| `cd backend && .venv/bin/python -m pytest` | Analyse, modèle relationnel, résolution des alias, dépendances, provenance, constructions non prises en charge, API, hypothèses sémantiques vérifiées avec DuckDB |
| `cd frontend && npx vitest run` | Moteur de disposition sur de vrais modèles du backend : pavage, chevauchements, stabilité, fusions, alignement, cas pièges, performance |
| `cd frontend && npx playwright install chromium && npx playwright test` | Parcours complets dans Chromium : saisie, rendu, sélection, provenance, dialectes, thème, modes, erreurs, exportations |
| `STM_E2E_URL=http://localhost:8080 npx playwright test` | Mêmes parcours contre l'instance Docker |

Sous Windows, lancez Vitest depuis PowerShell ou cmd, pas depuis Git Bash (voir les [limitations connues](docs/fr/decisions.md#3-limitations-connues)).

### Scripts utiles

| Script | Rôle |
| --- | --- |
| `backend/scripts/export_openapi.py` puis `npm run gen:api` | Régénère les types TypeScript à partir du contrat de l'API |
| `backend/scripts/export_fixtures.py` | Régénère les modèles utilisés par les tests de disposition |
| `backend/scripts/dump_examples.py` | Affiche le modèle relationnel de chaque exemple |
| `frontend/scripts/screenshots.mjs` | Capture chaque exemple pour une revue visuelle |
| `frontend/scripts/readme-assets.mjs [url] [en\|fr]` | Régénère les images du README dans une langue |

## Structure du projet

```text
querygami/
├── backend/            service FastAPI
│   ├── app/parser/       analyse SQLGlot, garde-fous, localisations
│   ├── app/relational/   construction du modèle, résolution des alias, provenance
│   ├── app/business/     phrases du mode métier
│   ├── app/models/       contrats Pydantic (publiés en OpenAPI)
│   └── tests/
├── frontend/           application React
│   ├── src/matrix/layout/        moteur de disposition et contenu des cellules
│   ├── src/matrix/renderer/      rendu CSS Grid, cadres, connecteurs
│   ├── src/matrix/interactions/  zoom, déplacement, mise en évidence
│   ├── src/editor/               intégration de Monaco
│   ├── src/export/               exportations SVG, PNG, JSON
│   └── tests/e2e/                Playwright
├── deploy/             compose.yaml pour les images Docker Hub
├── examples/           15 requêtes de démonstration
├── docs/
│   ├── en/               English documentation
│   └── fr/               documentation française
└── docker-compose.yml
```

## Documentation

| Document | Français | English |
| --- | --- | --- |
| Grammaire visuelle | [grammaire-visuelle.md](docs/fr/grammaire-visuelle.md) | [visual-grammar.md](docs/en/visual-grammar.md) |
| Décisions, hypothèses, limitations | [decisions.md](docs/fr/decisions.md) | [architecture-decisions.md](docs/en/architecture-decisions.md) |
| Cahier des charges d'origine | [specification.md](docs/fr/specification.md) | [specification.md](docs/en/specification.md) |
| Plan de réalisation initial (historique) | [plan-initial.md](docs/fr/plan-initial.md) | [initial-plan.md](docs/en/initial-plan.md) |
| Journal des modifications | [CHANGELOG.md](CHANGELOG.md) | [CHANGELOG.md](CHANGELOG.md) |

## Feuille de route

Pistes pour les prochaines versions, approximativement par ordre de priorité :

- [ ] Import facultatif d'un schéma, pour résoudre les colonnes non qualifiées et `SELECT *`
- [ ] Rendu virtualisé pour les très grandes matrices
- [ ] CTE récursives et `LATERAL`
- [ ] Comparaison côte à côte de deux requêtes
- [ ] Superposition des plans d'exécution physiques (`EXPLAIN`)
- [ ] Édition graphique avec régénération du SQL

Les suggestions sont les bienvenues dans les [issues](https://github.com/brucelightyear/querygami/issues).

## Contribuer

Les contributions sont bienvenues, en français ou en anglais. Consultez [CONTRIBUTING.md](CONTRIBUTING.md) pour installer le projet, exécuter les tests et proposer des modifications. Merci de respecter le [code de conduite](CODE_OF_CONDUCT.md).

Pour signaler une vulnérabilité, n'ouvrez pas d'issue publique : consultez [SECURITY.md](SECURITY.md).

## Remerciements

Querygami s'appuie sur [SQLGlot](https://github.com/tobymao/sqlglot) (analyse et formatage), [FastAPI](https://fastapi.tiangolo.com/), [Pydantic](https://docs.pydantic.dev/), [React](https://react.dev/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [Zustand](https://github.com/pmndrs/zustand), [Tailwind CSS](https://tailwindcss.com/), [Vite](https://vite.dev/), [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/) et [DuckDB](https://duckdb.org/) (vérifications pendant les tests uniquement).

## Licence

Copyright © 2026 Francis Couture

Querygami est un logiciel libre, distribué sous la [licence publique générale GNU Affero, version 3](LICENSE) (AGPL-3.0-only). Vous pouvez l'utiliser, l'étudier, le modifier et le redistribuer ; toute œuvre dérivée distribuée doit l'être sous la même licence, avec son code source. Si vous exploitez une version modifiée comme service en réseau, vous devez en proposer le code source aux utilisateurs de ce service.

La version 0.1.0 a été publiée sous licence MIT ; les versions suivantes sont sous AGPLv3.
