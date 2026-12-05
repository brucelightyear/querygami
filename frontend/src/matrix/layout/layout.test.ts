import { describe, expect, it } from 'vitest'
import type { RelationalModel } from '../../types/model'
import fixtures from './__fixtures__/models.json'
import { cellContent, splitConjuncts, wrap } from './content'
import { computeLayout, nodeCellId, validate } from './layout'
import { LayoutError, type MatrixCell, type MatrixLayout } from './types'

const models = fixtures as unknown as Record<string, RelationalModel | null>
const all = Object.entries(models).filter(([, m]) => m !== null) as [string, RelationalModel][]

const cellOf = (layout: MatrixLayout, nodeId: string) => layout.cells.find((c) => c.nodeId === nodeId)!
const rowsOf = (c: MatrixCell) => [c.rowStart, c.rowStart + c.rowSpan]

/** Ensemble des lignes occupées par les feuilles atteignables depuis un nœud. */
function leafRows(layout: MatrixLayout, model: RelationalModel, nodeId: string): Set<number> {
  const cell = cellOf(layout, nodeId)
  const node = model.nodes.find((n) => n.id === nodeId)!
  const out = new Set<number>()
  if (cell.inputIds.length === 0 || node.inputs.length === 0) {
    for (let r = cell.rowStart; r < cell.rowStart + cell.rowSpan; r++) out.add(r)
    return out
  }
  for (const input of cell.inputIds) {
    const inCell = layout.cells.find((c) => c.id === input)!
    for (let r = inCell.rowStart; r < inCell.rowStart + inCell.rowSpan; r++) out.add(r)
  }
  return out
}

describe('moteur de disposition — invariants sur tout le corpus', () => {
  it.each(all)('%s : pavage exact, sans chevauchement', (_, model) => {
    const layout = computeLayout(model)
    expect(() => validate(layout.cells, layout.rows, layout.columns)).not.toThrow()
    const area = layout.cells.reduce((s, c) => s + c.rowSpan * c.columnSpan, 0)
    expect(area).toBe(layout.rows * layout.columns)
  })

  it.each(all)('%s : une cellule fusionnée couvre exactement ses entrées', (_, model) => {
    const layout = computeLayout(model)
    for (const cell of layout.cells) {
      if (!cell.nodeId || cell.inputIds.length === 0) continue
      const expected = leafRows(layout, model, cell.nodeId)
      const actual = new Set<number>()
      for (let r = cell.rowStart; r < cell.rowStart + cell.rowSpan; r++) actual.add(r)
      expect(actual).toEqual(expected)
    }
  })

  it.each(all)('%s : chaque opérateur est à droite de ses entrées', (_, model) => {
    const layout = computeLayout(model)
    const byId = new Map(layout.cells.map((c) => [c.id, c]))
    for (const cell of layout.cells) {
      for (const input of cell.inputIds) {
        const i = byId.get(input)!
        if (cell.category === 'reference') continue
        expect(i.columnStart + i.columnSpan).toBeLessThanOrEqual(cell.columnStart)
      }
    }
  })

  it.each(all)('%s : chaque nœud est représenté une seule fois', (_, model) => {
    const layout = computeLayout(model)
    const ids = layout.cells.filter((c) => c.nodeId).map((c) => c.nodeId)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(ids)).toEqual(new Set(model.nodes.map((n) => n.id)))
  })

  it.each(all)('%s : disposition stable', (_, model) => {
    const a = JSON.stringify(computeLayout(model))
    const b = JSON.stringify(computeLayout(JSON.parse(JSON.stringify(model))))
    expect(a).toBe(b)
  })

  it.each(all)('%s : les sources sont en première colonne', (_, model) => {
    const layout = computeLayout(model)
    for (const c of layout.cells) {
      if (c.type === 'TABLE_SCAN' || c.type === 'REFERENCE') expect(c.columnStart).toBe(0)
    }
  })
})

describe('scénario de référence (4 tables)', () => {
  const model = models.ex04!
  const layout = computeLayout(model)

  it('dispose les sources verticalement dans l\'ordre du SQL', () => {
    const sources = layout.cells.filter((c) => c.type === 'TABLE_SCAN').sort((a, b) => a.rowStart - b.rowStart)
    expect(sources.map((s) => s.label)).toEqual(['clients', 'commandes', 'lignes', 'produits'])
  })

  it('fusionne les jointures successives sur 2, 3 puis 4 lignes', () => {
    const joins = model.nodes.filter((n) => n.type === 'JOIN').map((n) => cellOf(layout, n.id))
    expect(joins.map(rowsOf)).toEqual([[0, 2], [0, 3], [0, 4]])
    expect(joins.map((j) => j.columnStart)).toEqual([1, 2, 3])
  })

  it('produit les colonnes attendues', () => {
    expect(layout.headers.map((h) => h.title)).toEqual([
      'Sources', 'Join 1', 'Join 2', 'Join 3', 'Filter', 'Aggregation', 'Projection', 'Sort', 'Result',
    ])
    expect(layout.rows).toBe(4)
  })

  it('produit les en-têtes en français', () => {
    expect(computeLayout(model, 'fr').headers.map((h) => h.title)).toEqual([
      'Sources', 'Jointure 1', 'Jointure 2', 'Jointure 3', 'Filtrage', 'Agrégation', 'Projection', 'Tri', 'Résultat',
    ])
  })

  it('insère des transits pour les relations en attente', () => {
    const transits = layout.cells.filter((c) => c.type === 'TRANSIT')
    // lignes : colonne 1 ; produits : colonnes 1-2
    expect(transits.map((t) => [t.rowStart, t.columnStart, t.columnSpan]).sort()).toEqual([[2, 1, 1], [3, 1, 2]])
    expect(transits.every((t) => t.nodeId === null)).toBe(true)
  })
})

describe('alignement des colonnes', () => {
  it('CTE de longueurs différentes : opérations de même nature alignées', () => {
    expect(computeLayout(models.ex07!).headers.map((h) => h.title)).toEqual([
      'Sources', 'Filter', 'Aggregation', 'Projection 1', 'Scope', 'Join 1', 'Join 2', 'Projection 2', 'Sort', 'Result',
    ])
  })

  it('UNION ALL : branches alignées', () => {
    expect(computeLayout(models.ex08!).headers.map((h) => h.title)).toEqual([
      'Sources', 'Filter', 'Projection', 'Set operation', 'Sort', 'Result',
    ])
  })
})

describe('cas où la géométrie pourrait tromper', () => {
  it('jointures externes : le côté préservé reste à gauche (haut)', () => {
    const model = models.outer_joins!
    const layout = computeLayout(model)
    const join = model.nodes.find((n) => n.label === 'LEFT JOIN')!
    const cell = cellOf(layout, join.id)
    const [left, right] = cell.inputIds.map((id) => layout.cells.find((c) => c.id === id)!)
    expect(left.rowStart).toBeLessThan(right.rowStart)
    expect(left.role).toBe('LEFT')
    expect(right.role).toBe('RIGHT')
  })

  it('autojointure : deux lignes distinctes pour la même table', () => {
    const layout = computeLayout(models.ex11!)
    const scans = layout.cells.filter((c) => c.type === 'TABLE_SCAN')
    expect(scans.map((s) => s.label)).toEqual(['employes', 'employes'])
    expect(scans[0].rowStart).not.toBe(scans[1].rowStart)
  })

  it('CTE réutilisée : sous-plan dessiné une fois, référence et connecteur pour les autres usages', () => {
    const model = models.ex13!
    const layout = computeLayout(model)
    expect(layout.cells.filter((c) => c.type === 'TABLE_SCAN')).toHaveLength(1)
    const refs = layout.cells.filter((c) => c.type === 'REFERENCE')
    expect(refs).toHaveLength(1)
    expect(refs[0].label).toBe('commandes_payees')
    expect(layout.connectors).toHaveLength(1)
    const project = model.nodes.find((n) => n.type === 'PROJECT' && n.scope !== 'root')!
    expect(layout.connectors[0].fromCellId).toBe(nodeCellId(project.id))
    // La cellule fusionnée de la jointure n'englobe que les deux usages de la CTE.
    const join = cellOf(layout, model.nodes.find((n) => n.type === 'JOIN')!.id)
    expect(rowsOf(join)).toEqual([0, layout.rows])
  })

  it('CTE utilisée trois fois : deux références', () => {
    const layout = computeLayout(models.cte_three_refs!)
    expect(layout.cells.filter((c) => c.type === 'REFERENCE')).toHaveLength(2)
    expect(layout.connectors).toHaveLength(2)
  })

  it('sous-requêtes de prédicat : convergence avec rôles explicites et cadres de portée', () => {
    const model = models.predicates!
    const layout = computeLayout(model)
    const filter = model.nodes.find((n) => n.type === 'FILTER' && n.scope === 'root')!
    const cell = cellOf(layout, filter.id)
    expect(cell.rowSpan).toBe(layout.rows)
    const roles = cell.inputIds.map((id) => layout.cells.find((c) => c.id === id)!.role)
    expect(roles).toEqual(['INPUT', 'SEMI', 'ANTI'])
    expect(layout.frames.map((f) => f.label)).toEqual(['subquery (EXISTS / IN)', 'subquery (NOT EXISTS / NOT IN)'])
    expect(computeLayout(model, 'fr').frames.map((f) => f.label)).toEqual([
      'sous-requête (EXISTS / IN)', 'sous-requête (NOT EXISTS / NOT IN)',
    ])
  })

  it('sous-requêtes imbriquées : cadres emboîtés', () => {
    const layout = computeLayout(models.nested!)
    const [outer, inner] = layout.frames.sort((a, b) => b.columnSpan - a.columnSpan)
    expect(inner.rowStart).toBeGreaterThanOrEqual(outer.rowStart)
    expect(inner.columnStart + inner.columnSpan).toBeLessThanOrEqual(outer.columnStart + outer.columnSpan)
  })

  it('opérations ensemblistes : chaque convergence couvre ses deux branches', () => {
    const model = models.set_ops!
    const layout = computeLayout(model)
    const ops = model.nodes.filter((n) => n.type === 'SET_OP').map((n) => cellOf(layout, n.id))
    expect(ops).toHaveLength(2)
    const outer = ops.reduce((a, b) => (a.rowSpan > b.rowSpan ? a : b))
    expect(outer.rowSpan).toBe(layout.rows)
  })

  it('CTE indépendantes : cadres disjoints', () => {
    const layout = computeLayout(models.ex07!)
    const [a, b] = layout.frames
    expect(a.rowStart + a.rowSpan <= b.rowStart || b.rowStart + b.rowSpan <= a.rowStart).toBe(true)
  })
})

describe('validation', () => {
  const cell = (id: string, r: number, rs: number, c: number, cs: number): MatrixCell => ({
    id, nodeId: id, rowStart: r, rowSpan: rs, columnStart: c, columnSpan: cs, type: 'X', label: id,
    inputIds: [], outputIds: [], category: 'filter', scope: null, role: null,
  })

  it('détecte un chevauchement', () => {
    expect(() => validate([cell('a', 0, 2, 0, 1), cell('b', 1, 1, 0, 1)], 2, 1)).toThrow(LayoutError)
  })

  it('détecte une case non couverte', () => {
    expect(() => validate([cell('a', 0, 1, 0, 1)], 2, 1)).toThrow(/Uncovered slot/)
  })

  it('refuse un cycle', () => {
    const model = {
      version: '1.0', dialect: 'postgres', scopes: [], outputs: ['a'],
      nodes: [
        { id: 'a', type: 'FILTER', label: 'a', scope: 'root', inputs: ['b'] },
        { id: 'b', type: 'FILTER', label: 'b', scope: 'root', inputs: ['a'] },
      ],
      edges: [],
    } as unknown as RelationalModel
    expect(() => computeLayout(model)).toThrow(/Cycle/)
  })
})

describe('contenu des cellules', () => {
  const model = models.ex04!
  const layout = computeLayout(model)
  const join = model.nodes.find((n) => n.type === 'JOIN')!

  it('identifie explicitement l\'opérateur et sa condition', () => {
    const c = cellContent(cellOf(layout, join.id), join, model, 'compact')
    expect(c.title).toBe('INNER JOIN')
    expect(c.glyph).toBe('⋈')
    expect(c.lines[0].text).toBe('o.client_id = c.id')
  })

  it('le mode métier utilise la description déterministe', () => {
    const c = cellContent(cellOf(layout, join.id), join, model, 'business')
    expect(c.lines.map((l) => l.text).join(' ')).toContain('Match clients (c) with commandes (o)')
  })

  it('le résultat liste ses attributs sélectionnables', () => {
    const res = model.nodes.find((n) => n.type === 'RESULT')!
    const c = cellContent(cellOf(layout, res.id), res, model, 'compact')
    expect(c.lines.filter((l) => l.kind === 'attr').map((l) => l.attribute)).toEqual(['nom', 'categorie', 'total'])
  })

  it('jointure externe : côté préservé indiqué en texte', () => {
    const m = models.outer_joins!
    const l = computeLayout(m)
    const left = m.nodes.find((n) => n.label === 'LEFT JOIN')!
    const c = cellContent(cellOf(l, left.id), left, m, 'compact')
    expect(c.lines.some((x) => x.text === '◧ preserves a')).toBe(true)
    const fr = cellContent(cellOf(l, left.id), left, m, 'compact', 'fr')
    expect(fr.lines.some((x) => x.text === '◧ préserve a')).toBe(true)
  })

  it('wrap et splitConjuncts', () => {
    expect(wrap('aa bb cc dd', 5)).toEqual(['aa bb', 'cc dd'])
    expect(splitConjuncts("a = 1 AND (b = 2 AND c = 3) AND d = ' AND '")).toEqual(['a = 1', '(b = 2 AND c = 3)', "d = ' AND '"])
  })
})
