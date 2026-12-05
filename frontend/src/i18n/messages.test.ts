import { describe, expect, it } from 'vitest'
import { detectLocale, MESSAGES, type Messages } from './messages'

/** Paths of every leaf (string or function) of a dictionary. */
function leaves(obj: unknown, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>()
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') for (const [p, x] of leaves(v, path)) out.set(p, x)
    else out.set(path, v)
  }
  return out
}

describe('dictionnaires', () => {
  const en = leaves(MESSAGES.en)
  const fr = leaves(MESSAGES.fr)

  it('les deux langues ont exactement les mêmes clés', () => {
    expect([...en.keys()].sort()).toEqual([...fr.keys()].sort())
  })

  it('aucun texte vide, sauf la catégorie transit', () => {
    for (const dict of [en, fr]) {
      for (const [path, v] of dict) {
        if (path === 'layout.columns.transit') continue
        if (typeof v === 'string') expect(v.trim(), path).not.toBe('')
      }
    }
  })

  it('les fonctions acceptent leurs paramètres', () => {
    const t: Messages = MESSAGES.en
    expect(t.inspector.countSources(1, 2, 0)).toBe('1 source, 2 joins, 0 filters')
    expect(MESSAGES.fr.inspector.countSources(1, 2, 0)).toBe('1 source, 2 jointures, 0 filtres')
    expect(t.layout.errors.overlap('a', 'b', 1, 2)).toBe('Overlap between a and b (row 1, column 2)')
  })
})

describe('langue initiale', () => {
  it('français pour un navigateur francophone, anglais sinon', () => {
    expect(detectLocale(['fr-CA', 'en'])).toBe('fr')
    expect(detectLocale(['FR'])).toBe('fr')
    expect(detectLocale(['en-US', 'fr'])).toBe('en')
    expect(detectLocale(['de-DE'])).toBe('en')
    expect(detectLocale([])).toBe('en')
    expect(detectLocale(undefined)).toBe('en')
  })
})
