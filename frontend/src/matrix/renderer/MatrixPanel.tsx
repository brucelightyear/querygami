import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../../i18n/useT'
import { NONE, useStore } from '../../state/store'
import type { RelationalModel } from '../../types/model'
import { computeHighlights } from '../interactions/highlight'
import { usePanZoom } from '../interactions/usePanZoom'
import type { MatrixLayout } from '../layout/types'
import { Legend } from './Legend'
import { MatrixGrid } from './MatrixGrid'

interface Props {
  layout: MatrixLayout | null
  layoutError: string | null
  model: RelationalModel | null
}

export function MatrixPanel({ layout, layoutError, model }: Props) {
  const t = useT()
  const locale = useStore((s) => s.locale)
  const mode = useStore((s) => s.mode)
  const setMode = useStore((s) => s.setMode)
  const selection = useStore((s) => s.selection)
  const editorHits = useStore((s) => s.editorHits)
  const lineage = useStore((s) => s.analysis?.lineage ?? NONE)
  const status = useStore((s) => s.status)
  const analysis = useStore((s) => s.analysis)
  const selectCell = useStore((s) => s.selectCell)
  const selectAttribute = useStore((s) => s.selectAttribute)
  const { viewportRef, contentRef, view, zoomIn, zoomOut, reset, fit, handlers } = usePanZoom()
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [fullscreen, setFullscreen] = useState(false)

  const highlights = useMemo(
    () => computeHighlights(layout, selection, lineage, editorHits),
    [layout, selection, lineage, editorHits],
  )

  // Ajustement automatique lorsque la structure de la matrice change.
  const signature = layout ? `${layout.rows}x${layout.columns}:${layout.cells.length}` : ''
  useEffect(() => {
    if (!signature) return
    const id = requestAnimationFrame(() => fit())
    return () => cancelAnimationFrame(id)
  }, [signature, mode, fit])

  useEffect(() => {
    const onFs = () => {
      setFullscreen(document.fullscreenElement === panelRef.current)
      requestAnimationFrame(() => fit())
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [fit])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void panelRef.current?.requestFullscreen?.()
  }, [])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') selectCell(null)
    if (e.key === '+' || e.key === '=') zoomIn()
    if (e.key === '-') zoomOut()
    if (e.key === '0') fit()
  }

  const blocking = !model && analysis && !analysis.ok
  return (
    <div ref={panelRef} className="flex flex-col h-full min-w-0 bg-[var(--bg)]" onKeyDown={onKeyDown}>
      <div className="no-print flex items-center gap-2 px-3 h-10 border-b border-[var(--border)] bg-[var(--panel)] flex-none">
        <div role="group" aria-label={t.panel.modes} className="flex gap-1">
          {(
            [
              ['compact', t.panel.compact],
              ['detailed', t.panel.detailed],
              ['business', t.panel.business],
            ] as const
          ).map(([m, label]) => (
            <button key={m} className="btn" aria-pressed={mode === m} onClick={() => setMode(m)} data-testid={`mode-${m}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {status === 'loading' && <span className="text-[var(--muted)] text-xs" data-testid="loading">{t.panel.analyzing}</span>}
        <button className="btn btn-icon" onClick={zoomOut} title={t.panel.zoomOutTitle} aria-label={t.panel.zoomOut}>−</button>
        <button className="btn mono" onClick={reset} title={t.panel.actualSize} data-testid="zoom-level" style={{ minWidth: 56, justifyContent: 'center' }}>
          {Math.round(view.zoom * 100)} %
        </button>
        <button className="btn btn-icon" onClick={zoomIn} title={t.panel.zoomInTitle} aria-label={t.panel.zoomIn}>+</button>
        <button className="btn" onClick={fit} title={t.panel.fitTitle}>{t.panel.fit}</button>
        <button className="btn" onClick={toggleFullscreen} title={t.panel.fullscreen} aria-pressed={fullscreen}>
          {fullscreen ? t.panel.exitFullscreen : t.panel.fullscreen}
        </button>
      </div>

      <div
        ref={viewportRef}
        className="print-area relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing outline-none"
        tabIndex={0}
        data-testid="matrix-viewport"
        {...handlers}
        onClick={() => selectCell(null)}
      >
        {layout && model ? (
          <div
            ref={contentRef}
            className="stm-viewport-inner absolute left-0 top-0"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, transformOrigin: '0 0' }}
          >
            <MatrixGrid
              layout={layout}
              model={model}
              mode={mode}
              locale={locale}
              highlights={highlights}
              activeAttribute={selection.attribute}
              onSelect={selectCell}
              onAttribute={selectAttribute}
            />
          </div>
        ) : (
          <EmptyState error={layoutError} blocking={!!blocking} />
        )}
        {analysis && model && !analysis.ok && (
          <div className="absolute right-3 bottom-3 text-xs px-2 py-1 rounded border border-[var(--c-unsupported)] text-[var(--c-unsupported)] bg-[var(--panel)]">
            {t.panel.partial}
          </div>
        )}
      </div>
      <Legend />
    </div>
  )
}

function EmptyState({ error, blocking }: { error: string | null; blocking: boolean }) {
  const status = useStore((s) => s.status)
  const networkError = useStore((s) => s.networkError)
  const t = useT()
  let text = t.panel.emptyPrompt
  if (status === 'loading') text = t.panel.emptyLoading
  if (blocking) text = t.panel.emptyBlocking
  if (networkError) text = t.panel.emptyNetwork(networkError)
  if (error) text = t.panel.emptyLayout(error)
  return (
    <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-[var(--muted)]" data-testid="matrix-empty">
      <p className={error || blocking || networkError ? 'text-[var(--c-unsupported)]' : ''}>{text}</p>
    </div>
  )
}
