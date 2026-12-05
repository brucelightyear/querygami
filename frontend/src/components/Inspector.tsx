import type { ReactNode } from 'react'
import { NONE, useStore } from '../state/store'
import type { MatrixCell, MatrixLayout } from '../matrix/layout/types'
import type { LineageEntry, LineageFacet, ModelNode, RelationalModel } from '../types/model'
import { GLYPH } from '../matrix/layout/categories'
import { ROLE_LABEL } from '../matrix/renderer/MatrixGrid'
import { Diagnostics } from './Diagnostics'

const TYPE_LABEL: Record<string, string> = {
  TABLE_SCAN: 'Source de données (table)',
  VALUES: 'Valeurs littérales',
  CTE_REF: 'Référence à une CTE',
  SUBQUERY: 'Sous-requête nommée (table dérivée)',
  JOIN: 'Jointure (convergence)',
  FILTER: 'Filtrage',
  AGGREGATE: 'Agrégation',
  WINDOW: 'Fonctions de fenêtrage',
  PROJECT: 'Projection',
  DISTINCT: 'Dédoublonnage',
  SORT: 'Tri',
  LIMIT: 'Limitation',
  SET_OP: 'Opération ensembliste (convergence)',
  RESULT: 'Résultat logique',
  UNSUPPORTED: 'Construction non prise en charge',
  TRANSIT: 'Transit (aucune opération SQL)',
  REFERENCE: 'Référence à un résultat déjà représenté',
}

const PARAM_LABEL: Record<string, string> = {
  joinType: 'type de jointure', condition: 'condition', using: 'USING', natural: 'naturelle', implicit: 'implicite',
  preserved: 'côté préservé', leftRelations: 'relations à gauche', rightRelation: 'relation à droite', phase: 'phase',
  groupBy: 'clés de regroupement', aggregates: 'agrégats', modifiers: 'modificateurs', functions: 'fonctions',
  columns: 'colonnes', keys: 'clés de tri', limit: 'limite', offset: 'décalage', style: 'syntaxe', withTies: 'WITH TIES',
  percent: 'pourcentage', operator: 'opérateur', distinct: 'distinct', branches: 'branches', table: 'table',
  schema: 'schéma', catalog: 'catalogue', cte: 'CTE', reference: 'n° de référence', cteScope: 'portée de la CTE',
  scope: 'portée', rows: 'lignes', on: 'ON', construct: 'construction', fragment: 'fragment', subqueries: 'sous-requêtes',
  nullRejecting: 'élimine les NULL de', implicitRows: 'implicite',
}

const PRESERVED: Record<string, string> = { LEFT: 'gauche (toutes ses lignes)', RIGHT: 'droite (toutes ses lignes)', BOTH: 'les deux côtés', NONE: 'aucun' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-4 py-2.5 border-b border-[var(--border)]">
      <h3 className="text-[10.5px] uppercase tracking-wider text-[var(--muted)] mb-1.5">{title}</h3>
      {children}
    </section>
  )
}

function Code({ children }: { children: ReactNode }) {
  return <pre className="mono text-[11.5px] whitespace-pre-wrap break-words bg-[var(--panel-2)] rounded px-2 py-1.5">{children}</pre>
}

function value(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'oui' : 'non'
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ') : '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export function Inspector({ layout, model }: { layout: MatrixLayout | null; model: RelationalModel | null }) {
  const selection = useStore((s) => s.selection)
  const sql = useStore((s) => s.sql)
  const lineage = useStore((s) => s.analysis?.lineage ?? NONE)
  const selectCell = useStore((s) => s.selectCell)
  const selectAttribute = useStore((s) => s.selectAttribute)

  const cell = layout && selection.cellId ? layout.cells.find((c) => c.id === selection.cellId) : undefined
  const node = cell && model ? model.nodes.find((n) => n.id === (cell.nodeId ?? cell.refNodeId)) : undefined
  const entry = selection.attribute ? lineage.find((l) => l.attribute === selection.attribute) : undefined

  return (
    <aside className="h-full overflow-auto bg-[var(--panel)] text-[12.5px]" data-testid="inspector" aria-label="Panneau d'inspection">
      <div className="px-4 h-10 flex items-center border-b border-[var(--border)] font-semibold">Inspection</div>
      {cell && layout && model ? (
        <CellDetails cell={cell} node={node} layout={layout} model={model} sql={sql} onSelect={selectCell} />
      ) : entry && model && layout ? (
        <LineageDetails entry={entry} model={model} layout={layout} onSelect={selectCell} />
      ) : (
        <Summary model={model} lineage={lineage} onAttribute={selectAttribute} />
      )}
    </aside>
  )
}

function cellName(c: MatrixCell, model: RelationalModel): string {
  if (c.nodeId) {
    const n = model.nodes.find((x) => x.id === c.nodeId)
    return `${n?.label ?? c.label}${n?.alias ? ' ' + n.alias : ''}`
  }
  return c.type === 'REFERENCE' ? `↗ ${c.label}` : c.label
}

function CellDetails({ cell, node, layout, model, sql, onSelect }: {
  cell: MatrixCell; node?: ModelNode; layout: MatrixLayout; model: RelationalModel; sql: string; onSelect: (id: string) => void
}) {
  const byId = new Map(layout.cells.map((c) => [c.id, c]))
  const p = (node?.parameters ?? {}) as Record<string, unknown>
  const fragment = node?.span ? sql.slice(node.span.start, node.span.end) : null
  const scope = node ? model.scopes.find((s) => s.id === node.scope) : undefined
  const sources = cell.inputIds.map((id) => byId.get(id)).filter(Boolean) as MatrixCell[]
  const outputs = cell.outputIds.map((id) => byId.get(id)).filter(Boolean) as MatrixCell[]
  const params = Object.entries(p).filter(([k]) => !['condition', 'subqueries', 'fragment'].includes(k))
  const subqueries = (p.subqueries as Record<string, unknown>[] | undefined) ?? []

  return (
    <div data-testid="inspector-cell">
      <Section title="Opérateur">
        <div className="flex items-baseline gap-2">
          <span className="text-base font-semibold" style={{ color: `var(--c-${cell.category})` }}>
            {GLYPH[cell.category]} {cell.type === 'REFERENCE' ? cell.label : node?.label ?? cell.label}
          </span>
          {node?.alias && <span className="text-[var(--muted)]">alias {node.alias}</span>}
        </div>
        <div className="text-[var(--muted)] mt-0.5">{TYPE_LABEL[cell.type] ?? cell.type}</div>
        {node?.business && <div className="mt-1.5">{node.business}</div>}
        {cell.role && cell.role !== 'INPUT' && (
          <div className="mt-1 text-[var(--muted)]">
            rôle : {ROLE_LABEL[cell.role] ?? (cell.role === 'LEFT' ? 'entrée gauche' : cell.role === 'RIGHT' ? 'entrée droite' : cell.role)}
          </div>
        )}
        {scope && scope.kind !== 'ROOT' && (
          <div className="mt-1 text-[var(--muted)]">portée : {scope.kind === 'CTE' ? `CTE ${scope.name}` : `sous-requête ${scope.name ?? ''}`}</div>
        )}
      </Section>

      {typeof p.condition === 'string' && p.condition && (
        <Section title={node?.type === 'JOIN' ? 'Condition de jointure' : 'Condition'}>
          <Code>{p.condition}</Code>
          {node?.type === 'JOIN' && <div className="mt-1.5">Côté préservé : {PRESERVED[String(p.preserved)] ?? '—'}</div>}
        </Section>
      )}

      {node && node.expressions.length > 0 && node.type !== 'FILTER' && !(node.type === 'JOIN' && p.condition) && (
        <Section title="Expressions SQL">
          <ul className="space-y-1">
            {node.expressions.map((e, i) => (
              <li key={i} className="mono text-[11.5px]">
                <span className="text-[var(--muted)] font-sans text-[10.5px] mr-1.5">{e.role}</span>
                {e.sql}
                {e.alias && <span className="text-[var(--muted)]"> → {e.alias}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {subqueries.length > 0 && (
        <Section title="Sous-requêtes">
          <ul className="space-y-1">
            {subqueries.map((s, i) => (
              <li key={i}>
                <b>{String(s.kind)}</b>
                {s.correlated ? <span className="text-[var(--c-conditional)]"> · corrélée ({value(s.correlatedReferences)})</span> : null}
                <div className="mono text-[11px] text-[var(--muted)] break-words">{String(s.expression)}</div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {sources.length > 0 && (
        <Section title="Sources de données">
          <DepList cells={sources} model={model} onSelect={onSelect} />
          {node?.type === 'JOIN' && (
            <div className="mt-1 text-[var(--muted)]">
              gauche : {value(p.leftRelations)} · droite : {value(p.rightRelation)}
            </div>
          )}
        </Section>
      )}

      {node && node.attributesUsed.length > 0 && (
        <Section title="Attributs utilisés">
          <ul className="space-y-0.5">
            {node.attributesUsed.map((a, i) => (
              <li key={i} className="mono text-[11.5px]">
                {a.reference}
                {a.table && <span className="text-[var(--muted)]"> ← {a.table}.{a.column}</span>}
                {a.ambiguous && (
                  <span className="text-[var(--c-unsupported)] font-sans"> ambigu{a.candidates.length ? ` (${a.candidates.join(', ')})` : ''}</span>
                )}
                {a.correlated && <span className="text-[var(--c-conditional)] font-sans"> corrélé</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {node && node.outputAttributes.length > 0 && (
        <Section title="Attributs produits et alias">
          <ul className="space-y-0.5">
            {node.outputAttributes.map((a, i) => (
              <li key={i} className="mono text-[11.5px]">
                {a.name}
                {a.expression !== a.name && <span className="text-[var(--muted)]"> ← {a.expression}</span>}
                <span className="font-sans text-[10px] text-[var(--muted)] ml-1">{a.kind.toLowerCase()}{a.conditional ? ' · conditionnel' : ''}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {params.length > 0 && (
        <Section title="Paramètres de transformation">
          <table className="w-full">
            <tbody>
              {params.map(([k, v]) => (
                <tr key={k} className="align-top">
                  <td className="pr-2 py-0.5 text-[var(--muted)] whitespace-nowrap">{PARAM_LABEL[k] ?? k}</td>
                  <td className="py-0.5 mono text-[11.5px] break-all">{k === 'preserved' ? PRESERVED[String(v)] : value(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section title="Dépendances">
        <div className="text-[var(--muted)] mb-0.5">entrantes</div>
        {sources.length ? <DepList cells={sources} model={model} onSelect={onSelect} /> : <div>—</div>}
        <div className="text-[var(--muted)] mt-1.5 mb-0.5">sortantes</div>
        {outputs.length ? <DepList cells={outputs} model={model} onSelect={onSelect} /> : <div>—</div>}
      </Section>

      <Section title="Code SQL correspondant">
        {fragment ? <Code>{fragment}</Code> : (
          <div className="text-[var(--muted)]">
            {cell.type === 'TRANSIT' ? 'Aucun : une cellule de transit ne correspond à aucune opération SQL.' : 'Localisation non disponible de manière fiable.'}
          </div>
        )}
      </Section>
    </div>
  )
}

function DepList({ cells, model, onSelect }: { cells: MatrixCell[]; model: RelationalModel; onSelect: (id: string) => void }) {
  return (
    <ul className="space-y-0.5">
      {cells.map((c) => (
        <li key={c.id}>
          <button className="text-left hover:underline" onClick={() => onSelect(c.id)} style={{ color: `var(--c-${c.category})` }}>
            {GLYPH[c.category]} {cellName(c, model)}
          </button>
        </li>
      ))}
    </ul>
  )
}

function Facet({ title, facet, color, model, layout, onSelect }: {
  title: string; facet: LineageFacet; color: string; model: RelationalModel; layout: MatrixLayout; onSelect: (id: string) => void
}) {
  const cells = facet.nodes.map((n) => layout.cells.find((c) => c.id === layout.cellByNode[n])).filter(Boolean) as MatrixCell[]
  return (
    <Section title={title}>
      <div className="flex flex-wrap gap-1 mb-1.5">
        {facet.columns.length ? facet.columns.map((c, i) => (
          <span key={i} className="mono text-[11px] px-1.5 rounded border" style={{ borderColor: color, color }}>
            {c.table}.{c.column}
          </span>
        )) : <span className="text-[var(--muted)]">aucune colonne</span>}
      </div>
      <DepList cells={cells} model={model} onSelect={onSelect} />
    </Section>
  )
}

function LineageDetails({ entry, model, layout, onSelect }: {
  entry: LineageEntry; model: RelationalModel; layout: MatrixLayout; onSelect: (id: string) => void
}) {
  return (
    <div data-testid="inspector-lineage">
      <Section title="Provenance de l'attribut">
        <div className="text-base font-semibold mono">{entry.attribute}</div>
        <div className="text-[var(--muted)]">Attribut n° {entry.index + 1} du résultat</div>
      </Section>
      <Facet title="Provenance directe des valeurs" facet={entry.value} color="var(--lineage-value)" model={model} layout={layout} onSelect={onSelect} />
      <Facet title="Sélection des lignes" facet={entry.filter} color="var(--lineage-filter)" model={model} layout={layout} onSelect={onSelect} />
      <Facet title="Regroupement et contexte" facet={entry.context} color="var(--lineage-context)" model={model} layout={layout} onSelect={onSelect} />
      {entry.ambiguities.length > 0 && (
        <Section title="Ambiguïtés">
          <ul className="space-y-1">
            {entry.ambiguities.map((a, i) => (
              <li key={i}>
                <span className="mono">{a.reference}</span> : {a.reason}
                {a.candidates.length > 0 && <span className="text-[var(--muted)]"> (candidats : {a.candidates.join(', ')})</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

function Summary({ model, lineage, onAttribute }: { model: RelationalModel | null; lineage: LineageEntry[]; onAttribute: (a: string) => void }) {
  const count = (t: string) => model?.nodes.filter((n) => n.type === t).length ?? 0
  return (
    <div data-testid="inspector-summary">
      <Section title="Requête">
        {model ? (
          <ul className="space-y-0.5">
            <li>{count('TABLE_SCAN')} source(s), {count('JOIN')} jointure(s), {count('FILTER')} filtre(s)</li>
            <li>{count('AGGREGATE')} agrégation(s), {count('SET_OP')} opération(s) ensembliste(s)</li>
            <li>{model.scopes.length - 1} portée(s) imbriquée(s) · dialecte {model.dialect}</li>
          </ul>
        ) : (
          <div className="text-[var(--muted)]">Aucune représentation.</div>
        )}
        <p className="mt-2 text-[var(--muted)]">
          Sélectionnez une cellule pour l'inspecter, ou un attribut du résultat pour suivre sa provenance.
          La progression horizontale représente le plan logique, non l'ordre d'exécution du moteur.
        </p>
      </Section>
      {lineage.length > 0 && (
        <Section title="Attributs du résultat">
          <ul className="space-y-0.5">
            {lineage.map((l) => (
              <li key={l.index}>
                <button className="mono hover:underline text-[var(--c-result)]" onClick={() => onAttribute(l.attribute)}>
                  {l.attribute}
                </button>
                {l.ambiguities.length > 0 && <span className="text-[var(--muted)]"> · provenance ambiguë</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Diagnostics">
        <Diagnostics />
      </Section>
    </div>
  )
}
