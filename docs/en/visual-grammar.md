# Visual grammar of the matrix

> 🇫🇷 [Version française](../fr/grammaire-visuelle.md)

The interface is available in English and French (selector in the top bar). Labels are given below in English, with their French equivalent where useful.

| Element | Representation | Glyph | Color |
| --- | --- | --- | --- |
| Source (table, VALUES) | One cell in column 0; name, alias, attributes used (detailed mode) | ▤ | gray |
| Reference | Hatched cell in column 0 pointing to a result already drawn (reused CTE), linked by a dashed connector | ↗ | gray |
| Scope (CTE, derived table) | Hatched cell "CTE name" or "AS alias"; the sub-plan is framed with a dashed, labeled border | ⌗ | gray |
| Unary transformation | Same height as its input: WHERE, HAVING, QUALIFY, GROUP BY, windowing, SELECT, DISTINCT, ORDER BY, LIMIT | σ Σ ω π δ ↓ # | blue, orange, purple, slate |
| Convergence | Vertically merged cell spanning exactly the rows of the participating datasets: joins, set operations, predicate subqueries | ⋈ ∪ | green, teal |
| Outer join | Preserved side stated in text: "◧ preserves …" (left), "◨" (right), "◼" (both) | ⋈ | green |
| Conditional expression | Attribute computed by CASE or IF, marked "◇" | ◇ | yellow |
| Transit | Neutral cell crossed by a dashed line: the dataset waits for its next transformation; no SQL operation | — | neutral |
| Result | Last column: output attributes, clickable to follow their lineage | ▶ | dark purple |
| Unsupported | Red cell; the rest of the query is kept | ⚠ | red |

## Reading the matrix

- Horizontal progression follows the **logical plan**, not the engine's execution order.
- In a convergence, the left input is always at the top. The role of a predicate input is shown next to the cell title: semi, anti or scalar.
- Column headers name the kind of operation when it is uniform, for example "Join 2" or "Filter", and "Step n" otherwise.
- Color is never the only cue: every cell shows a glyph and the name of its operator.

## Column headers

| English | French |
| --- | --- |
| Sources | Sources |
| Join | Jointure |
| Filter | Filtrage |
| Aggregation | Agrégation |
| Window | Fenêtrage |
| Projection | Projection |
| Deduplication | Dédoublonnage |
| Sort | Tri |
| Limit | Limitation |
| Set operation | Ensembliste |
| Scope | Portée |
| Result | Résultat |
| Step n (mixed column) | Étape n |

## Highlighting

| Situation | Style |
| --- | --- |
| Selected cell | solid blue outline |
| Upstream dependencies | faded solid outline |
| Downstream dependencies | dashed outline |
| Clause under the editor cursor | yellow outline |
| Lineage: value | purple, "value" tag |
| Lineage: row selection | dashed blue, "rows" tag |
| Lineage: context | dotted orange, "context" tag |
