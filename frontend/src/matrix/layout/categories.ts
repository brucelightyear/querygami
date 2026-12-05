import type { NodeType } from '../../types/model'

/** Catégorie visuelle d'une cellule : détermine la couleur, le pictogramme et l'en-tête de colonne. */
export type Category =
  | 'source'
  | 'reference'
  | 'scope'
  | 'join'
  | 'filter'
  | 'aggregate'
  | 'window'
  | 'projection'
  | 'distinct'
  | 'sort'
  | 'limit'
  | 'setop'
  | 'result'
  | 'unsupported'
  | 'transit'

export const CATEGORY_OF: Record<NodeType, Category> = {
  TABLE_SCAN: 'source',
  VALUES: 'source',
  CTE_REF: 'scope',
  SUBQUERY: 'scope',
  JOIN: 'join',
  FILTER: 'filter',
  AGGREGATE: 'aggregate',
  WINDOW: 'window',
  PROJECT: 'projection',
  DISTINCT: 'distinct',
  SORT: 'sort',
  LIMIT: 'limit',
  SET_OP: 'setop',
  RESULT: 'result',
  UNSUPPORTED: 'unsupported',
}

/** Pictogramme textuel : la couleur n'est jamais le seul moyen d'identifier un opérateur. */
export const GLYPH: Record<Category, string> = {
  source: '▤',
  reference: '↗',
  scope: '⌗',
  join: '⋈',
  filter: 'σ',
  aggregate: 'Σ',
  window: 'ω',
  projection: 'π',
  distinct: 'δ',
  sort: '↓',
  limit: '#',
  setop: '∪',
  result: '▶',
  unsupported: '⚠',
  transit: '',
}

export const COLUMN_TITLE: Record<Category, string> = {
  source: 'Sources',
  reference: 'Sources',
  scope: 'Portée',
  join: 'Jointure',
  filter: 'Filtrage',
  aggregate: 'Agrégation',
  window: 'Fenêtrage',
  projection: 'Projection',
  distinct: 'Dédoublonnage',
  sort: 'Tri',
  limit: 'Limitation',
  setop: 'Ensembliste',
  result: 'Résultat',
  unsupported: 'Non pris en charge',
  transit: '',
}

/** Catégories numérotées dans les en-têtes lorsqu'elles apparaissent dans plusieurs colonnes. */
export const NUMBERED: ReadonlySet<Category> = new Set(['join', 'filter', 'setop', 'projection', 'aggregate'])
