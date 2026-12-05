import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'

export type ExportKind = 'svg' | 'png' | 'model' | 'layout' | 'sql' | 'print'

const EXPORTS: [ExportKind, string][] = [
  ['svg', 'Diagramme SVG'],
  ['png', 'Image PNG'],
  ['model', 'JSON du modèle intermédiaire'],
  ['layout', 'JSON de la disposition'],
  ['sql', 'SQL formaté'],
  ['print', 'Imprimer…'],
]

export function TopBar({ onExport, onFormat, canExport }: { onExport: (k: ExportKind) => void; onFormat: () => void; canExport: boolean }) {
  const dialect = useStore((s) => s.dialect)
  const dialects = useStore((s) => s.dialects)
  const examples = useStore((s) => s.examples)
  const exampleId = useStore((s) => s.exampleId)
  const theme = useStore((s) => s.theme)
  const editorVisible = useStore((s) => s.editorVisible)
  const inspectorVisible = useStore((s) => s.inspectorVisible)
  const { setDialect, loadExample, requestAnalyze, setTheme, toggleEditor, toggleInspector } = useStore.getState()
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
        <span className="font-bold tracking-tight text-[15px]">STM</span>
        <span className="text-[var(--muted)] text-xs hidden lg:inline whitespace-nowrap">SQL Transformation Matrix</span>
      </div>
      <button className="btn" onClick={toggleEditor} aria-pressed={editorVisible} title="Afficher ou masquer l'éditeur SQL" data-testid="toggle-editor">
        Éditeur
      </button>
      <label className="sr-only" htmlFor="dialect">Dialecte SQL</label>
      <select id="dialect" className="sel" value={dialect} onChange={(e) => setDialect(e.target.value)} data-testid="dialect-select" title="Dialecte SQL">
        {dialects.map((d) => (
          <option key={d.id} value={d.id}>{d.label}</option>
        ))}
        {dialects.length === 0 && <option value={dialect}>{dialect}</option>}
      </select>
      <label className="sr-only" htmlFor="example">Requête de démonstration</label>
      <select
        id="example"
        className="sel"
        value={exampleId ?? ''}
        onChange={(e) => e.target.value && loadExample(e.target.value)}
        data-testid="example-select"
        title="Requêtes de démonstration"
      >
        <option value="">Exemples…</option>
        {examples.map((e) => (
          <option key={e.id} value={e.id}>{e.id}. {e.title}</option>
        ))}
      </select>
      <button className="btn btn-primary" onClick={requestAnalyze} title="Visualiser (Ctrl+Entrée)" data-testid="visualize">
        Visualiser
      </button>
      <button className="btn" onClick={onFormat} title="Formater le SQL (Maj+Alt+F)" data-testid="format">
        Formater
      </button>
      <div className="flex-1" />
      <div className="relative" ref={menuRef}>
        <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} disabled={!canExport} data-testid="export-menu">
          Exporter ▾
        </button>
        {open && (
          <div role="menu" className="absolute right-0 mt-1 w-60 rounded-md border border-[var(--border)] bg-[var(--panel)] shadow-sm z-50 py-1">
            {EXPORTS.map(([k, label]) => (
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
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="btn" onClick={toggleInspector} aria-pressed={inspectorVisible} title="Afficher ou masquer l'inspection">
        Inspection
      </button>
      <button
        className="btn"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        title="Thème clair ou sombre"
        data-testid="theme-toggle"
        aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
      >
        {theme === 'dark' ? '☀ Clair' : '☾ Sombre'}
      </button>
    </header>
  )
}
