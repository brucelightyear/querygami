<div align="center">

<img src="docs/assets/social-card.png" alt="Querygami: see a SQL query instead of deciphering it. A transformation matrix where every table is a row, every step a column and every join a merged cell." width="100%">

# Querygami

**Read SQL like a recipe.**<br>
Querygami turns SQL queries into *transformation matrices*: sources stacked on the left, operations flowing to the right, joins drawn as merged cells.

[![CI](https://github.com/brucelightyear/querygami/actions/workflows/ci.yml/badge.svg)](https://github.com/brucelightyear/querygami/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPLv3-blue.svg)](LICENSE)
![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-3776ab)
![Node 22+](https://img.shields.io/badge/node-22%2B-339933)
![SQLGlot](https://img.shields.io/badge/parser-SQLGlot-7c3aed)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

**English** · [Français](README.fr.md)

</div>

## Why Querygami?

Query visualizers usually draw boxes connected by arrows. On real queries, this quickly becomes a tangle in which it is hard to see *which data meets which*, and when.

Querygami (internal name: **SQL Transformation Matrix**, STM) borrows the layout of recipe diagrams instead:

- **Ingredients** — every table occurrence gets its own row in the first column.
- **Steps** — each operator is a cell; reading left to right follows the logical plan.
- **Mixing** — a join or set operation is a cell **merged vertically** over exactly the rows it combines. The geometry *is* the dependency graph.
- **Waiting** — a dataset that is not used yet travels through neutral *transit* cells until it is needed.
- **Plate** — the last column lists the result attributes.

For the query in the image above, you can see at a glance that `lignes` joins after `clients` and `commandes` are combined, and that `produits` comes in last. No arrows needed.

> [!NOTE]
> The interface is available in **English** and **French**. It follows your browser language and can be switched from the top bar. The demo queries use a small French sample schema (`clients` = customers, `commandes` = orders, `lignes` = order lines, `produits` = products).

## Features

- **Matrix layout engine**: deterministic and validated. Merged cells never cover an unrelated relation, and the tiling is checked for overlaps and holes before anything is drawn.
- **Live SQL editor** (Monaco): syntax highlighting, formatting, error squiggles, analysis 400 ms after you stop typing.
- **Two-way selection**: click a cell to highlight its SQL fragment and its upstream and downstream dependencies; place the cursor in a clause to highlight the matching cells.
- **Inspection panel**: operator, full SQL expression, inputs, attributes used (resolved to their tables), parameters, join condition and preserved side, aliases, source fragment.
- **Column-level lineage**: click a result attribute to see where its **values** come from, which operators **select its rows**, and which define its **grouping context**. Ambiguous references are flagged, never guessed.
- **Three display modes**: *compact*, *detailed* and *business* (plain-language sentences generated from templates, no LLM).
- **Semantic diagnostics**: for example, a warning when a `WHERE` filter on the nullable side of a `LEFT JOIN` silently turns it into an inner join.
- **Exports**: self-contained SVG, PNG, JSON of the relational model, JSON of the layout, formatted SQL, print.
- **Nine dialects** through SQLGlot: PostgreSQL, SQL Server / T-SQL, MySQL, SQLite, Oracle, Snowflake, BigQuery, Spark SQL, DuckDB.
- **Safe by design**: SQL is **never executed**, never logged by default, never sent to a third party. Everything runs locally, with no external CDN.
- **English and French interface**: labels, diagnostics and business descriptions in both languages, chosen from the browser language.
- **Light and dark themes**, keyboard navigation, and colors always doubled by glyphs and labels.

## Quick start

With the images published on [Docker Hub](https://hub.docker.com/r/artificifrancis/querygami-frontend) (`linux/amd64` and `linux/arm64`), no clone needed:

```bash
curl -fsSLO https://raw.githubusercontent.com/brucelightyear/querygami/main/deploy/compose.yaml
docker compose up -d
```

Or from the source code:

```bash
git clone https://github.com/brucelightyear/querygami.git
cd querygami
docker compose up -d --build
```

Then open <http://localhost:8080> and pick one of the 15 built-in examples, or paste your own query.

To change the port, set `STM_WEB_PORT` (see [.env.example](.env.example)). To pin a release of the published images, set `QUERYGAMI_VERSION`, for example `QUERYGAMI_VERSION=0.2.0`.

## Screenshots

![Querygami interface: SQL editor on the left, transformation matrix in the center, inspection panel on the right](docs/assets/screenshot-reference.png)

| Column lineage of `total` | CTEs, detailed mode, dark theme |
| --- | --- |
| ![Lineage of the total attribute: value, row selection and context highlighted](docs/assets/screenshot-lineage.png) | ![Two CTEs aligned by operation kind, then joined](docs/assets/screenshot-cte-dark.png) |

## Reading a matrix

| You see | It means |
| --- | --- |
| ▤ cell in the first column | A data source (one row per table occurrence; self-joins get two rows) |
| Cell with the same height as its input | Unary step: `WHERE`, `GROUP BY`, `HAVING`, window, `SELECT`, `DISTINCT`, `ORDER BY`, `LIMIT` |
| ⋈ / ∪ cell spanning several rows | Convergence: join or set operation over exactly those rows |
| ◧ préserve … | Preserved side of an outer join |
| Dashed line across an empty cell | Transit: the dataset waits; no SQL operation |
| Dashed frame labeled *CTE …* or *sous-requête …* | Scope of a CTE or subquery |
| ↗ cell + dashed connector | Reuse of a result already drawn (a CTE referenced twice) |
| Red ⚠ cell | Construct not supported yet; the rest of the query is still drawn |

Columns follow the **logical** order of a SELECT block (sources → joins → `WHERE` → aggregation → `HAVING` → windows → projection → `DISTINCT` → `ORDER BY` → `LIMIT`). This is not the execution plan of your database engine.

Full reference: [visual grammar](docs/en/visual-grammar.md).

## SQL support

| Status | Constructs |
| --- | --- |
| ✅ Supported | `SELECT`, `DISTINCT` / `DISTINCT ON`, table and column aliases, computed expressions, `WHERE`, `INNER` / `LEFT` / `RIGHT` / `FULL` / `CROSS` / implicit / `NATURAL` / `USING` joins, `GROUP BY` (incl. `ROLLUP`, `CUBE`, `GROUPING SETS`), aggregates, `HAVING`, `ORDER BY`, `LIMIT` / `OFFSET` / `TOP` / `FETCH`, non-recursive CTEs (including reused ones), subqueries in `FROM`, `UNION [ALL]`, `INTERSECT`, `EXCEPT`, `CASE WHEN`, window functions, `QUALIFY`, scalar subqueries, `EXISTS`, `[NOT] IN (subquery)`, `ANY` / `ALL` |
| 🟡 Partial | Correlated subqueries (shown as convergence; multi-level correlation simplified), `INSERT … SELECT` and `CREATE TABLE … AS SELECT` (the SELECT part is drawn) |
| ⛔ Diagnosed, not drawn | Recursive CTEs, `LATERAL`, `UNNEST`, table functions, `PIVOT` / `UNPIVOT`, `TABLESAMPLE`, `MATCH_RECOGNIZE`, `CONNECT BY`, `UPDATE`, `DELETE`, `MERGE` |

Unsupported constructs always produce an explicit diagnostic. Querygami never silently draws a semantically wrong matrix.

## How it works

```text
              backend (Python · FastAPI)                         frontend (React · TypeScript)
┌─────────┐   ┌──────────┐   ┌──────────────────────────┐        ┌───────────────────┐   ┌──────────────────┐
│   SQL   │──►│ SQLGlot  │──►│ dialect-independent      │──JSON─►│ matrix layout     │──►│ CSS Grid cells + │
│         │   │ AST      │   │ relational model, graph, │        │ engine (pure,     │   │ SVG connectors   │
└─────────┘   └──────────┘   │ lineage, diagnostics     │        │ deterministic)    │   └──────────────────┘
                             └──────────────────────────┘        └───────────────────┘
```

1. **Parsing**: SQLGlot tokenizes and parses the query after size, token and nesting checks. Source positions are rebuilt from the token stream and converted to UTF-16 for the editor.
2. **Relational model**: each SELECT block becomes a chain of typed operators (`TABLE_SCAN`, `JOIN`, `FILTER`, `AGGREGATE`, `WINDOW`, `PROJECT`, `SORT`, `SET_OP`, …) with resolved aliases, scopes and three-faceted lineage.
3. **Layout**: a depth-first traversal assigns one row per leaf, so every operator's inputs occupy contiguous rows and merge without ambiguity. Operators are then aligned by kind across branches, gaps are filled with transit cells, and an occupancy grid validates the result.
4. **Rendering**: CSS Grid with real `grid-row: span n` cells. The SVG export redraws the same geometry with plain rectangles and text.

The design choices, assumptions and known limitations are documented in [architecture decisions](docs/en/architecture-decisions.md).

## API

The backend exposes a small REST API, documented in OpenAPI at `/docs`:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/sql/analyze` | `{ "sql": "...", "dialect": "postgres", "locale": "en" }` → relational model, edges, lineage, diagnostics, source spans |
| `POST` | `/api/v1/sql/format` | Pretty-print SQL in the given dialect |
| `GET` | `/api/v1/dialects` | Available dialects |
| `GET` | `/api/v1/examples?locale=en` | Built-in demo queries |
| `GET` | `/health` | Service status |

An invalid query is an expected result, not a server error: the response is `200` with `ok: false` and located diagnostics. The optional `locale` (`en` by default, or `fr`) sets the language of diagnostics, labels and business descriptions.

```bash
curl -s localhost:8080/api/v1/sql/analyze \
  -H 'Content-Type: application/json' \
  -d '{"sql": "SELECT c.nom FROM clients c JOIN commandes o ON o.client_id = c.id", "dialect": "postgres"}'
```

## Configuration

All settings are environment variables with the `STM_` prefix:

| Variable | Default | Description |
| --- | --- | --- |
| `STM_WEB_PORT` | `8080` | Port published by Docker Compose |
| `STM_MAX_SQL_BYTES` | `100000` | Maximum query size |
| `STM_MAX_TOKENS` | `20000` | Maximum number of tokens |
| `STM_MAX_NESTING_DEPTH` | `64` | Maximum parenthesis depth |
| `STM_MAX_NODES` | `2000` | Maximum number of operators in a model |
| `STM_ANALYZE_TIMEOUT_MS` | `5000` | Analysis timeout |
| `STM_MAX_CONCURRENT_ANALYSES` | `4` | Concurrent analyses |
| `STM_LOG_SQL` | `false` | Log submitted SQL (off by default) |
| `STM_CORS_ORIGINS` | `http://localhost:5173,…` | Allowed origins when the frontend is served separately |

## Development

Prerequisites: Python 3.11+ and Node.js 22.22+ (or 24.15+).

```bash
# Backend: http://127.0.0.1:8000 (OpenAPI at /docs)
cd backend
python -m venv .venv
.venv/bin/pip install -r requirements.txt pytest httpx duckdb     # Windows: .venv\Scripts\pip
.venv/bin/python -m uvicorn app.main:app --reload --port 8000

# Frontend: http://localhost:5173 (proxies /api to the backend)
cd frontend
npm install
npm run dev
```

### Tests

| Command | Scope |
| --- | --- |
| `cd backend && .venv/bin/python -m pytest` | Parsing, relational model, alias resolution, dependencies, lineage, unsupported constructs, API, semantic assumptions checked against DuckDB |
| `cd frontend && npx vitest run` | Layout engine on real backend models: tiling, overlaps, stability, merges, alignment, tricky cases, performance |
| `cd frontend && npx playwright install chromium && npx playwright test` | End-to-end in Chromium: typing, rendering, selection, lineage, dialects, theme, modes, errors, exports |
| `STM_E2E_URL=http://localhost:8080 npx playwright test` | Same end-to-end suite against the Docker instance |

On Windows, run Vitest from PowerShell or cmd, not Git Bash (see [known limitations](docs/en/architecture-decisions.md#3-known-limitations)).

### Useful scripts

| Script | Purpose |
| --- | --- |
| `backend/scripts/export_openapi.py` then `npm run gen:api` | Regenerate the TypeScript types from the API contract |
| `backend/scripts/export_fixtures.py` | Regenerate the models used by the layout tests |
| `backend/scripts/dump_examples.py` | Print the relational model of every example |
| `frontend/scripts/screenshots.mjs` | Screenshot every example for visual review |
| `frontend/scripts/readme-assets.mjs [url] [en\|fr]` | Regenerate the images of the README in one language |

## Project structure

```text
querygami/
├── backend/            FastAPI service
│   ├── app/parser/       SQLGlot parsing, guards, source locations
│   ├── app/relational/   relational model builder, alias resolution, lineage
│   ├── app/business/     business-mode sentences
│   ├── app/models/       Pydantic contracts (published as OpenAPI)
│   └── tests/
├── frontend/           React application
│   ├── src/matrix/layout/        layout engine and cell content
│   ├── src/matrix/renderer/      CSS Grid rendering, frames, connectors
│   ├── src/matrix/interactions/  zoom, panning, highlighting
│   ├── src/editor/               Monaco integration
│   ├── src/export/               SVG, PNG, JSON exports
│   └── tests/e2e/                Playwright
├── deploy/             compose.yaml for the Docker Hub images
├── examples/           15 demo queries
├── docs/
│   ├── en/               English documentation
│   └── fr/               documentation française
└── docker-compose.yml
```

## Documentation

| Document | English | Français |
| --- | --- | --- |
| Visual grammar | [visual-grammar.md](docs/en/visual-grammar.md) | [grammaire-visuelle.md](docs/fr/grammaire-visuelle.md) |
| Architecture decisions, assumptions, limitations | [architecture-decisions.md](docs/en/architecture-decisions.md) | [decisions.md](docs/fr/decisions.md) |
| Original specification | [specification.md](docs/en/specification.md) | [specification.md](docs/fr/specification.md) |
| Initial delivery plan (historical) | [initial-plan.md](docs/en/initial-plan.md) | [plan-initial.md](docs/fr/plan-initial.md) |
| Changelog | [CHANGELOG.md](CHANGELOG.md) | [CHANGELOG.md](CHANGELOG.md) |

## Roadmap

Ideas for future versions, roughly in order of priority:

- [ ] Optional schema import, to resolve unqualified columns and `SELECT *`
- [ ] Virtualized rendering for very large matrices
- [ ] Recursive CTEs and `LATERAL`
- [ ] Side-by-side comparison of two queries
- [ ] Overlay of physical execution plans (`EXPLAIN`)
- [ ] Graphical editing with SQL regeneration

Suggestions are welcome in the [issues](https://github.com/brucelightyear/querygami/issues).

## Contributing

Contributions are welcome, in English or French. Read [CONTRIBUTING.md](CONTRIBUTING.md) to set up the project, run the tests and propose changes. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

To report a vulnerability, do not open a public issue: see [SECURITY.md](SECURITY.md).

## Acknowledgements

Querygami stands on the shoulders of [SQLGlot](https://github.com/tobymao/sqlglot) (parsing and formatting), [FastAPI](https://fastapi.tiangolo.com/), [Pydantic](https://docs.pydantic.dev/), [React](https://react.dev/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [Zustand](https://github.com/pmndrs/zustand), [Tailwind CSS](https://tailwindcss.com/), [Vite](https://vite.dev/), [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/) and [DuckDB](https://duckdb.org/) (test-time checks only).

## License

Copyright © 2026 Francis Couture

Querygami is free software, distributed under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0-only). You may use, study, modify and redistribute it; any distributed derivative work must be released under the same license, with its source code. If you run a modified version as a network service, you must offer its source code to the users of that service.

Version 0.1.0 was published under the MIT License; later versions are under AGPLv3.
