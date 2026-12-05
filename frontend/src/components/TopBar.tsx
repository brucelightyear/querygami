import { useEffect, useRef, useState } from 'react'
import { LOCALE_NAME, LOCALES, type Locale } from '../i18n/messages'
import { useT } from '../i18n/useT'
import { useStore } from '../state/store'

export type ExportKind = 'svg' | 'png' | 'model' | 'layout' | 'sql' | 'print'

const EXPORTS: ExportKind[] = ['svg', 'png', 'model', 'layout', 'sql', 'print']

export function TopBar({ onExport, onFormat, canExport }: { onExport: (k: ExportKind) => void; onFormat: () => void; canExport: boolean }) {
  const t = useT()
  const dialect = useStore((s) => s.dialect)
  const dialects = useStore((s) => s.dialects)
  const examples = useStore((s) => s.examples)
  const exampleId = useStore((s) => s.exampleId)
  const theme = useStore((s) => s.theme)
  const locale = useStore((s) => s.locale)
  const editorVisible = useStore((s) => s.editorVisible)
  const inspectorVisible = useStore((s) => s.inspectorVisible)
  const { setDialect, loadExample, requestAnalyze, setTheme, setLocale, toggleEditor, toggleInspector } = useStore.getState()
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  return (
    <header className="no-print flex items-center gap-2 px-3 h-12 border-b border-[var(--border)] bg-[var(--panel)] flex-none">
      <div className="flex items-baseline gap-2 mr-2 min-w-0">
        <span className="font-bold tracking-tight text-[15px]">Querygami</span>
        <span className="text-[var(--muted)] text-xs hidden xl:inline whitespace-nowrap">SQL Transformation Matrix</span>
      </div>
      <button className="btn" onClick={toggleEditor} aria-pressed={editorVisible} title={t.topBar.editorTitle} data-testid="toggle-editor">
        {t.topBar.editor}
      </button>
      <label className="sr-only" htmlFor="dialect">{t.topBar.dialect}</label>
      <select id="dialect" className="sel" value={dialect} onChange={(e) => setDialect(e.target.value)} data-testid="dialect-select" title={t.topBar.dialect}>
        {dialects.map((d) => (
          <option key={d.id} value={d.id}>{d.label}</option>
        ))}
        {dialects.length === 0 && <option value={dialect}>{dialect}</option>}
      </select>
      <label className="sr-only" htmlFor="example">{t.topBar.examplesLabel}</label>
      <select
        id="example"
        className="sel"
        value={exampleId ?? ''}
        onChange={(e) => e.target.value && loadExample(e.target.value)}
        data-testid="example-select"
        title={t.topBar.examplesTitle}
      >
        <option value="">{t.topBar.examplesPlaceholder}</option>
        {examples.map((e) => (
          <option key={e.id} value={e.id} title={e.description}>{e.id}. {e.title}</option>
        ))}
      </select>
      <button className="btn btn-primary" onClick={requestAnalyze} title={t.topBar.visualizeTitle} data-testid="visualize">
        {t.topBar.visualize}
      </button>
      <button className="btn" onClick={onFormat} title={t.topBar.formatTitle} data-testid="format">
        {t.topBar.format}
      </button>
      <div className="flex-1" />
      <div className="relative" ref={menuRef}>
        <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} disabled={!canExport} data-testid="export-menu">
          {t.topBar.export} ▾
        </button>
        {open && (
          <div role="menu" className="absolute right-0 mt-1 w-60 rounded-md border border-[var(--border)] bg-[var(--panel)] shadow-sm z-50 py-1">
            {EXPORTS.map((k) => (
              <button
                key={k}
                role="menuitem"
                className="block w-full text-left px-3 py-1.5 hover:bg-[var(--panel-2)]"
                onClick={() => {
                  setOpen(false)
                  onExport(k)
                }}
                data-testid={`export-${k}`}
              >
                {t.topBar.exports[k]}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="btn" onClick={toggleInspector} aria-pressed={inspectorVisible} title={t.topBar.inspectionTitle} data-testid="toggle-inspector">
        {t.topBar.inspection}
      </button>
      <label className="sr-only" htmlFor="locale">{t.topBar.language}</label>
      <select
        id="locale"
        className="sel"
        value={locale}
        onChange={(e) => setLocale(e.target.value as Locale)}
        data-testid="locale-select"
        title={t.topBar.language}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>{LOCALE_NAME[l]}</option>
        ))}
      </select>
      <button
        className="btn"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        title={t.topBar.themeTitle}
        data-testid="theme-toggle"
        aria-label={theme === 'dark' ? t.topBar.toLight : t.topBar.toDark}
      >
        {theme === 'dark' ? t.topBar.light : t.topBar.dark}
      </button>
    </header>
  )
}
