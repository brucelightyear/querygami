# Project — SQL Transformation Matrix

> 🇫🇷 [Version française](../fr/specification.md)
>
> Original specification (December 5, 2026) from which the first version was built. It is kept as is; deviations are documented in [Architecture decisions, assumptions and limitations](architecture-decisions.md). This is a translation of the French original, which remains the reference text.

## 1. Mission

Design and develop a working web application that automatically converts SQL queries into matrix-based visual representations.

Working name: **SQL Transformation Matrix (STM)**.

The application must offer a new way of visualizing SQL queries, inspired by recipe diagrams in which ingredients are laid out vertically and transformations progress horizontally, through successive merging of cells.

The result must be a usable application, not a mere mock-up or static demonstration.

## 2. Core concept

A SQL query can be seen as a data transformation recipe.

In this representation:

- Ingredients correspond to data sources.
- Operations correspond to relational operators.
- Horizontal progression represents successive transformations.
- Vertical merging of cells represents the convergence of several datasets.
- Vertical splitting represents the divergence of flows.
- The last column represents the query result.

The representation must favor adjacent cells, groupings and merges rather than boxes connected by arrows.

Do not reproduce a traditional flowchart, an entity-relationship diagram or a Mermaid-style diagram.

The matrix itself is the main innovation of the project.

## 3. Technology architecture

Use a simple, modern and easily extensible architecture.

### Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- Monaco Editor for SQL editing
- CSS Grid for the matrix rendering engine
- SVG as a complement for dependencies that cannot be represented by cell geometry alone
- Vitest for unit tests
- Playwright for functional tests

### Backend

- Python
- FastAPI
- SQLGlot for SQL parsing
- Pydantic for data contracts
- Pytest for tests

### Deployment

- Docker
- Docker Compose
- Configuration through environment variables

Do not introduce a database, an authentication system, a message queue or a dependency on an LLM for the MVP.

If a project already exists in the working directory, examine its architecture before introducing new dependencies.

## 4. User interface

Create a professional, sober and minimalist interface, intended mainly for developers, data architects, analysts and BI specialists.

The interface must include:

### Top bar

- Application name.
- SQL dialect selection.
- Demo query selection.
- Visualize button.
- Export options.
- Light or dark theme selection.

### Left panel — SQL editor

Integrate Monaco Editor with:

- SQL syntax highlighting.
- Line numbers.
- Automatic formatting.
- Error indication.
- Automatic analysis after a short period of inactivity.
- Ability to resize or hide the panel.

### Right panel — Transformation matrix

Dynamically display the matrix representation of the query.

Provide:

- Zoom in and out.
- Automatic fit to the available space.
- Horizontal and vertical panning.
- Full-screen mode.
- Cell selection.
- Dependency highlighting.
- Compact or detailed display.

The matrix must occupy most of the available space when the SQL editor is hidden.

### Inspection panel

When a cell is selected, display:

- The operator type.
- The corresponding SQL expression.
- The data sources.
- The attributes used.
- The transformation parameters.
- The join conditions.
- The aliases.
- Incoming and outgoing dependencies.
- The corresponding portion of SQL code when its location can be reliably determined.

## 5. Visual grammar

Define a consistent graphical grammar.

### Data source

A source is represented by a cell in the first column.

It contains:

- The table name.
- Its alias.
- Optionally, its schema and the attributes used.

### Unary transformation

A transformation applied to a single dataset keeps the height of the previous cell.

Examples:

- WHERE
- SELECT
- DISTINCT
- GROUP BY
- HAVING
- ORDER BY
- LIMIT
- Window functions

### Convergence transformation

An operation combining several datasets is represented by a vertically merged cell spanning the rows of the participating datasets.

Examples:

- INNER JOIN
- LEFT JOIN
- RIGHT JOIN
- FULL OUTER JOIN
- CROSS JOIN
- UNION
- UNION ALL
- INTERSECT
- EXCEPT

Geometry alone is not enough to distinguish these operations. Each cell must explicitly identify its operator and parameters.

For outer joins, clearly indicate which dataset is preserved.

### Divergence transformation

A source used by several processing steps may be represented by a vertical split or by visual references to the branches concerned.

A divergence must not be interpreted as a partition of the data, unless the SQL operation actually has that semantics.

### Transit

When a dataset does not yet take part in a transformation, represent its transit with a neutral cell.

This cell does not correspond to any SQL operation.

### Result

The last column represents the logical result of the query, with its output attributes and their aliases.

Do not present fictitious data results.

## 6. Reference example

Use this query as the reference scenario:

```sql
SELECT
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
```

*(Table and column names are French: `clients` = customers, `commandes` = orders, `lignes` = order lines, `produits` = products, `nom` = name, `categorie` = category, `quantite` = quantity, `prix` = price, `statut` = status, `PAYEE` = paid.)*

The representation must follow this principle:

```text
Sources     Join 1       Join 2       Join 3       Filtering   Aggregation   Projection   Sort
┌──────────┬────────────┬────────────┬────────────┬───────────┬─────────────┬────────────┬──────────┐
│ clients  │            │            │            │           │             │            │          │
├──────────┤ INNER JOIN │            │            │           │             │            │          │
│commandes │ c.id       │ INNER JOIN │            │           │ GROUP BY    │            │          │
├──────────┼────────────┤ o.id       │ INNER JOIN │ WHERE     │ nom         │ nom        │ ORDER BY │
│ lignes   │            │            │ l.produit  │ statut    │ categorie   │ categorie  │ total    │
├──────────┼────────────┼────────────┤            │ = PAYEE   │             │ total      │ DESC     │
│ produits │            │            │            │           │ SUM(...)    │            │          │
└──────────┴────────────┴────────────┴────────────┴───────────┴─────────────┴────────────┴──────────┘
```

This ASCII example only illustrates the geometric principle.

In the application, cells must actually be merged and their dimensions computed automatically. SQL conditions must be complete and accessible in the inspection panel.

The progression must represent the logical plan of the query, and must not claim to represent its actual execution order by the database engine.

## 7. Intermediate model

Do not generate the matrix directly from the SQLGlot syntax tree.

Introduce an intermediate representation that is independent of the SQL dialect and of the graphics engine.

Architectural pipeline:

```text
SQL
  → Parsing
  → AST
  → Intermediate relational model
  → Dependency graph
  → Matrix layout algorithm
  → Graphical representation
```

The intermediate model must distinguish relations, operators, dependencies, expressions and attributes.

Conceptual example:

```json
{
  "version": "1.0",
  "dialect": "postgres",
  "nodes": [
    {
      "id": "source_1",
      "type": "TABLE_SCAN",
      "label": "clients",
      "alias": "c",
      "inputs": [],
      "parameters": {
        "table": "clients"
      }
    },
    {
      "id": "source_2",
      "type": "TABLE_SCAN",
      "label": "commandes",
      "alias": "o",
      "inputs": [],
      "parameters": {
        "table": "commandes"
      }
    },
    {
      "id": "join_1",
      "type": "JOIN",
      "label": "INNER JOIN",
      "inputs": ["source_1", "source_2"],
      "parameters": {
        "join_type": "INNER",
        "condition": "c.id = o.client_id"
      }
    }
  ],
  "outputs": ["join_1"],
  "diagnostics": []
}
```

The model must later allow:

- SQL generation.
- Graphical editing of queries.
- Query comparison.
- Attribute lineage analysis.
- Integration of physical execution plans.

These advanced features are not required for the MVP.

## 8. Matrix layout engine

This component is the technical core of the project.

Develop a deterministic algorithm that turns the relational graph into a matrix of positioned and sized cells.

Each graphical cell must have at least:

```typescript
interface MatrixCell {
  id: string;
  nodeId: string | null;
  rowStart: number;
  rowSpan: number;
  columnStart: number;
  columnSpan: number;
  type: string;
  label: string;
  details?: string[];
  inputIds: string[];
  outputIds: string[];
}
```

### Layout rules

1. Identify the data sources.
2. Build the dependency graph between operators.
3. Determine a topological order when the graph is acyclic.
4. Arrange the sources vertically so as to maximize the proximity of datasets that must be combined.
5. Assign operators to transformation columns.
6. Compute the vertical intervals occupied by each dataset.
7. Merge cells when datasets converge and their intervals are compatible.
8. Insert transit cells when needed.
9. Compact the matrix without altering the semantics of the dependencies.
10. Validate that no cells overlap.
11. Produce explicit connectors for dependencies that cannot be represented by geometry alone.

The engine must try to minimize:

- The number of unnecessary columns.
- Empty space.
- Connector crossings.
- Visual duplication of sources.
- Vertical displacements.
- Reading ambiguities.

The layout must be stable: an identical query must produce an identical matrix.

Never sacrifice semantic validity to obtain a more compact representation.

Cell merges must never accidentally include relations that do not take part in the operation.

## 9. SQL operators to support

### Priority 1 — MVP

- SELECT
- SELECT DISTINCT
- FROM
- Table and column aliases
- WHERE
- INNER JOIN
- LEFT JOIN
- RIGHT JOIN
- FULL OUTER JOIN
- CROSS JOIN
- GROUP BY
- Aggregate functions
- HAVING
- ORDER BY
- LIMIT
- OFFSET
- Computed expressions

### Priority 2

- WITH / non-recursive CTEs
- Subqueries in FROM
- UNION
- UNION ALL
- INTERSECT
- EXCEPT
- CASE WHEN
- Window functions
- Scalar subqueries
- EXISTS
- IN with a subquery

### Priority 3 — Future work

- Complex correlated subqueries
- Recursive CTEs
- LATERAL
- PIVOT / UNPIVOT
- INSERT INTO SELECT
- CREATE TABLE AS SELECT
- UPDATE
- DELETE
- MERGE

For any unsupported construct, display an explicit diagnostic and keep as much of the rest of the representation as possible.

Never silently produce a semantically incorrect matrix.

## 10. SQL dialects

Use SQLGlot's capabilities to progressively support:

- PostgreSQL
- Microsoft SQL Server / T-SQL
- MySQL
- SQLite
- Oracle
- Snowflake
- BigQuery
- Spark SQL
- DuckDB

Prioritize PostgreSQL and T-SQL for MVP testing.

Keep the original dialect in the intermediate model.

## 11. Interaction between SQL and the matrix

Implement bidirectional visual synchronization of the selection.

When a user selects a cell:

- Highlight the corresponding SQL fragment, when its location is available.
- Display its properties.
- Highlight the cells it depends on.

When a user selects a SQL expression:

- Identify the corresponding operators when possible.
- Highlight the associated cells.

For the MVP, SQL remains the source of truth.

Graphical editing of operators and automatic regeneration of SQL will be introduced later.

## 12. Display modes

### Compact mode

Display only:

- Tables.
- Operators.
- Essential conditions.
- Groupings.
- Output attributes.

### Detailed mode

Also display:

- Full expressions.
- Aliases.
- Attributes used.
- Operator parameters.
- Dependencies.
- Available information about attribute lineage.

### Business mode

When possible, display a simplified, deterministic description of the operations.

Examples:

- Filter paid orders.
- Group sales by customer.
- Compute the total amount.
- Sort results by decreasing amount.

This mode must not depend on an LLM.

## 13. Data lineage

Introduce a first attribute lineage capability.

For example:

```sql
SELECT
    c.nom,
    SUM(l.quantite * l.prix) AS total
FROM clients c
JOIN commandes o ON o.client_id = c.id
JOIN lignes l ON l.commande_id = o.id
GROUP BY c.nom;
```

When the user selects the `total` attribute, highlight:

- `lignes.quantite`
- `lignes.prix`
- The multiplication.
- The SUM aggregation.
- The joins and other operators required to build the result.

Distinguish:

- Direct provenance of values.
- Dependencies related to row selection.
- Dependencies related to grouping and relational context.

Without a database schema, some references may be ambiguous. Identify these situations explicitly rather than inventing their provenance.

## 14. Graphic design

The matrix must be visually compact and favor the look of a technical document or scientific table.

Use:

- Thin borders.
- Adjacent rectangular cells.
- Visually explicit groupings.
- Readable typography.
- Limited spacing.
- Discreet colors.

Proposed color coding:

- Gray: data sources.
- Blue: filters.
- Green: joins.
- Orange: aggregations.
- Purple: projections and computed expressions.
- Teal: set operations.
- Discreet yellow: conditional operations.
- Red: errors and unsupported constructs.

Color must never be the only way to identify an operator.

Avoid unnecessary decorative elements, large floating cards, heavy shadows and ubiquitous connectors.

The interface must make it possible to understand a complex query at a glance.

## 15. Backend API

Implement the following endpoints:

### POST /api/v1/sql/analyze

Input:

```json
{
  "sql": "SELECT * FROM clients",
  "dialect": "postgres"
}
```

Output:

- Intermediate relational model.
- Dependency graph.
- Available lineage information.
- Diagnostics.
- Source code location information when available.

### POST /api/v1/sql/format

Returns the formatted SQL.

### GET /api/v1/dialects

Returns the available dialects.

### GET /api/v1/examples

Returns the demo queries.

### GET /health

Returns the service status.

Document the contracts with OpenAPI.

The matrix layout engine may be implemented in TypeScript in the frontend so that the representation can be recomputed locally when the display mode changes.

## 16. Export

Allow the representation to be exported in the following formats:

- SVG.
- PNG.
- JSON of the intermediate relational model.
- JSON of the matrix layout.
- Formatted SQL.

The SVG export must produce a self-contained diagram, usable in technical documentation or a presentation.

Provide clean printing of the diagram.

## 17. Demo queries

Include at least the following scenarios:

1. Simple selection.
2. Filtering and projection.
3. Join between two tables.
4. Successive joins between four tables.
5. Aggregation with GROUP BY and HAVING.
6. Financial indicator computation.
7. Several independent CTEs followed by joins.
8. UNION ALL.
9. Subquery in FROM.
10. Window function.
11. Self-join with distinct aliases.
12. LEFT JOIN with a filter on the right-hand relation.
13. Reuse of the same CTE in several branches.
14. Invalid SQL query.
15. Valid but unsupported SQL construct.

These examples must be directly accessible from the interface.

## 18. Tests

Create unit tests for:

- Parsing.
- Building the intermediate model.
- Alias resolution.
- Dependencies between operators.
- Attribute lineage.
- The matrix layout engine.
- Overlap detection.
- Layout stability.
- Unsupported constructs.
- Error handling.

Pay particular attention to situations where geometry could produce an incorrect representation:

- Outer joins.
- Non-adjacent sources.
- CTE reuse.
- Self-joins.
- Nested subqueries.
- Set operations.
- Multiple dependencies.

When relevant, use SQLite or DuckDB in development tests to check some semantic assumptions on synthetic datasets.

The application itself must not execute the SQL queries it is given.

Add Playwright tests covering:

- Entering a query.
- Generating the diagram.
- Selecting a cell.
- Changing the dialect.
- Changing the theme.
- Error handling.
- Export.

## 19. Security and performance

- Never execute the SQL submitted by the user.
- Never use SQL expressions as Python or JavaScript code.
- Escape displayed content.
- Limit query size.
- Limit the complexity and depth of analyzed expressions.
- Provide maximum analysis timeouts.
- Avoid logging SQL content by default.
- Avoid any transmission to an external service.
- Add a debounce mechanism in the editor.
- Cancel or ignore analysis responses that have become obsolete.
- Provide an efficient rendering mechanism for large matrices.

The application must be able to run entirely on local infrastructure.

## 20. Project structure

Initial proposal:

```text
sql-transformation-matrix/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── parser/
│   │   ├── relational/
│   │   ├── lineage/
│   │   ├── models/
│   │   └── main.py
│   ├── tests/
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── editor/
│   │   ├── matrix/
│   │   │   ├── layout/
│   │   │   ├── renderer/
│   │   │   └── interactions/
│   │   ├── lineage/
│   │   ├── services/
│   │   ├── types/
│   │   └── App.tsx
│   └── tests/
├── examples/
├── docs/
├── docker-compose.yml
└── README.md
```

Adapt this structure if needed, without introducing unjustified architectural complexity.

## 21. Delivery method

Proceed in functional increments.

### Phase 1 — Proof of concept

- Initialize the project.
- Integrate SQLGlot.
- Build the intermediate relational model.
- Develop the first matrix algorithm.
- Display a query with several successive joins.
- Visually validate the principle of merged cells.

### Phase 2 — Usable application

- Integrate Monaco Editor.
- Connect the editor to the backend.
- Add cell interactions.
- Add compact and detailed modes.
- Implement exports.
- Integrate the examples.

### Phase 3 — Complex queries

- Add CTEs.
- Add subqueries.
- Add set operations.
- Add window functions.
- Improve the layout engine.

### Phase 4 — Validation

- Run the tests.
- Check the representations in a browser.
- Review screenshots.
- Fix usability issues.
- Document the limitations.
- Finalize the Docker deployment.

Do not wait for human validation between phases, unless there is a real blocker.

## 22. Acceptance criteria

The MVP is considered functional if:

- A SQL query can be typed or pasted into the interface.
- The matrix representation is generated automatically.
- Cells are actually merged according to dependencies.
- Successive joins are immediately understandable.
- Independent operators remain visually distinct.
- SQL conditions can be consulted.
- Cell selection makes it possible to inspect transformations.
- The representation can be exported.
- Unsupported queries produce explicit diagnostics.
- Automated tests pass.
- The application can be started locally with Docker Compose.

## 23. Final instructions

Start by examining the working directory, then build the application.

Do not stop at producing an architecture plan.

Implement the components, install the dependencies, start the services, run the tests and check the interface in a browser.

Use screenshots to validate the visual quality of the matrix.

Favor a simple, working, modular and extensible solution over a prematurely complex architecture.

Document important technical decisions, assumptions, limitations and deviations from the requirements.

The main goal of this first version is to demonstrate that a matrix representation of relational transformations can be a relevant alternative to traditional graphical representations of SQL queries.

The transformation matrix is the product. The SQL editor is the means of feeding it.
