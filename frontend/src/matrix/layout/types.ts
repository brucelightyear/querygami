import type { Category } from './categories'

/** Cellule positionnée de la matrice (indices à partir de 0 ; le rendu CSS Grid ajoute 1). */
export interface MatrixCell {
  id: string
  /** Nœud du modèle représenté ; null pour une cellule de transit ou de référence. */
  nodeId: string | null
  rowStart: number
  rowSpan: number
  columnStart: number
  columnSpan: number
  /** Type du nœud, ou TRANSIT / REFERENCE pour les cellules propres à la disposition. */
  type: string
  label: string
  details?: string[]
  /** Cellules opératoires (jamais de transit) dont dépend cette cellule. */
  inputIds: string[]
  outputIds: string[]
  category: Category
  scope: string | null
  /** Rôle de l'arête vers la cellule consommatrice (LEFT, RIGHT, SEMI, ANTI, SCALAR…). */
  role: string | null
  /** Pour une cellule de référence : nœud référencé. */
  refNodeId?: string
}

/** Dépendance impossible à représenter par la géométrie seule. */
export interface Connector {
  id: string
  fromCellId: string
  toCellId: string
  kind: 'REFERENCE'
}

/** Cadre d'une portée (CTE, sous-requête) : toujours un rectangle par construction. */
export interface ScopeFrame {
  scopeId: string
  kind: string
  label: string
  rowStart: number
  rowSpan: number
  columnStart: number
  columnSpan: number
}

export interface ColumnHeader {
  index: number
  title: string
}

export interface MatrixLayout {
  rows: number
  columns: number
  cells: MatrixCell[]
  connectors: Connector[]
  frames: ScopeFrame[]
  headers: ColumnHeader[]
  /** Index nœud → cellule. */
  cellByNode: Record<string, string>
  warnings: string[]
}

export class LayoutError extends Error {}
