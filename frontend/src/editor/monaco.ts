/**
 * Monaco est chargé depuis le paquet npm local et ses workers sont construits par Vite :
 * aucune ressource n'est téléchargée depuis un CDN.
 */
import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'

declare global {
  interface Window {
    MonacoEnvironment?: { getWorker: (workerId: string, label: string) => Worker }
  }
}

window.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
}

export { monaco }
