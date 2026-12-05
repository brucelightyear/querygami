import type { LineageEntry } from '../../types/model'
import type { MatrixLayout } from '../layout/types'

export type Highlight =
  | 'selected'
  | 'upstream'
  | 'downstream'
  | 'editor'
  | 'value'
  | 'filter'
  | 'context'
  | 'passthrough'

function closure(start: string, next: (id: string) => string[]): Set<string> {
  const seen = new Set<string>()
  const stack = [...next(start)]
  while (stack.length) {
    const id = stack.pop()!
    if (seen.has(id)) continue
    seen.add(id)
    stack.push(...next(id))
  }
  return seen
}

/** Cellules de transit situées entre deux cellules mises en évidence. */
function markPassthrough(layout: MatrixLayout, map: Map<string, Highlight>) {
  for (const c of layout.cells) {
    if (c.category !== 'transit') continue
    if (map.has(c.inputIds[0]) && map.has(c.outputIds[0])) map.set(c.id, 'passthrough')
  }
}

export function computeHighlights(
  layout: MatrixLayout | null,
  selection: { cellId: string | null; attribute: string | null },
  lineage: LineageEntry[],
  editorHits: string[],
): Map<string, Highlight> {
  const map = new Map<string, Highlight>()
  if (!layout) return map
  const byId = new Map(layout.cells.map((c) => [c.id, c]))

  if (selection.cellId && byId.has(selection.cellId)) {
    const inputs = (id: string) => byId.get(id)?.inputIds ?? []
    const outputs = (id: string) => byId.get(id)?.outputIds ?? []
    for (const id of closure(selection.cellId, outputs)) map.set(id, 'downstream')
    for (const id of closure(selection.cellId, inputs)) map.set(id, 'upstream')
    map.set(selection.cellId, 'selected')
    markPassthrough(layout, map)
    return map
  }

  if (selection.attribute) {
    const entry = lineage.find((l) => l.attribute === selection.attribute)
    if (entry) {
      const put = (nodeId: string, h: Highlight) => {
        const cellId = layout.cellByNode[nodeId]
        if (cellId && !map.has(cellId)) map.set(cellId, h)
      }
      entry.value.nodes.forEach((n) => put(n, 'value'))
      entry.filter.nodes.forEach((n) => put(n, 'filter'))
      entry.context.nodes.forEach((n) => put(n, 'context'))
      // Les références vers une CTE suivent la cellule qu'elles désignent.
      for (const c of layout.cells) {
        if (c.category === 'reference' && c.refNodeId) {
          const target = map.get(layout.cellByNode[c.refNodeId])
          const consumer = map.get(c.outputIds[0])
          if (target && consumer) map.set(c.id, target)
        }
      }
      markPassthrough(layout, map)
    }
    return map
  }

  for (const id of editorHits) if (byId.has(id)) map.set(id, 'editor')
  return map
}
