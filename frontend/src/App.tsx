import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Diagnostics } from './components/Diagnostics'
import { Inspector } from './components/Inspector'
import { Splitter } from './components/Splitter'
import { TopBar, type ExportKind } from './components/TopBar'
import { SqlEditor } from './editor/SqlEditor'
import { buildSvg, download, layoutJson, svgToPng } from './export/exporters'
import { useT } from './i18n/useT'
import { computeLayout } from './matrix/layout/layout'
import type { MatrixLayout } from './matrix/layout/types'
import { MatrixPanel } from './matrix/renderer/MatrixPanel'
import { api, createLatestAnalyzer } from './services/api'
import { useStore } from './state/store'

const DEBOUNCE_MS = 400

export default function App() {
  const sql = useStore((s) => s.sql)
  const dialect = useStore((s) => s.dialect)
  const nonce = useStore((s) => s.analyzeNonce)
  const analysis = useStore((s) => s.analysis)
  const theme = useStore((s) => s.theme)
  const mode = useStore((s) => s.mode)
  const editorVisible = useStore((s) => s.editorVisible)
  const inspectorVisible = useStore((s) => s.inspectorVisible)
  const editorWidth = useStore((s) => s.editorWidth)
  const setEditorWidth = useStore((s) => s.setEditorWidth)
  const status = useStore((s) => s.status)
  const locale = useStore((s) => s.locale)
  const t = useT()
  const analyzer = useRef(createLatestAnalyzer())
  const lastNonce = useRef(nonce)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  // Catalogue : dialectes et exemples (titres dans la langue de l'interface)
  useEffect(() => {
    let cancelled = false
    Promise.all([api.dialects(), api.examples(locale)])
      .then(([d, e]) => {
        if (cancelled) return
        const st = useStore.getState()
        if (st.dialects.length) st.setExamples(e)
        else st.setCatalog(d, e)
      })
      .catch((e: Error) => !cancelled && useStore.getState().setAnalysis(null, 'error', e.message))
    return () => {
      cancelled = true
    }
  }, [locale])

  // Analyse automatique après une courte inactivité ; immédiate sur demande.
  useEffect(() => {
    if (!sql.trim()) {
      useStore.getState().setAnalysis(null, 'idle')
      return
    }
    const immediate = nonce !== lastNonce.current
    lastNonce.current = nonce
    const handle = setTimeout(async () => {
      useStore.setState({ status: 'loading' })
      try {
        const res = await analyzer.current(sql, dialect, locale)
        if (res) useStore.getState().setAnalysis(res, res.model ? 'ready' : 'error')
      } catch (e) {
        useStore.getState().setAnalysis(null, 'error', (e as Error).message)
      }
    }, immediate ? 0 : DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [sql, dialect, nonce, locale])

  const model = analysis?.model ?? null
  const { layout, layoutError } = useMemo((): { layout: MatrixLayout | null; layoutError: string | null } => {
    if (!model) return { layout: null, layoutError: null }
    try {
      return { layout: computeLayout(model, locale), layoutError: null }
    } catch (e) {
      return { layout: null, layoutError: (e as Error).message }
    }
  }, [model, locale])

  const onFormat = useCallback(async () => {
    const { sql: current, dialect: d, locale: l } = useStore.getState()
    try {
      const res = await api.format(current, d, l)
      if (res.ok) useStore.getState().setSql(res.sql)
      else useStore.getState().setAnalysis({ ok: false, model: null, lineage: [], diagnostics: res.diagnostics }, 'error')
    } catch (e) {
      useStore.getState().setAnalysis(null, 'error', (e as Error).message)
    }
  }, [])

  const onExport = useCallback(
    async (kind: ExportKind) => {
      const id = useStore.getState().exampleId
      const base = `querygami-${id ? `${t.app.fileExample}-${id}` : t.app.fileQuery}`
      if (kind === 'print') {
        window.print()
        return
      }
      if (kind === 'sql') {
        const { sql: current, dialect: d } = useStore.getState()
        const res = await api.format(current, d, locale)
        download(`${base}.sql`, res.ok ? res.sql : current, 'text/plain;charset=utf-8')
        return
      }
      if (!model || !layout) return
      if (kind === 'model') {
        download(`${base}-${t.app.fileModel}.json`, JSON.stringify(model, null, 2), 'application/json')
        return
      }
      if (kind === 'layout') {
        download(`${base}-${t.app.fileLayout}.json`, layoutJson(layout, model, locale), 'application/json')
        return
      }
      const grid = document.querySelector<HTMLElement>('[data-testid="matrix-grid"]')
      if (!grid) return
      const title = `Querygami — ${model.dialect}`
      const svg = buildSvg(grid, layout, model, mode, title, locale)
      if (kind === 'svg') download(`${base}.svg`, svg, 'image/svg+xml')
      else download(`${base}.png`, await svgToPng(svg, locale))
    },
    [model, layout, mode, locale, t],
  )

  return (
    <div className="h-full flex flex-col" data-status={status}>
      <TopBar onExport={onExport} onFormat={onFormat} canExport={!!model} />
      <main className="flex flex-1 min-h-0">
        {editorVisible && (
          <>
            <section className="no-print flex flex-col min-w-0 bg-[var(--panel)]" style={{ width: editorWidth }} aria-label={t.app.editorRegion}>
              <div className="flex-1 min-h-0">
                <SqlEditor layout={layout} model={model} onFormat={onFormat} />
              </div>
              <div className="max-h-40 overflow-auto border-t border-[var(--border)] px-3 py-2 text-[12px]">
                <Diagnostics compact />
              </div>
            </section>
            <Splitter width={editorWidth} onChange={setEditorWidth} />
          </>
        )}
        <section className="flex-1 min-w-0" aria-label={t.app.matrixRegion}>
          <MatrixPanel layout={layout} layoutError={layoutError} model={model} />
        </section>
        {inspectorVisible && (
          <div className="no-print w-[320px] flex-none border-l border-[var(--border)]">
            <Inspector layout={layout} model={model} />
          </div>
        )}
      </main>
    </div>
  )
}
