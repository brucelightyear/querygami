import type { AnalyzeResponse, DialectInfo, Example, FormatResponse } from '../types/model'

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} sur ${path}`)
  return (await res.json()) as T
}

export const api = {
  analyze: (sql: string, dialect: string, signal?: AbortSignal) =>
    json<AnalyzeResponse>('/api/v1/sql/analyze', { method: 'POST', body: JSON.stringify({ sql, dialect }), signal }),
  format: (sql: string, dialect: string) =>
    json<FormatResponse>('/api/v1/sql/format', { method: 'POST', body: JSON.stringify({ sql, dialect }) }),
  dialects: () => json<DialectInfo[]>('/api/v1/dialects'),
  examples: () => json<Example[]>('/api/v1/examples'),
}

/**
 * Analyse « au plus récent » : chaque appel annule le précédent et les réponses
 * devenues obsolètes sont ignorées (numéro de séquence).
 */
export function createLatestAnalyzer() {
  let seq = 0
  let controller: AbortController | null = null
  return async (sql: string, dialect: string): Promise<AnalyzeResponse | null> => {
    controller?.abort()
    controller = new AbortController()
    const mine = ++seq
    try {
      const res = await api.analyze(sql, dialect, controller.signal)
      return mine === seq ? res : null
    } catch (e) {
      if ((e as Error).name === 'AbortError' || mine !== seq) return null
      throw e
    }
  }
}
