/**
 * Contenu textuel des cellules selon le mode d'affichage.
 *
 * Le texte est découpé en lignes discrètes, coupées à un nombre fixe de caractères :
 * la mise en page reste déterministe et l'export SVG reproduit exactement l'écran.
 */
import type { ModelNode, RelationalModel } from '../../types/model'
import { MESSAGES, type Locale } from '../../i18n/messages'
import { GLYPH } from './categories'
import type { MatrixCell } from './types'

export type DisplayMode = 'compact' | 'detailed' | 'business'

export interface CellLine {
  text: string
  kind?: 'expr' | 'meta' | 'warn' | 'attr' | 'key' | 'cond'
  /** Attribut du résultat (sélection de provenance). */
  attribute?: string
  title?: string
}

export interface CellContent {
  glyph: string
  title: string
  subtitle?: string
  lines: CellLine[]
}

export const LINE_WIDTH: Record<DisplayMode, number> = { compact: 30, detailed: 46, business: 32 }

const P = (node: ModelNode) => node.parameters as Record<string, any>

export function truncate(text: string, width: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= width ? t : t.slice(0, width - 1) + '…'
}

/** Découpe en lignes à la largeur donnée, en coupant aux espaces si possible. */
export function wrap(text: string, width: number, maxLines = 6): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if (!cur) cur = w
    else if ((cur + ' ' + w).length <= width) cur += ' ' + w
    else {
      lines.push(cur)
      cur = w
    }
    while (cur.length > width) {
      lines.push(cur.slice(0, width))
      cur = cur.slice(width)
    }
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = truncate(kept[maxLines - 1] + ' …', width)
    return kept
  }
  return lines
}

/** Sépare une condition en conjoncts de premier niveau (AND hors parenthèses). */
export function splitConjuncts(cond: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quote = false
  let start = 0
  const up = cond.toUpperCase()
  for (let i = 0; i < cond.length; i++) {
    const ch = cond[i]
    if (ch === "'") quote = !quote
    if (quote) continue
    if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (depth === 0 && up.startsWith(' AND ', i)) {
      parts.push(cond.slice(start, i).trim())
      start = i + 5
      i += 4
    }
  }
  parts.push(cond.slice(start).trim())
  return parts.filter(Boolean)
}

const bare = (expr: string) => (/^[\w"`\[\]]+\.[\w"`\[\]]+$/.test(expr) ? expr.split('.').pop()! : expr)

function usedAttributes(node: ModelNode, model: RelationalModel): string[] {
  const alias = (node.alias ?? node.label).toLowerCase()
  const found = new Set<string>()
  for (const n of model.nodes) {
    if (n.scope !== node.scope) continue
    for (const a of n.attributesUsed) {
      const ref = a.reference.toLowerCase()
      const qualified = ref.includes('.')
      if ((qualified && ref.split('.').slice(0, -1).join('.') === alias) ||
          (!qualified && !a.ambiguous && a.table?.toLowerCase() === node.label.toLowerCase())) {
        if (a.column !== '*') found.add(a.column)
      }
    }
  }
  return [...found].sort()
}

export function cellContent(
  cell: MatrixCell,
  node: ModelNode | null,
  model: RelationalModel,
  mode: DisplayMode,
  locale: Locale = 'en',
): CellContent {
  const L = MESSAGES[locale].layout
  const W = LINE_WIDTH[mode]
  if (cell.category === 'transit') return { glyph: '', title: '', lines: [] }
  if (cell.category === 'reference') {
    return {
      glyph: GLYPH.reference,
      title: cell.label,
      subtitle: L.reference,
      lines: mode === 'compact' ? [] : [{ text: L.alreadyShown, kind: 'meta' }],
    }
  }
  if (!node) return { glyph: '', title: cell.label, lines: [] }
  const p = P(node)
  const glyph = GLYPH[cell.category]
  const base: CellContent = { glyph, title: node.label, lines: [] }
  const lines = base.lines

  if (mode === 'business' && node.type !== 'RESULT') {
    if (node.alias) base.subtitle = node.alias
    for (const l of wrap(node.business ?? node.label, W, 4)) lines.push({ text: l })
    return base
  }

  const detailed = mode === 'detailed'
  const exprLines = (text: string, kind: CellLine['kind'] = 'expr') => {
    if (detailed) for (const l of wrap(text, W, 4)) lines.push({ text: l, kind, title: text })
    else lines.push({ text: truncate(text, W), kind, title: text })
  }

  switch (node.type) {
    case 'TABLE_SCAN': {
      if (node.alias && node.alias !== node.label) base.subtitle = node.alias
      if (detailed) {
        if (p.schema) lines.push({ text: L.schema(p.schema), kind: 'meta' })
        const attrs = usedAttributes(node, model)
        if (attrs.length) for (const l of wrap(attrs.join(', '), W, 4)) lines.push({ text: l, kind: 'meta' })
      }
      break
    }
    case 'VALUES':
      if (node.alias) base.subtitle = node.alias
      if (detailed && p.columns?.length) lines.push({ text: p.columns.join(', '), kind: 'meta' })
      break
    case 'CTE_REF':
      base.title = `CTE ${node.label}`
      if (node.alias && node.alias !== node.label) base.subtitle = node.alias
      if (detailed && node.outputAttributes.length) {
        for (const l of wrap(node.outputAttributes.map((a) => a.name).join(', '), W, 4)) lines.push({ text: l, kind: 'meta' })
      }
      break
    case 'SUBQUERY':
      base.title = `AS ${node.label}`
      if (detailed && node.outputAttributes.length) {
        for (const l of wrap(node.outputAttributes.map((a) => a.name).join(', '), W, 4)) lines.push({ text: l, kind: 'meta' })
      }
      break
    case 'JOIN': {
      if (p.condition) {
        if (detailed) for (const c of splitConjuncts(p.condition)) exprLines(c)
        else exprLines(p.condition)
      }
      if (p.preserved === 'LEFT') lines.push({ text: `◧ ${L.preserves((p.leftRelations ?? []).join(', '))}`, kind: 'key' })
      if (p.preserved === 'RIGHT') lines.push({ text: `◨ ${L.preserves(p.rightRelation)}`, kind: 'key' })
      if (p.preserved === 'BOTH') lines.push({ text: `◼ ${L.preservesBoth}`, kind: 'key' })
      if (p.implicit) lines.push({ text: L.implicitJoin, kind: 'meta' })
      break
    }
    case 'FILTER': {
      if (detailed) for (const c of splitConjuncts(p.condition ?? '')) exprLines(c)
      else exprLines(p.condition ?? '')
      for (const s of p.subqueries ?? []) {
        lines.push({ text: `⟵ ${s.kind}${s.correlated ? L.correlated : ''}`, kind: 'key' })
      }
      if (p.nullRejecting?.length) lines.push({ text: `⚠ ${L.cancelsOuterJoin}`, kind: 'warn' })
      break
    }
    case 'AGGREGATE': {
      const keys: string[] = p.groupBy ?? []
      if (keys.length) {
        if (detailed) for (const k of keys) exprLines(k, 'key')
        else exprLines(keys.map(bare).join(', '), 'key')
      }
      for (const a of p.aggregates ?? []) {
        if (detailed) exprLines(a.alias ? `${a.expression} → ${a.alias}` : a.expression)
        else exprLines(a.alias ?? a.expression)
      }
      if (p.modifiers?.length) lines.push({ text: p.modifiers.join(', '), kind: 'meta' })
      break
    }
    case 'WINDOW':
      for (const f of p.functions ?? []) {
        exprLines(f.alias ? `${f.alias} = ${f.function}` : f.function)
        if (detailed) {
          if (f.partitionBy?.length) exprLines(`PARTITION BY ${f.partitionBy.join(', ')}`, 'meta')
          if (f.orderBy) exprLines(f.orderBy, 'meta')
          if (f.frame) exprLines(f.frame, 'meta')
        }
      }
      break
    case 'PROJECT':
      ;(p.columns ?? []).forEach((c: { name: string; expression: string; kind: string }, i: number) => {
        const computed = c.kind !== 'COLUMN' && c.kind !== 'STAR'
        const conditional = node.outputAttributes[i]?.conditional
        const kind: CellLine['kind'] = conditional ? 'cond' : 'expr'
        if (detailed) {
          const text = c.expression === c.name || bare(c.expression) === c.name ? c.expression : `${c.expression} AS ${c.name}`
          exprLines(conditional ? `◇ ${text}` : text, kind)
        } else {
          const mark = conditional ? '◇ ' : computed ? 'ƒ ' : ''
          lines.push({ text: truncate(`${mark}${c.name}`, W), kind, title: c.expression })
        }
      })
      break
    case 'DISTINCT':
      if (p.on?.length) exprLines(`ON ${p.on.join(', ')}`)
      break
    case 'SORT':
      for (const k of p.keys ?? []) {
        const arrow = k.direction === 'DESC' ? '↓' : '↑'
        exprLines(`${detailed ? k.expression : bare(k.expression)} ${arrow}${detailed ? ' ' + k.direction : ''}`)
      }
      break
    case 'LIMIT':
      if (p.limit) lines.push({ text: `${p.style === 'TOP' ? 'TOP' : p.style === 'FETCH' ? 'FETCH' : 'LIMIT'} ${p.limit}`, kind: 'expr' })
      if (p.offset) lines.push({ text: `OFFSET ${p.offset}`, kind: 'expr' })
      break
    case 'SET_OP':
      lines.push({ text: p.distinct ? L.duplicatesRemoved : L.duplicatesKept, kind: 'meta' })
      break
    case 'RESULT':
      break
    case 'UNSUPPORTED':
      lines.push({ text: L.unsupported, kind: 'warn' })
      if (detailed && p.fragment) exprLines(p.fragment, 'meta')
      break
  }

  if (node.type === 'RESULT') {
    base.title = L.result
    for (const a of node.outputAttributes) {
      const text = detailed && a.expression !== a.name && bare(a.expression) !== a.name ? `${a.name} ← ${a.expression}` : a.name
      lines.push({ text: truncate(text, W), kind: 'attr', attribute: a.name, title: a.expression })
    }
  }
  return base
}

/** Lignes détaillées pour l'export JSON de la disposition. */
export function detailsOf(cell: MatrixCell, node: ModelNode | null, model: RelationalModel, locale: Locale = 'en'): string[] {
  return cellContent(cell, node, model, 'detailed', locale).lines.map((l) => l.text)
}
