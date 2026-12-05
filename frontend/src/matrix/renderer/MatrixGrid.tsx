import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ModelNode, RelationalModel } from '../../types/model'
import type { Highlight } from '../interactions/highlight'
import { cellContent, type CellContent, type DisplayMode } from '../layout/content'
import type { MatrixCell, MatrixLayout } from '../layout/types'

const TAG: Partial<Record<Highlight, string>> = { value: 'valeur', filter: 'lignes', context: 'contexte' }
const TAG_COLOR: Partial<Record<Highlight, string>> = {
  value: 'var(--lineage-value)',
  filter: 'var(--lineage-filter)',
  context: 'var(--lineage-context)',
}

interface CellProps {
  cell: MatrixCell
  content: CellContent
  highlight?: Highlight
  activeAttribute: string | null
  onSelect: (id: string) => void
  onAttribute: (name: string) => void
}

const Cell = memo(function Cell({ cell, content, highlight, activeAttribute, onSelect, onAttribute }: CellProps) {
  const style = {
    gridRow: `${cell.rowStart + 2} / span ${cell.rowSpan}`,
    gridColumn: `${cell.columnStart + 1} / span ${cell.columnSpan}`,
    ['--cell-bg' as string]: `var(--c-${cell.category}-bg)`,
    ['--cell-accent' as string]: `var(--c-${cell.category})`,
  }
  if (cell.category === 'transit') {
    return <div className="stm-cell" data-category="transit" data-hl={highlight} data-cell-id={cell.id} style={style} aria-hidden="true" />
  }
  const tag = highlight ? TAG[highlight] : undefined
  return (
    <div
      className="stm-cell"
      role="button"
      tabIndex={0}
      aria-label={`${content.title}${content.subtitle ? ' ' + content.subtitle : ''}`}
      data-category={cell.category}
      data-cell-id={cell.id}
      data-node-id={cell.nodeId ?? undefined}
      data-geometry={`${cell.rowStart},${cell.rowSpan},${cell.columnStart},${cell.columnSpan}`}
      data-hl={highlight}
      style={style}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(cell.id)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(cell.id)
        }
      }}
    >
      {tag && (
        <span className="stm-tag" style={{ background: TAG_COLOR[highlight!] }}>
          {tag}
        </span>
      )}
      <div className="stm-cell-title">
        {content.glyph && <span aria-hidden="true">{content.glyph}</span>}
        <span>{content.title}</span>
        {content.subtitle && <span className="stm-cell-sub">{content.subtitle}</span>}
        {cell.role && cell.role !== 'INPUT' && cell.role !== 'LEFT' && cell.role !== 'RIGHT' && (
          <span className="stm-cell-sub" title="rôle dans l'opération consommatrice">
            · {ROLE_LABEL[cell.role] ?? cell.role}
          </span>
        )}
      </div>
      {content.lines.map((l, i) => (
        <div
          key={i}
          className={`stm-line ${l.kind === 'expr' || l.kind === 'attr' || l.kind === 'key' || l.kind === 'cond' ? 'mono' : ''}`}
          data-kind={l.kind}
          data-active={l.attribute && l.attribute === activeAttribute ? 'true' : undefined}
          title={l.title ?? l.text}
          onClick={
            l.attribute
              ? (e) => {
                  e.stopPropagation()
                  onAttribute(l.attribute!)
                }
              : undefined
          }
          data-attribute={l.attribute}
        >
          {l.text}
        </div>
      ))}
    </div>
  )
})

export const ROLE_LABEL: Record<string, string> = {
  SEMI: 'semi',
  ANTI: 'anti',
  SCALAR: 'scalaire',
}

interface GridProps {
  layout: MatrixLayout
  model: RelationalModel
  mode: DisplayMode
  highlights: Map<string, Highlight>
  activeAttribute: string | null
  onSelect: (cellId: string) => void
  onAttribute: (name: string) => void
}

export function MatrixGrid({ layout, model, mode, highlights, activeAttribute, onSelect, onAttribute }: GridProps) {
  const nodes = useMemo(() => new Map<string, ModelNode>(model.nodes.map((n) => [n.id, n])), [model])
  const contents = useMemo(
    () => new Map(layout.cells.map((c) => [c.id, cellContent(c, c.nodeId ? nodes.get(c.nodeId) ?? null : null, model, mode)])),
    [layout, nodes, model, mode],
  )
  const gridRef = useRef<HTMLDivElement | null>(null)

  return (
    <div
      ref={gridRef}
      className="stm-grid"
      data-testid="matrix-grid"
      data-focus={highlights.size > 0 ? 'true' : undefined}
      style={{
        gridTemplateColumns: `repeat(${layout.columns}, max-content)`,
        gridTemplateRows: `auto repeat(${layout.rows}, minmax(44px, auto))`,
      }}
    >
      {layout.headers.map((h) => (
        <div key={h.index} className="stm-header" style={{ gridRow: 1, gridColumn: h.index + 1 }}>
          {h.title}
        </div>
      ))}
      {layout.cells.map((c) => (
        <Cell
          key={c.id}
          cell={c}
          content={contents.get(c.id)!}
          highlight={highlights.get(c.id)}
          activeAttribute={activeAttribute}
          onSelect={onSelect}
          onAttribute={onAttribute}
        />
      ))}
      {layout.frames.map((f) => (
        <div
          key={f.scopeId}
          className="stm-frame"
          data-scope={f.scopeId}
          style={{
            gridRow: `${f.rowStart + 2} / span ${f.rowSpan}`,
            gridColumn: `${f.columnStart + 1} / span ${f.columnSpan}`,
            position: 'relative',
            inset: 0,
          }}
        >
          <span>{f.label}</span>
        </div>
      ))}
      <Connectors layout={layout} gridRef={gridRef} highlights={highlights} />
    </div>
  )
}

interface Path {
  id: string
  d: string
  arrow: string
  active: boolean
}

/** Connecteurs SVG des dépendances impossibles à représenter par la géométrie (CTE réutilisée). */
function Connectors({
  layout,
  gridRef,
  highlights,
}: {
  layout: MatrixLayout
  gridRef: React.RefObject<HTMLDivElement | null>
  highlights: Map<string, Highlight>
}) {
  const [paths, setPaths] = useState<Path[]>([])
  const [size, setSize] = useState({ w: 0, h: 0 })

  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid || layout.connectors.length === 0) {
      setPaths([])
      return
    }
    const compute = () => {
      setSize({ w: grid.offsetWidth, h: grid.offsetHeight })
      setPaths(connectorPaths(grid, layout, highlights))
    }
    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(grid)
    return () => ro.disconnect()
  }, [layout, gridRef, highlights])

  if (paths.length === 0) return null
  return (
    <svg
      className="stm-connectors"
      width={size.w}
      height={size.h}
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', zIndex: 5, overflow: 'visible' }}
      aria-hidden="true"
    >
      {paths.map((p) => (
        <g key={p.id} data-connector={p.id}>
          <path d={p.d} fill="none" stroke="var(--c-scope)" strokeWidth={p.active ? 2 : 1.25} strokeDasharray="5 3" opacity={p.active ? 1 : 0.75} />
          <path d={p.arrow} fill="var(--c-scope)" />
        </g>
      ))}
    </svg>
  )
}

export function connectorPaths(grid: HTMLElement, layout: MatrixLayout, highlights?: Map<string, Highlight>): Path[] {
  const find = (id: string) => grid.querySelector<HTMLElement>(`[data-cell-id="${CSS.escape(id)}"]`)
  const out: Path[] = []
  for (const k of layout.connectors) {
    const from = find(k.fromCellId)
    const to = find(k.toCellId)
    if (!from || !to) continue
    // Départ : bord inférieur (ou supérieur) de la cellule référencée ; arrivée : bord droit de la référence.
    const sx = from.offsetLeft + 18
    const below = to.offsetTop >= from.offsetTop + from.offsetHeight - 1
    const sy = below ? from.offsetTop + from.offsetHeight : from.offsetTop
    // Segment horizontal décalé vers le haut de la ligne : il ne se confond pas avec un transit.
    const ty = to.offsetTop + Math.min(12, to.offsetHeight / 3)
    const tx = to.offsetLeft + to.offsetWidth
    const d = `M ${sx} ${sy} V ${ty} H ${tx + 6}`
    const arrow = `M ${tx} ${ty} l 7 -4 v 8 z`
    const active = !!highlights && (highlights.has(k.toCellId) || highlights.has(k.fromCellId))
    out.push({ id: k.id, d, arrow, active })
  }
  return out
}
