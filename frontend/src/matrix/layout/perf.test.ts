import { describe, expect, it } from 'vitest'
import type { RelationalModel } from '../../types/model'
import { computeLayout } from './layout'

/** Modèle synthétique : n jointures successives, puis filtre, agrégation, tri. */
function chain(n: number): RelationalModel {
  const nodes: any[] = []
  const edges: any[] = []
  const add = (id: string, type: string, inputs: string[], roles: string[]) => {
    nodes.push({ id, type, label: type, scope: 'root', inputs, parameters: {}, expressions: [], attributesUsed: [], outputAttributes: [] })
    inputs.forEach((s, i) => edges.push({ source: s, target: id, kind: 'DATA', role: roles[i] }))
  }
  add('source_0', 'TABLE_SCAN', [], [])
  let cur = 'source_0'
  for (let i = 1; i < n; i++) {
    add(`source_${i}`, 'TABLE_SCAN', [], [])
    add(`join_${i}`, 'JOIN', [cur, `source_${i}`], ['LEFT', 'RIGHT'])
    cur = `join_${i}`
  }
  for (const t of ['FILTER', 'AGGREGATE', 'PROJECT', 'SORT', 'RESULT']) {
    add(t.toLowerCase(), t, [cur], ['INPUT'])
    cur = t.toLowerCase()
  }
  return { version: '1.0', dialect: 'postgres', nodes, edges, scopes: [{ id: 'root', kind: 'ROOT' }], outputs: [cur] } as RelationalModel
}

describe('performance du moteur de disposition', () => {
  it('300 sources : disposition valide en moins d\'une seconde', () => {
    const model = chain(300)
    const t = performance.now()
    const layout = computeLayout(model)
    const ms = performance.now() - t
    expect(layout.rows).toBe(300)
    expect(layout.columns).toBe(300 + 5)
    expect(ms).toBeLessThan(1000)
  })
})
