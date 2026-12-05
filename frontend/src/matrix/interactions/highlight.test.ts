import { describe, expect, it } from 'vitest'
import type { LineageEntry, RelationalModel } from '../../types/model'
import fixtures from '../layout/__fixtures__/models.json'
import { computeLayout, nodeCellId } from '../layout/layout'
import { computeHighlights } from './highlight'

const model = (fixtures as unknown as Record<string, RelationalModel>).ex04
const layout = computeLayout(model)
const none = { cellId: null, attribute: null }

describe('mise en évidence', () => {
  it('sélection : amont, aval et transits intermédiaires', () => {
    const hl = computeHighlights(layout, { cellId: nodeCellId('join_2'), attribute: null }, [], [])
    expect(hl.get(nodeCellId('join_2'))).toBe('selected')
    expect(hl.get(nodeCellId('join_1'))).toBe('upstream')
    expect(hl.get(nodeCellId('source_3'))).toBe('upstream')
    expect(hl.get(nodeCellId('filter_1'))).toBe('downstream')
    expect(hl.get(nodeCellId('result'))).toBe('downstream')
    // produits n'est pas une dépendance de join_2
    expect(hl.has(nodeCellId('source_4'))).toBe(false)
    // le transit de « lignes » relie deux cellules mises en évidence
    expect(hl.get(`t:${nodeCellId('source_3')}`)).toBe('passthrough')
  })

  it('provenance : valeur prioritaire sur sélection des lignes et contexte', () => {
    const entry: LineageEntry = {
      attribute: 'total', index: 2,
      value: { columns: [], nodes: ['source_3', 'aggregate_1'] },
      filter: { columns: [], nodes: ['join_1', 'source_3'] },
      context: { columns: [], nodes: ['aggregate_1', 'sort_1'] },
      ambiguities: [],
    }
    const hl = computeHighlights(layout, { cellId: null, attribute: 'total' }, [entry], [])
    expect(hl.get(nodeCellId('source_3'))).toBe('value')
    expect(hl.get(nodeCellId('aggregate_1'))).toBe('value')
    expect(hl.get(nodeCellId('join_1'))).toBe('filter')
    expect(hl.get(nodeCellId('sort_1'))).toBe('context')
  })

  it('positions de l\'éditeur, en l\'absence de sélection', () => {
    const hl = computeHighlights(layout, none, [], [nodeCellId('filter_1')])
    expect([...hl.entries()]).toEqual([[nodeCellId('filter_1'), 'editor']])
  })

  it('aucune disposition : aucune mise en évidence', () => {
    expect(computeHighlights(null, none, [], []).size).toBe(0)
  })
})
