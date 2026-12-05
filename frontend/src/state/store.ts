import { create } from 'zustand'
import { detectLocale, type Locale } from '../i18n/messages'
import type { DisplayMode } from '../matrix/layout/content'
import type { AnalyzeResponse, DialectInfo, Example } from '../types/model'

/** Tableau vide partagé : un sélecteur ne doit jamais créer un nouveau tableau à chaque lecture. */
export const NONE: never[] = []

export type Theme = 'light' | 'dark'
export type Status = 'idle' | 'loading' | 'ready' | 'error'

export interface Selection {
  /** Cellule sélectionnée dans la matrice. */
  cellId: string | null
  /** Attribut du résultat dont on affiche la provenance. */
  attribute: string | null
}

interface State {
  sql: string
  dialect: string
  dialects: DialectInfo[]
  examples: Example[]
  exampleId: string | null
  analysis: AnalyzeResponse | null
  status: Status
  networkError: string | null
  /** Incrémenté pour forcer une analyse immédiate (bouton Visualiser). */
  analyzeNonce: number
  selection: Selection
  /** Cellules liées à la position du curseur dans l'éditeur. */
  editorHits: string[]
  mode: DisplayMode
  theme: Theme
  locale: Locale
  editorVisible: boolean
  inspectorVisible: boolean
  editorWidth: number
}

interface Actions {
  setSql: (sql: string) => void
  setDialect: (d: string) => void
  setCatalog: (dialects: DialectInfo[], examples: Example[]) => void
  loadExample: (id: string) => void
  setAnalysis: (a: AnalyzeResponse | null, status: Status, err?: string | null) => void
  requestAnalyze: () => void
  selectCell: (cellId: string | null) => void
  selectAttribute: (attribute: string | null) => void
  setEditorHits: (ids: string[]) => void
  setMode: (m: DisplayMode) => void
  setTheme: (t: Theme) => void
  setLocale: (l: Locale) => void
  setExamples: (examples: Example[]) => void
  toggleEditor: () => void
  toggleInspector: () => void
  setEditorWidth: (w: number) => void
}

const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* stockage indisponible : préférence non mémorisée */
    }
  },
}

const initialTheme = (): Theme => {
  const saved = storage.get('stm.theme')
  if (saved === 'light' || saved === 'dark') return saved
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const initialLocale = (): Locale => {
  const saved = storage.get('stm.locale')
  if (saved === 'en' || saved === 'fr') return saved
  return detectLocale(typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : undefined)
}

export const useStore = create<State & Actions>((set, get) => ({
  sql: '',
  dialect: 'postgres',
  dialects: [],
  examples: [],
  exampleId: null,
  analysis: null,
  status: 'idle',
  networkError: null,
  analyzeNonce: 0,
  selection: { cellId: null, attribute: null },
  editorHits: [],
  mode: (storage.get('stm.mode') as DisplayMode) ?? 'compact',
  theme: initialTheme(),
  locale: initialLocale(),
  editorVisible: true,
  inspectorVisible: true,
  editorWidth: Number(storage.get('stm.editorWidth')) || 420,

  // Toute modification rend l'analyse en cours obsolète : état « loading » jusqu'à la réponse.
  setSql: (sql) => set({ sql, status: sql.trim() ? 'loading' : 'idle' }),
  setDialect: (dialect) => set({ dialect, status: 'loading' }),
  setCatalog: (dialects, examples) => {
    set({ dialects, examples })
    if (!get().sql && examples.length) {
      const ref = examples.find((e) => e.id === '04') ?? examples[0]
      get().loadExample(ref.id)
    }
  },
  loadExample: (id) => {
    const ex = get().examples.find((e) => e.id === id)
    if (!ex) return
    set({ exampleId: id, sql: ex.sql, dialect: ex.dialect, status: 'loading', selection: { cellId: null, attribute: null } })
  },
  setAnalysis: (analysis, status, err = null) => {
    const prev = get().selection
    // On conserve la sélection si la cellule existe toujours.
    const keep = analysis?.model && prev.cellId ? prev : { cellId: null, attribute: prev.attribute }
    set({ analysis, status, networkError: err, selection: keep })
  },
  requestAnalyze: () => set((s) => ({ analyzeNonce: s.analyzeNonce + 1 })),
  selectCell: (cellId) => set((s) => ({ selection: { cellId, attribute: cellId ? null : s.selection.attribute } })),
  selectAttribute: (attribute) => set({ selection: { cellId: null, attribute } }),
  setEditorHits: (editorHits) => set({ editorHits }),
  setMode: (mode) => {
    storage.set('stm.mode', mode)
    set({ mode })
  },
  setTheme: (theme) => {
    storage.set('stm.theme', theme)
    set({ theme })
  },
  // Changer de langue relance l'analyse : messages et libellés viennent aussi du backend.
  setLocale: (locale) => {
    storage.set('stm.locale', locale)
    set((s) => ({ locale, status: s.sql.trim() ? 'loading' : s.status }))
  },
  setExamples: (examples) => set({ examples }),
  toggleEditor: () => set((s) => ({ editorVisible: !s.editorVisible })),
  toggleInspector: () => set((s) => ({ inspectorVisible: !s.inspectorVisible })),
  setEditorWidth: (editorWidth) => {
    storage.set('stm.editorWidth', String(Math.round(editorWidth)))
    set({ editorWidth })
  },
}))
