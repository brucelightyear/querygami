import { useT } from '../i18n/useT'
import { NONE, useStore } from '../state/store'

const ICON: Record<string, string> = { error: '⛔', warning: '⚠', info: 'ℹ' }
const COLOR: Record<string, string> = {
  error: 'var(--c-unsupported)',
  warning: 'var(--c-conditional)',
  info: 'var(--muted)',
}

/** Liste des diagnostics ; un clic positionne l'éditeur sur le fragment concerné. */
export function Diagnostics({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const diagnostics = useStore((s) => s.analysis?.diagnostics ?? NONE)
  const networkError = useStore((s) => s.networkError)
  const selectCell = useStore((s) => s.selectCell)

  if (networkError) {
    return <div className="text-[var(--c-unsupported)]" data-testid="diagnostics">{t.diagnostics.unreachable}</div>
  }
  if (diagnostics.length === 0) {
    return <div className="text-[var(--muted)]" data-testid="diagnostics">{compact ? t.diagnostics.none : t.diagnostics.noneFull}</div>
  }
  const reveal = (start?: number) => {
    const ed = (window as unknown as { __stmEditor?: any }).__stmEditor
    if (!ed || start === undefined) return
    const pos = ed.getModel().getPositionAt(start)
    ed.setPosition(pos)
    ed.revealLineInCenter(pos.lineNumber)
    ed.focus()
  }
  return (
    <ul className="space-y-1" data-testid="diagnostics">
      {diagnostics.map((d, i) => (
        <li key={i} className="flex gap-1.5 items-start" data-severity={d.severity}>
          <span style={{ color: COLOR[d.severity] }} aria-label={t.diagnostics.severity[d.severity] ?? d.severity}>{ICON[d.severity]}</span>
          <button
            className="text-left hover:underline disabled:no-underline disabled:cursor-default"
            disabled={!d.span && !d.nodeId}
            onClick={() => {
              if (d.nodeId) selectCell(`c:${d.nodeId}`)
              reveal(d.span?.start)
            }}
          >
            {d.message}
            <span className="text-[var(--muted)] mono text-[10px] ml-1">{d.code}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
