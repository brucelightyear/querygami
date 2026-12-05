/**
 * Moteur de disposition matricielle.
 *
 * Transforme le graphe relationnel en cellules positionnées et fusionnées.
 * Fonction pure et déterministe : un même modèle produit toujours la même disposition.
 *
 * Principe :
 *  1. Parcours en profondeur depuis la sortie, entrées dans l'ordre du SQL.
 *     Un nœud déjà placé (CTE réutilisée) n'est pas redessiné : son consommateur
 *     reçoit une cellule de référence et un connecteur explicite.
 *  2. Chaque feuille occupe une ligne, dans l'ordre du parcours. Les feuilles d'un
 *     sous-arbre sont donc contiguës : la cellule d'un opérateur couvre exactement
 *     l'union des lignes de ses entrées, sans jamais englober une relation étrangère.
 *  3. Colonne d'un opérateur : 1 + colonne maximale de ses entrées (au plus tôt), ce qui
 *     fixe la largeur minimale ; puis chaque opérateur choisit, entre ses positions au plus
 *     tôt et au plus tard, la colonne qui aligne les opérations de même nature.
 *  4. Entre une entrée et son consommateur, une cellule de transit neutre comble l'écart.
 *  5. Par récurrence, le sous-arbre d'un nœud en colonne c remplit exactement les
 *     colonnes 0..c de ses lignes : la matrice est pavée sans trou ni chevauchement.
 *     La validation finale le vérifie et refuse toute disposition incorrecte.
 */
import type { ModelNode, RelationalModel } from '../../types/model'
import { CATEGORY_OF, COLUMN_TITLE, NUMBERED, type Category } from './categories'
import {
  LayoutError,
  type ColumnHeader,
  type Connector,
  type MatrixCell,
  type MatrixLayout,
  type ScopeFrame,
} from './types'

interface TreeItem {
  cellId: string
  nodeId: string | null
  refOf?: string
  parentNodeId: string | null
  role: string | null
  children: TreeItem[]
  rowStart: number
  rowEnd: number
  column: number
}

export const nodeCellId = (nodeId: string) => `c:${nodeId}`

export function computeLayout(model: RelationalModel): MatrixLayout {
  const nodes = new Map<string, ModelNode>(model.nodes.map((n) => [n.id, n]))
  const roleOf = new Map<string, string>()
  const consumers = new Map<string, string[]>()
  for (const e of model.edges) {
    roleOf.set(`${e.source}->${e.target}`, e.role)
    const list = consumers.get(e.source) ?? []
    list.push(e.target)
    consumers.set(e.source, list)
  }
  if (model.outputs.length === 0) throw new LayoutError('Le modèle ne déclare aucune sortie.')

  const placed = new Set<string>()
  const visiting = new Set<string>()
  const references: TreeItem[] = []
  let nextRow = 0

  const visit = (nodeId: string, parentNodeId: string | null): TreeItem => {
    const node = nodes.get(nodeId)
    if (!node) throw new LayoutError(`Nœud inconnu : ${nodeId}`)
    if (visiting.has(nodeId)) throw new LayoutError(`Cycle détecté au nœud ${nodeId}`)
    visiting.add(nodeId)
    placed.add(nodeId)
    const children: TreeItem[] = []
    for (const input of node.inputs) {
      const role = roleOf.get(`${input}->${nodeId}`) ?? null
      if (visiting.has(input)) throw new LayoutError(`Cycle détecté au nœud ${input}`)
      if (placed.has(input)) {
        const ref: TreeItem = {
          cellId: `r:${nodeId}:${input}`,
          nodeId: null,
          refOf: input,
          parentNodeId: nodeId,
          role,
          children: [],
          rowStart: nextRow,
          rowEnd: nextRow + 1,
          column: 0,
        }
        nextRow += 1
        references.push(ref)
        children.push(ref)
      } else {
        const child = visit(input, nodeId)
        child.role = role
        children.push(child)
      }
    }
    visiting.delete(nodeId)
    if (children.length === 0) {
      const leaf: TreeItem = {
        cellId: nodeCellId(nodeId), nodeId, parentNodeId, role: null, children,
        rowStart: nextRow, rowEnd: nextRow + 1, column: 0,
      }
      nextRow += 1
      return leaf
    }
    return {
      cellId: nodeCellId(nodeId), nodeId, parentNodeId, role: null, children,
      rowStart: children[0].rowStart,
      rowEnd: children[children.length - 1].rowEnd,
      column: 1 + Math.max(...children.map((c) => c.column)),
    }
  }

  const root = visit(model.outputs[0], null)

  alignColumns(root, nodes)

  const warnings: string[] = []
  const unplaced = model.nodes.filter((n) => !placed.has(n.id))
  if (unplaced.length) {
    warnings.push(`Nœuds non reliés à la sortie, non représentés : ${unplaced.map((n) => n.id).join(', ')}`)
  }

  const rows = root.rowEnd
  const columns = root.column + 1
  const cells: MatrixCell[] = []
  const cellByNode: Record<string, string> = {}

  const inputCellsOf = (item: TreeItem) => item.children.map((c) => c.cellId)

  const emit = (item: TreeItem) => {
    for (const child of item.children) emit(child)
    if (item.refOf) {
      const target = nodes.get(item.refOf)!
      cells.push({
        id: item.cellId, nodeId: null, refNodeId: item.refOf,
        rowStart: item.rowStart, rowSpan: 1, columnStart: 0, columnSpan: 1,
        type: 'REFERENCE', label: referenceLabel(target, nodes),
        inputIds: [nodeCellId(item.refOf)], outputIds: item.parentNodeId ? [nodeCellId(item.parentNodeId)] : [],
        category: 'reference', scope: item.parentNodeId ? nodes.get(item.parentNodeId)!.scope : null, role: item.role,
      })
    } else if (item.nodeId) {
      const node = nodes.get(item.nodeId)!
      const outs = (consumers.get(item.nodeId) ?? []).map((consumer) =>
        references.find((r) => r.refOf === item.nodeId && r.parentNodeId === consumer)?.cellId ?? nodeCellId(consumer),
      )
      cells.push({
        id: item.cellId, nodeId: item.nodeId,
        rowStart: item.rowStart, rowSpan: item.rowEnd - item.rowStart,
        columnStart: item.column, columnSpan: 1,
        type: node.type, label: node.label,
        inputIds: inputCellsOf(item), outputIds: outs,
        category: CATEGORY_OF[node.type], scope: node.scope, role: item.role,
      })
      cellByNode[item.nodeId] = item.cellId
    }
    // Transits entre chaque entrée et ce nœud
    for (const child of item.children) {
      const gap = item.column - child.column - 1
      if (gap > 0) {
        cells.push({
          id: `t:${child.cellId}`, nodeId: null,
          rowStart: child.rowStart, rowSpan: child.rowEnd - child.rowStart,
          columnStart: child.column + 1, columnSpan: gap,
          type: 'TRANSIT', label: '',
          inputIds: [child.cellId], outputIds: [item.cellId],
          category: 'transit', scope: null, role: null,
        })
      }
    }
  }
  emit(root)

  const connectors: Connector[] = references.map((r) => ({
    id: `k:${r.cellId}`,
    fromCellId: nodeCellId(r.refOf!),
    toCellId: r.cellId,
    kind: 'REFERENCE',
  }))

  validate(cells, rows, columns)

  return {
    rows,
    columns,
    cells,
    connectors,
    frames: computeFrames(model, cells, nodes),
    headers: computeHeaders(cells, columns),
    cellByNode,
    warnings,
  }
}

/**
 * Alignement des colonnes.
 *
 * Chaque opérateur peut occuper toute colonne comprise entre sa position au plus tôt
 * (1 + colonne de ses entrées) et sa position au plus tard (juste avant son consommateur
 * placé au plus tard). Parcours postfixe déterministe : on choisit de préférence une
 * colonne contenant déjà des opérations de même nature, sinon une colonne libre,
 * sinon la plus à gauche. Les contraintes de précédence sont toujours respectées,
 * donc le pavage reste exact.
 */
function alignColumns(root: TreeItem, nodes: Map<string, ModelNode>) {
  const latest = new Map<TreeItem, number>()
  const bound = (item: TreeItem, hi: number) => {
    latest.set(item, item.children.length ? hi : 0)
    for (const child of item.children) bound(child, hi - 1)
  }
  bound(root, root.column)

  const used = new Map<number, Set<Category>>()
  const assign = (item: TreeItem) => {
    for (const child of item.children) assign(child)
    if (item.children.length === 0) {
      item.column = 0
      return
    }
    const lo = 1 + Math.max(...item.children.map((c) => c.column))
    const hi = Math.max(lo, latest.get(item)!)
    const cat = CATEGORY_OF[nodes.get(item.nodeId!)!.type]
    let best = lo
    let bestScore = -Infinity
    for (let col = lo; col <= hi; col++) {
      const cats = used.get(col)
      const score = !cats || cats.size === 0 ? 0 : cats.size === 1 && cats.has(cat) ? 2 : -1
      if (score > bestScore) {
        best = col
        bestScore = score
      }
    }
    item.column = best
    if (!used.has(best)) used.set(best, new Set())
    used.get(best)!.add(cat)
  }
  assign(root)
}

function referenceLabel(target: ModelNode, nodes: Map<string, ModelNode>): string {
  // Une référence pointe vers la sortie d'une CTE : on affiche le nom de la CTE.
  for (const n of nodes.values()) {
    if (n.type === 'CTE_REF' && n.inputs[0] === target.id) return String(n.parameters.cte ?? n.label)
  }
  return target.label
}

/** Vérifie que la matrice est exactement pavée : aucune cellule ne chevauche une autre, aucun trou. */
export function validate(cells: MatrixCell[], rows: number, columns: number): void {
  const grid: (string | null)[] = new Array(rows * columns).fill(null)
  for (const c of cells) {
    if (c.rowSpan < 1 || c.columnSpan < 1) throw new LayoutError(`Dimensions invalides pour ${c.id}`)
    if (c.rowStart < 0 || c.columnStart < 0 || c.rowStart + c.rowSpan > rows || c.columnStart + c.columnSpan > columns) {
      throw new LayoutError(`Cellule hors de la matrice : ${c.id}`)
    }
    for (let r = c.rowStart; r < c.rowStart + c.rowSpan; r++) {
      for (let k = c.columnStart; k < c.columnStart + c.columnSpan; k++) {
        const i = r * columns + k
        if (grid[i] !== null) throw new LayoutError(`Chevauchement entre ${grid[i]} et ${c.id} (ligne ${r}, colonne ${k})`)
        grid[i] = c.id
      }
    }
  }
  const hole = grid.indexOf(null)
  if (hole >= 0) {
    throw new LayoutError(`Case non couverte (ligne ${Math.floor(hole / columns)}, colonne ${hole % columns})`)
  }
}

function computeHeaders(cells: MatrixCell[], columns: number): ColumnHeader[] {
  const perColumn: Category[][] = Array.from({ length: columns }, () => [])
  for (const c of cells) {
    if (c.category === 'transit') continue
    const cat: Category = c.category === 'reference' ? 'source' : c.category
    if (!perColumn[c.columnStart].includes(cat)) perColumn[c.columnStart].push(cat)
  }
  const single = perColumn.map((cats) => (cats.length === 1 ? cats[0] : null))
  const totals = new Map<Category, number>()
  for (const s of single) if (s) totals.set(s, (totals.get(s) ?? 0) + 1)
  const seen = new Map<Category, number>()
  return single.map((cat, index) => {
    if (index === 0) return { index, title: COLUMN_TITLE.source }
    if (!cat) return { index, title: `Étape ${index}` }
    const n = (seen.get(cat) ?? 0) + 1
    seen.set(cat, n)
    const numbered = NUMBERED.has(cat) && (totals.get(cat) ?? 0) > 1
    return { index, title: numbered ? `${COLUMN_TITLE[cat]} ${n}` : COLUMN_TITLE[cat] }
  })
}

function computeFrames(model: RelationalModel, cells: MatrixCell[], nodes: Map<string, ModelNode>): ScopeFrame[] {
  const frames: ScopeFrame[] = []
  for (const scope of model.scopes) {
    if (scope.kind === 'ROOT') continue
    const inScope = cells.filter((c) => c.nodeId && nodes.get(c.nodeId)!.scope === scope.id)
    if (inScope.length === 0) continue
    const r0 = Math.min(...inScope.map((c) => c.rowStart))
    const r1 = Math.max(...inScope.map((c) => c.rowStart + c.rowSpan))
    const c0 = Math.min(...inScope.map((c) => c.columnStart))
    const c1 = Math.max(...inScope.map((c) => c.columnStart + c.columnSpan))
    let label: string
    if (scope.kind === 'CTE') label = `CTE ${scope.name ?? ''}`.trim()
    else if (scope.name) label = `sous-requête ${scope.name}`
    else {
      const exitCell = inScope.find((c) => c.outputIds.some((o) => !inScope.some((x) => x.id === o)))
      const role = exitCell?.role
      label = role === 'SCALAR' ? 'sous-requête scalaire'
        : role === 'ANTI' ? 'sous-requête (NOT EXISTS / NOT IN)'
          : role === 'SEMI' ? 'sous-requête (EXISTS / IN)' : 'sous-requête'
    }
    frames.push({ scopeId: scope.id, kind: scope.kind, label, rowStart: r0, rowSpan: r1 - r0, columnStart: c0, columnSpan: c1 - c0 })
  }
  return frames
}
