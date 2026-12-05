import { useEffect, useRef } from 'react'
import { MESSAGES } from '../i18n/messages'
import { useStore } from '../state/store'
import type { MatrixLayout } from '../matrix/layout/types'
import type { ModelNode, RelationalModel, Span } from '../types/model'
import { monaco } from './monaco'

interface Props {
  layout: MatrixLayout | null
  model: RelationalModel | null
  onFormat: () => void
}

/** Plages SQL associées à un nœud : sa localisation propre, sinon celle de ses expressions. */
export function spansOf(node: ModelNode | undefined): Span[] {
  if (!node) return []
  if (node.span) return [node.span]
  return node.expressions.map((e) => e.span).filter((s): s is Span => !!s)
}

export function SqlEditor({ layout, model, onFormat }: Props) {
  const host = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const decorations = useRef<monaco.editor.IEditorDecorationsCollection | null>(null)
  const ctx = useRef({ layout, model, onFormat })
  ctx.current = { layout, model, onFormat }

  const sql = useStore((s) => s.sql)
  const theme = useStore((s) => s.theme)
  const analysis = useStore((s) => s.analysis)
  const selection = useStore((s) => s.selection)
  const locale = useStore((s) => s.locale)

  // Création unique de l'éditeur
  useEffect(() => {
    if (!host.current) return
    const editor = monaco.editor.create(host.current, {
      value: useStore.getState().sql,
      language: 'sql',
      theme: useStore.getState().theme === 'dark' ? 'vs-dark' : 'vs',
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 13,
      fontFamily: '"JetBrains Mono", "Cascadia Mono", Consolas, monospace',
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      renderLineHighlight: 'line',
      fixedOverflowWidgets: true,
      tabSize: 4,
      padding: { top: 8 },
      ariaLabel: MESSAGES[useStore.getState().locale].editor.aria,
    })
    editorRef.current = editor
    decorations.current = editor.createDecorationsCollection()

    editor.onDidChangeModelContent(() => {
      const value = editor.getValue()
      if (value !== useStore.getState().sql) useStore.getState().setSql(value)
    })

    editor.onDidChangeCursorSelection((e) => {
      if (e.source !== 'mouse' && e.source !== 'keyboard') return
      const { layout: lay, model: mod } = ctx.current
      const m = editor.getModel()
      if (!lay || !mod || !m) return
      const start = m.getOffsetAt(e.selection.getStartPosition())
      const end = m.getOffsetAt(e.selection.getEndPosition())
      useStore.getState().setEditorHits(cellsAt(mod, lay, start, end))
      const st = useStore.getState()
      if (st.selection.cellId || st.selection.attribute) st.selectCell(null)
    })

    ;(window as unknown as { __stmEditor?: unknown }).__stmEditor = editor
    return () => {
      editor.dispose()
      editorRef.current = null
    }
  }, [])

  // Synchronisation depuis l'état (exemple chargé, formatage)
  useEffect(() => {
    const editor = editorRef.current
    const m = editor?.getModel()
    if (!editor || !m || m.getValue() === sql) return
    editor.pushUndoStop()
    m.pushEditOperations([], [{ range: m.getFullModelRange(), text: sql }], () => null)
    editor.pushUndoStop()
  }, [sql])

  // Actions de l'éditeur (palette de commandes), libellées dans la langue de l'interface
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const E = MESSAGES[locale].editor
    editor.updateOptions({ ariaLabel: E.aria })
    const actions = [
      editor.addAction({
        id: 'stm.format',
        label: E.format,
        keybindings: [monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF],
        run: () => ctx.current.onFormat(),
      }),
      editor.addAction({
        id: 'stm.visualize',
        label: E.visualize,
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
        run: () => useStore.getState().requestAnalyze(),
      }),
    ]
    return () => actions.forEach((a) => a.dispose())
  }, [locale])

  useEffect(() => {
    monaco.editor.setTheme(theme === 'dark' ? 'vs-dark' : 'vs')
  }, [theme])

  // Marqueurs d'erreur
  useEffect(() => {
    const m = editorRef.current?.getModel()
    if (!m) return
    const markers: monaco.editor.IMarkerData[] = (analysis?.diagnostics ?? [])
      .filter((d) => d.span && d.severity !== 'info')
      .map((d) => {
        const s = m.getPositionAt(d.span!.start)
        const e = m.getPositionAt(Math.max(d.span!.end, d.span!.start + 1))
        return {
          severity: d.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
          message: d.message,
          startLineNumber: s.lineNumber,
          startColumn: s.column,
          endLineNumber: e.lineNumber,
          endColumn: e.column,
          code: d.code,
        }
      })
    monaco.editor.setModelMarkers(m, 'stm', markers)
  }, [analysis])

  // Mise en évidence du fragment SQL de la cellule sélectionnée
  useEffect(() => {
    const editor = editorRef.current
    const m = editor?.getModel()
    if (!editor || !m || !decorations.current) return
    const spans: Span[] = []
    if (model && layout && selection.cellId) {
      const cell = layout.cells.find((c) => c.id === selection.cellId)
      const nodeId = cell?.nodeId ?? cell?.refNodeId
      const node = model.nodes.find((n) => n.id === nodeId)
      spans.push(...spansOf(node))
    }
    decorations.current.set(
      spans.map((sp) => {
        const s = m.getPositionAt(sp.start)
        const e = m.getPositionAt(sp.end)
        return {
          range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column),
          options: { className: 'stm-sql-highlight', inlineClassName: 'stm-sql-highlight-inline' },
        }
      }),
    )
    if (spans.length) {
      const s = m.getPositionAt(spans[0].start)
      editor.revealLineInCenterIfOutsideViewport(s.lineNumber)
    }
  }, [selection, model, layout])

  return <div ref={host} className="h-full w-full" data-testid="sql-editor" />
}

/** Cellules dont la localisation SQL recouvre l'intervalle sélectionné (les plus précises d'abord). */
export function cellsAt(model: RelationalModel, layout: MatrixLayout, start: number, end: number): string[] {
  const hits: { id: string; size: number }[] = []
  for (const node of model.nodes) {
    for (const sp of spansOf(node)) {
      const overlaps = start === end ? sp.start <= start && start <= sp.end : sp.start < end && start < sp.end
      if (overlaps && layout.cellByNode[node.id]) {
        hits.push({ id: layout.cellByNode[node.id], size: sp.end - sp.start })
        break
      }
    }
  }
  if (hits.length === 0) return []
  if (start === end) {
    // Curseur simple : seule la construction la plus précise.
    const min = Math.min(...hits.map((h) => h.size))
    return hits.filter((h) => h.size === min).map((h) => h.id)
  }
  return hits.map((h) => h.id)
}
