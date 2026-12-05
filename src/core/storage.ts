import { meta } from './workspace'
import type { State, WeighingState } from './types'

const key = meta.slug + ':workspace:v1'

function normalizeWeighing(value: unknown): WeighingState {
  if (!value || typeof value !== 'object') return {}
  const next: WeighingState = {}
  for (const [itemId, cup] of Object.entries(value as Record<string, unknown>)) {
    if (!cup || typeof cup !== 'object') continue
    const record = cup as Record<string, unknown>
    const entries = Array.isArray(record.entries) ? record.entries : []
    next[itemId] = {
      itemId,
      attempt: Number(record.attempt) > 0 ? Number(record.attempt) : 1,
      entries: entries
        .filter(entry => entry && typeof entry === 'object')
        .map((entry: Record<string, unknown>) => ({
          id: String(entry.id ?? crypto.randomUUID()),
          grams: Number(entry.grams) || 0,
          at: String(entry.at ?? new Date().toISOString()),
          note: String(entry.note ?? ''),
        }))
        .filter(entry => entry.grams > 0),
      basis: record.basis && typeof record.basis === 'object'
        ? (record.basis as CupWeighingBasis)
        : undefined,
    }
  }
  return next
}

type CupWeighingBasis = { beverage: number; tds: number; target: number; capacity: number }

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    return { ...data, weighing: normalizeWeighing(data.weighing) }
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
