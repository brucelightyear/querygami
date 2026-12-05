# Delivery plan — SQL Transformation Matrix (STM)

> 🇫🇷 [Version française](../fr/plan-initial.md)
>
> Historical document: plan written before implementation. Some decisions changed (column placement, frontend dependencies); see [Architecture decisions, assumptions and limitations](architecture-decisions.md).

Source of requirements: [specification](specification.md). "§" numbers refer to its sections.

## 1. Starting point

- The working directory only contained the specification: no existing code, no git repository.
- Available tools: Python 3.12.10, Node 22.14 / npm 10.9, Docker 29.6 + Compose v5.3, git 2.55.
- Missing tools: `uv`, `pnpm`. The plan therefore uses `venv` + `pip` and `npm`.

## 2. Structuring decisions

| # | Decision | Reason |
| --- | --- | --- |
| D1 | The project is created at the root of the directory (`backend/`, `frontend/`, …), without a `sql-transformation-matrix/` subfolder. | The working directory is already dedicated to the project. |
| D2 | The backend produces the intermediate model, the graph, the lineage and the diagnostics. The layout engine is in TypeScript in the frontend, as pure functions. | Allowed by § 15; changing the display mode is recomputed without a network call. |
| D3 | The TypeScript contract types are generated from the OpenAPI schema (`openapi-typescript`), and the generated file is versioned. | A single contract (Pydantic), no drift between backend and frontend. |
| D4 | Each table occurrence is a matrix row. The vertical order is the depth-first traversal order of the plan, in SQL order. | In a tree, the leaves of any operator are then contiguous: merging is always possible without a connector and cannot include an unrelated relation. |
| D5 | Join inputs are never reordered. | Stability, and the preserved side of an outer join stays readable (top = left). |
| D6 | CTE used once: its sub-plan is integrated geometrically, with a scope label. CTE used several times: sub-plan drawn once, geometrically linked to its first consumer; the other consumers get a reference cell in the source column and an SVG connector. | Avoids visual duplication (§ 8) without suggesting a data partition (§ 5). |
| D7 | Predicate subqueries (`EXISTS`, `IN`, scalar) are represented as a convergence: the filter or projection cell also covers the rows of the subquery, with an explicit role (SEMI, ANTI, SCALAR). | They genuinely take part in the operation; this stays within the matrix grammar and limits connectors to case D6. |
| D8 | Cell content is a list of text lines (label + details), truncated with an ellipsis, without free wrapping. | Makes the layout deterministic and allows an SVG export with plain `<rect>` + `<text>`, readable in documentation or a presentation. |
| D9 | A "Result" column is added after the last transformation. | Required by § 5; the ASCII example of § 6 stops at the sort. |
| D10 | Monaco is served from the local npm package, with its workers built by Vite. | The default loader of `@monaco-editor/react` downloads Monaco from a CDN, which contradicts § 19. |
| D11 | French interface, strings grouped in a single module. | Consistent with the specification; translation possible later without an i18n library. |
| D12 | Frontend dependencies limited to: `@monaco-editor/react`, `monaco-editor`, `react-resizable-panels`, `zustand`. Custom hook for zoom and panning. | Simplicity (§ 3, § 23). |

## 3. Target architecture

```text
querygami/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI, CORS, limits, /health
│   │   ├── config.py          # environment variables (pydantic-settings)
│   │   ├── api/               # v1 routes: analyze, format, dialects, examples
│   │   ├── models/            # Pydantic contracts (intermediate model, diagnostics, lineage)
│   │   ├── parser/            # SQLGlot: parsing, errors, location, guards
│   │   ├── relational/        # AST → intermediate model, graph, unsupported constructs
│   │   ├── lineage/           # attribute lineage
│   │   └── business/          # business-mode sentences (deterministic templates)
│   ├── tests/
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/        # top bar, panels, inspection
│   │   ├── editor/            # Monaco, debounce, markers, decorations
│   │   ├── matrix/
│   │   │   ├── layout/        # layout engine (pure, no React)
│   │   │   ├── renderer/      # CSS Grid + SVG connector layer
│   │   │   └── interactions/  # zoom, panning, selection, full screen
│   │   ├── lineage/           # lineage highlighting
│   │   ├── export/            # SVG, PNG, JSON, SQL, printing
│   │   ├── services/          # API client, cancellation of obsolete responses
│   │   ├── state/             # zustand store
│   │   ├── types/             # types generated from OpenAPI + layout types
│   │   └── App.tsx
│   ├── tests/                 # Playwright
│   ├── nginx.conf
│   └── Dockerfile
├── examples/                  # 15 demo queries (.sql + metadata)
├── docs/                      # decisions, visual grammar, limitations
├── docker-compose.yml
├── .env.example
└── README.md
```

Pipeline (§ 7): SQL → SQLGlot → AST → **intermediate model** → dependency graph → *(HTTP)* → **matrix layout** → CSS Grid + SVG rendering.

## 4. Intermediate model (`analyze` contract)

```text
AnalyzeResponse
├── model
│   ├── version, dialect
│   ├── nodes[]      id, type, label, alias, scope, inputs[], parameters,
│   │                expressions[], attributesUsed[], outputAttributes[],
│   │                span {start, end} | null, business (business sentence) | null
│   ├── edges[]      from, to, kind (DATA | PREDICATE | REFERENCE), role (LEFT | RIGHT | INPUT | SEMI | ANTI | SCALAR)
│   ├── scopes[]     id, kind (ROOT | CTE | SUBQUERY), name, parent
│   └── outputs[]
├── lineage[]        output attribute → source columns, nodes involved,
│                    nature (VALUE | FILTER | CONTEXT), ambiguous + candidates
└── diagnostics[]    code, severity, message, span | null
```

Node types: `TABLE_SCAN`, `CTE_REF`, `VALUES`, `JOIN`, `FILTER` (WHERE and HAVING, distinguished by `parameters.phase`), `AGGREGATE`, `WINDOW`, `PROJECT`, `DISTINCT`, `SORT`, `LIMIT` (with OFFSET), `SET_OP`, `RESULT`, `UNSUPPORTED`.

Logical order per SELECT block: sources → joins (SQL order) → WHERE → GROUP BY / aggregates → HAVING → windowing → projection → DISTINCT → ORDER BY → LIMIT / OFFSET → result. It is a logical plan, presented as such in the interface (§ 6).

Rules:

- Deterministic identifiers (`type` + rank in the traversal).
- A join carries `join_type`, the complete `condition` and `preserved` (LEFT, RIGHT, BOTH, NONE).
- Any priority 3 construct (§ 9) becomes an `UNSUPPORTED` node carrying its SQL fragment, plus a diagnostic; the rest of the plan is kept. If the rest cannot be built without risk of semantic error, the response contains only the diagnostics.
- Unqualified column with several sources in scope, or `SELECT *`: lineage marked ambiguous with the list of candidates, never guessed (§ 13).

## 5. Matrix layout engine

Signature: `layout(model, options) → MatrixLayout { rows, columns, cells: MatrixCell[], connectors[], columnHeaders[], warnings[] }`. Pure function, no DOM access.

1. **Normalization**: build the graph from `edges`, check acyclicity, stable topological order (ties broken by identifier).
2. **Rows**: one row per leaf (`TABLE_SCAN`, `VALUES`, D6 reference cell), in depth-first traversal order.
3. **Vertical interval** of a node: union of the intervals of its geometric inputs (`DATA`, `PREDICATE`). Contiguous by construction (D4).
4. **Columns**: sources in column 0; an operator is placed in `1 + max(column of its inputs)` (as early as possible). `RESULT` occupies the last column across all rows.
5. **Transit**: between a node's column and its consumer's, a single neutral cell merged horizontally (`nodeId: null`).
6. **Compaction**: removal of empty columns, merging of consecutive transits. No compaction changes a vertical interval.
7. **Connectors**: one connector per `REFERENCE` edge, from the CTE output to the reference cell; orthogonal routing in the gutters, stable stacking order.
8. **Validation**: occupancy grid. An overlap, an undeclared hole or a non-contiguous interval raises a layout error shown as a red diagnostic, never as a wrong matrix.
9. **Column headers**: "Sources", "Join n", "Filtering", … if all cells of the column share the same category; otherwise "Step n".

Invariants tested on the whole corpus: no overlap; an operator's interval equals the union of its inputs; no unrelated row under a merged cell; two runs give byte-identical JSON.

Rendering: `grid-row` / `grid-column` with `span`, tracks sized by the browser. The compact, detailed and business modes only change the text lines of the cells, not the logical geometry. The SVG export reads the resolved track sizes (`getComputedStyle`) and redraws cells, text and connectors without `foreignObject`; the PNG is a rasterization of that SVG.

## 6. Phases

Each phase ends with its tests passing and a visual check in the browser (screenshots). No waiting for validation between phases, except in case of a real blocker (§ 21).

### Phase 0 — Bootstrap

- `git init`, `.gitignore`, `.env.example`, backend skeleton (FastAPI + `/health`) and frontend skeleton (Vite, React, TypeScript, Tailwind).
- Vite proxy to the backend, start scripts, Vitest and Pytest running on a trivial test.
- **Technical check to perform here**: precision of the positions (line, column, offset) that SQLGlot provides on AST nodes in the installed version. If insufficient, location will rely on the tokenizer's token stream. The result sets the strategy for the `span` field.

Output: both services start, `/health` responds, the page loads.

### Phase 1 — Proof of concept (core of the risk)

- Backend: SQLGlot parsing, Pydantic contracts, model construction for a SELECT with joins, WHERE, GROUP BY, ORDER BY; `analyze` endpoint.
- Frontend: layout engine (steps 1 to 8), minimal CSS Grid rendering, plain text area as editor.
- Tests: model of the § 6 reference query; layout invariants; snapshot of the expected layout (4 rows, join cells covering 2, 3 then 4 rows).

Output: the § 6 query is displayed with genuinely merged cells, matching the ASCII diagram, confirmed by a screenshot.

### Phase 2 — Usable application

- Rest of priority 1: DISTINCT, HAVING, LIMIT / OFFSET, all joins (preserved side shown by a text and graphic marker), aliases, computed expressions.
- Local Monaco (D10): highlighting, line numbers, formatting through `/format`, error markers, analysis after 400 ms of inactivity, obsolete responses cancelled (`AbortController` + sequence number).
- Interface layout: top bar, resizable and hideable editor panel, matrix, inspection panel.
- Interactions: selection, upstream and downstream dependency highlighting, zoom, fit, panning, full screen.
- Bidirectional SQL ↔ cell synchronization based on `span`.
- Compact and detailed modes; light and dark themes; § 14 color coding, always doubled by a label and a glyph.
- `dialects`, `examples`, `format` endpoints; examples 1 to 6, 11, 12, 14.
- Exports: model JSON, layout JSON, formatted SQL, SVG, PNG, print stylesheet.
- Guards: maximum SQL size, token count, AST depth, maximum analysis time, SQL absent from logs.

Output: full path typing → matrix → inspection → export on priority 1 queries.

### Phase 3 — Complex queries

- Non-recursive CTEs (D6), subqueries in FROM, displayed scopes.
- Set operations (teal merged cell, explicit operator).
- Window functions, CASE WHEN.
- Scalar subqueries, EXISTS, IN (D7); simple correlation flagged, complex correlation → `UNSUPPORTED`.
- SVG connectors and reference cells; improved compaction.
- Attribute lineage (VALUE, FILTER, CONTEXT, ambiguities) and highlighting when an output attribute is selected.
- Business mode: deterministic templates per operator type.
- Diagnostics for all of priority 3; examples 7 to 10, 13, 15.
- Performance: memoized cells, `content-visibility`, node cap with a diagnostic.

Output: the 15 examples produce either a valid matrix or an explicit diagnostic.

### Phase 4 — Validation and delivery

- Complete Pytest and Vitest (§ 18 list), including cases where geometry could mislead: outer joins, self-joins, reused CTEs, nested subqueries, set operations.
- Development tests on DuckDB or SQLite with synthetic data to validate the model's semantic assumptions (for example, the effect of a filter on the right table of a LEFT JOIN). The application never executes SQL.
- Playwright: typing, generation, cell selection, dialect change, theme change, error, export.
- Review of screenshots of the 15 examples in both themes; usability fixes.
- Docker: backend image (uvicorn), frontend image (build then nginx with `/api` proxy), working `docker compose up`, variables `STM_MAX_SQL_BYTES`, `STM_ANALYZE_TIMEOUT_MS`, `STM_CORS_ORIGINS`, `STM_LOG_SQL`, `STM_WEB_PORT`.
- `README.md` and `docs/`: decisions, assumptions, limitations, deviations from requirements.

Output: the eleven acceptance criteria of § 22 are checked one by one and recorded in the README.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Imprecise SQL location in SQLGlot | Check in phase 0; token-based fallback; `span` null rather than approximate (§ 4: "when reliable"). |
| Incorrect layout on a non-tree graph | Reference cells (D6): the geometric part remains a tree; blocking validation in step 8. |
| SVG export fidelity to the screen | Text in discrete lines (D8), sizes read from the browser, visual comparison in phase 4. |
| Non-interruptible analysis time (SQLGlot is synchronous) | Size, token and depth limits applied before parsing; execution outside the event loop with a timeout and a concurrency cap. |
| Scope creep (priority 3, graphical editing) | Out of MVP scope: explicit diagnostic only. |
| Unreadable matrix on very large queries | Compact mode by default beyond a threshold, automatic fit, node cap. |

## 8. Accepted deviations from the specification

- Structure at the root of the directory (D1).
- "Result" column added to the § 6 example (D9).
- SVG connectors reserved for reused CTEs; predicate subqueries go through geometry (D7).
- `pip` and `npm` instead of tools that are not installed.
