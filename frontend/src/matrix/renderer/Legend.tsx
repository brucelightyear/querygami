import { useStore } from '../../state/store'
import { GLYPH, type Category } from '../layout/categories'

const ITEMS: [Category, string][] = [
  ['source', 'Source'],
  ['join', 'Jointure'],
  ['filter', 'Filtre'],
  ['aggregate', 'Agrégation'],
  ['window', 'Fenêtrage'],
  ['projection', 'Projection'],
  ['setop', 'Ensembliste'],
  ['scope', 'Portée'],
  ['sort', 'Tri / limite'],
  ['result', 'Résultat'],
  ['unsupported', 'Non pris en charge'],
]

export function Legend() {
  const attribute = useStore((s) => s.selection.attribute)
  return (
    <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-t border-[var(--border)] bg-[var(--panel)] text-[11px] text-[var(--muted)] flex-none">
      {ITEMS.map(([cat, label]) => (
        <span key={cat} className="inline-flex items-center gap-1">
          <span
            className="inline-flex items-center justify-center w-4 h-4 rounded-sm text-[10px] font-semibold"
            style={{ background: `var(--c-${cat}-bg)`, color: `var(--c-${cat})`, border: `1px solid var(--c-${cat})` }}
            aria-hidden="true"
          >
            {GLYPH[cat]}
          </span>
          {label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span className="inline-block w-5 border-t border-dashed border-[var(--muted)]" aria-hidden="true" />
        transit
      </span>
      {attribute && (
        <span className="ml-auto inline-flex gap-3">
          <span style={{ color: 'var(--lineage-value)' }}>■ valeur</span>
          <span style={{ color: 'var(--lineage-filter)' }}>▭ sélection des lignes</span>
          <span style={{ color: 'var(--lineage-context)' }}>┈ contexte</span>
        </span>
      )}
    </div>
  )
}
