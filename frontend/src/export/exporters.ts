/**
 * Exportations : SVG autonome (rectangles et textes, sans foreignObject), PNG (rastérisation du SVG),
 * JSON du modèle, JSON de la disposition, SQL formaté.
 */
import { MESSAGES, type Locale } from '../i18n/messages'
import { cellContent, detailsOf, type DisplayMode } from '../matrix/layout/content'
import type { MatrixLayout } from '../matrix/layout/types'
import { connectorPaths } from '../matrix/renderer/MatrixGrid'
import type { ModelNode, RelationalModel } from '../types/model'

export function download(filename: string, data: Blob | string, mime = 'application/octet-stream') {
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const SANS = 'Inter, Segoe UI, Arial, sans-serif'
const MONO = 'JetBrains Mono, Cascadia Mono, Consolas, monospace'

let canvas: HTMLCanvasElement | null = null
function fit(text: string, maxWidth: number, font: string): string {
  canvas ??= document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return text
  ctx.font = font
  if (ctx.measureText(text).width <= maxWidth) return text
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (ctx.measureText(text.slice(0, mid) + '…').width <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return text.slice(0, lo) + '…'
}

/** Construit un SVG autonome à partir de la grille affichée (positions réelles des cellules). */
export function buildSvg(
  grid: HTMLElement, layout: MatrixLayout, model: RelationalModel, mode: DisplayMode, title: string, locale: Locale = 'en',
): string {
  const cs = getComputedStyle(grid)
  const v = (name: string) => cs.getPropertyValue(name).trim() || '#888'
  const nodes = new Map<string, ModelNode>(model.nodes.map((n) => [n.id, n]))
  const W = grid.offsetWidth
  const H = grid.offsetHeight
  const pad = 12
  const titleH = 22
  const out: string[] = []
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W + pad * 2}" height="${H + pad * 2 + titleH}" ` +
      `viewBox="0 0 ${W + pad * 2} ${H + pad * 2 + titleH}" font-family="${SANS}">`,
  )
  out.push(`<title>${esc(title)}</title>`)
  out.push(`<rect width="100%" height="100%" fill="${v('--panel')}"/>`)
  out.push(`<text x="${pad}" y="${pad + 12}" font-size="12" font-weight="600" fill="${v('--muted')}">${esc(title)}</text>`)
  out.push(`<g transform="translate(${pad},${pad + titleH})">`)
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${v('--panel')}" stroke="${v('--grid-line')}"/>`)

  for (const h of grid.querySelectorAll<HTMLElement>('.stm-header')) {
    out.push(
      `<text x="${h.offsetLeft + 11}" y="${h.offsetTop + h.offsetHeight - 7}" font-size="10" letter-spacing="0.7" ` +
        `fill="${v('--muted')}">${esc(fit((h.textContent ?? '').toUpperCase(), h.offsetWidth - 14, `10px ${SANS}`))}</text>`,
    )
  }

  for (const cell of layout.cells) {
    const el = grid.querySelector<HTMLElement>(`[data-cell-id="${CSS.escape(cell.id)}"]`)
    if (!el) continue
    const x = el.offsetLeft
    const y = el.offsetTop
    const w = el.offsetWidth
    const h = el.offsetHeight
    const bg = v(`--c-${cell.category}-bg`)
    const accent = v(`--c-${cell.category}`)
    out.push(`<g data-cell="${esc(cell.id)}">`)
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg}" stroke="${v('--grid-line')}" stroke-width="1"/>`)
    if (cell.category === 'transit') {
      out.push(`<line x1="${x + 6}" y1="${y + h / 2}" x2="${x + w - 6}" y2="${y + h / 2}" stroke="${accent}" stroke-dasharray="3 3"/>`)
      out.push('</g>')
      continue
    }
    out.push(`<rect x="${x}" y="${y}" width="3" height="${h}" fill="${accent}"/>`)
    const content = cellContent(cell, cell.nodeId ? nodes.get(cell.nodeId) ?? null : null, model, mode, locale)
    const lineH = 16.5
    const total = lineH * (1 + content.lines.length)
    let ty = y + (h - total) / 2 + 12.5
    const maxW = w - 20
    const head = `${content.glyph ? content.glyph + ' ' : ''}${content.title}`
    out.push(
      `<text x="${x + 11}" y="${ty}" font-size="11.5" font-weight="650" fill="${accent}">${esc(fit(head, maxW, `650 11.5px ${SANS}`))}` +
        (content.subtitle ? `<tspan font-weight="400" fill="${v('--muted')}"> ${esc(content.subtitle)}</tspan>` : '') +
        `</text>`,
    )
    for (const line of content.lines) {
      ty += lineH
      const mono = line.kind === 'expr' || line.kind === 'attr' || line.kind === 'key' || line.kind === 'cond'
      const color =
        line.kind === 'meta' ? v('--muted')
          : line.kind === 'key' ? accent
            : line.kind === 'warn' ? v('--c-unsupported')
              : line.kind === 'cond' ? v('--c-conditional')
                : v('--text')
      const font = mono ? `11.5px ${MONO}` : `11.5px ${SANS}`
      out.push(
        `<text x="${x + 11}" y="${ty}" font-size="11.5" fill="${color}"${mono ? ` font-family="${MONO}"` : ''}>${esc(fit(line.text, maxW, font))}</text>`,
      )
    }
    out.push('</g>')
  }

  for (const f of grid.querySelectorAll<HTMLElement>('.stm-frame')) {
    const span = f.querySelector<HTMLElement>('span')
    const label = span?.textContent ?? ''
    out.push(
      `<rect x="${f.offsetLeft}" y="${f.offsetTop}" width="${f.offsetWidth}" height="${f.offsetHeight}" fill="none" ` +
        `stroke="${v('--muted')}" stroke-width="1.5" stroke-dasharray="5 3"/>`,
    )
    if (span) {
      const lw = span.offsetWidth
      const lh = span.offsetHeight
      const lx = f.offsetLeft + span.offsetLeft
      const ly = f.offsetTop - lh * 0.55
      out.push(
        `<rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" rx="3" fill="${v('--panel')}" stroke="${v('--muted')}" stroke-dasharray="3 2"/>`,
        `<text x="${lx + 5}" y="${ly + lh - 3.5}" font-size="10" fill="${v('--muted')}">${esc(label)}</text>`,
      )
    }
  }

  for (const p of connectorPaths(grid, layout)) {
    out.push(`<path d="${p.d}" fill="none" stroke="${v('--c-scope')}" stroke-width="1.25" stroke-dasharray="5 3"/>`)
    out.push(`<path d="${p.arrow}" fill="${v('--c-scope')}"/>`)
  }
  out.push('</g></svg>')
  return out.join('\n')
}

export async function svgToPng(svg: string, locale: Locale = 'en', scale = 2): Promise<Blob> {
  const E = MESSAGES[locale].exporter
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error(E.rasterError))
      img.src = url
    })
    const c = document.createElement('canvas')
    c.width = Math.ceil(img.width * scale)
    c.height = Math.ceil(img.height * scale)
    const ctx = c.getContext('2d')!
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0)
    return await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error(E.emptyPng))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function layoutJson(layout: MatrixLayout, model: RelationalModel, locale: Locale = 'en'): string {
  const nodes = new Map(model.nodes.map((n) => [n.id, n]))
  const cells = layout.cells.map((c) => ({ ...c, details: detailsOf(c, c.nodeId ? nodes.get(c.nodeId) ?? null : null, model, locale) }))
  return JSON.stringify({ version: '1.0', ...layout, cells }, null, 2)
}
