import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { buildReadiness, emptyCup, ensureCup } from '../domain/weighing'
import { validateFields } from './validation'
import type { Item, Parameters, Role, State } from './types'

const MAX_WATER = 3000

export function createWorkspace() {
  let current: State = readState()
    ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator', weighing: {} }
  if (!current.weighing) current = { ...current, weighing: {} }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function requireOperator() {
    return current.role === 'operator' ? '' : '当前身份仅可查看称量记录。'
  }

  function findItem(itemId: string) {
    return current.items.find(item => item.id === itemId)
  }

  function checkGrams(grams: number) {
    if (!Number.isFinite(grams) || grams <= 0) return '实加水量必须是大于零的有效数值。'
    if (grams > MAX_WATER) return `单次注水量应至多为 ${MAX_WATER} g。`
    return ''
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({
        ...current,
        items: current.items.filter(item => item.id !== id),
        weighing: Object.fromEntries(Object.entries(current.weighing).filter(([itemId]) => itemId !== id)),
      })
    },
    // 逐杯登记实加水量：新增一条注水，重试时改/删旧条目即可，不会重复计水。
    registerWater(itemId: string, grams: number, note: string) {
      const denied = requireOperator()
      if (denied) return denied
      if (!findItem(itemId)) return '该样杯已经不存在。'
      const invalid = checkGrams(grams)
      if (invalid) return invalid
      const cup = ensureCup(current.weighing[itemId], itemId)
      const nextCup = {
        ...cup,
        entries: [...cup.entries, { id: crypto.randomUUID(), grams, at: new Date().toISOString(), note: note.trim() }],
      }
      return commit({ ...current, weighing: { ...current.weighing, [itemId]: nextCup } })
    },
    // 重试同一杯：直接修正已登记条目，合计水量由条目重算，不重复计水。
    updateWater(itemId: string, entryId: string, grams: number) {
      const denied = requireOperator()
      if (denied) return denied
      const invalid = checkGrams(grams)
      if (invalid) return invalid
      const cup = current.weighing[itemId]
      if (!cup?.entries.some(entry => entry.id === entryId)) return '这条注水记录已经不存在。'
      const nextCup = { ...cup, entries: cup.entries.map(entry => entry.id === entryId ? { ...entry, grams } : entry) }
      return commit({ ...current, weighing: { ...current.weighing, [itemId]: nextCup } })
    },
    removeWater(itemId: string, entryId: string) {
      const denied = requireOperator()
      if (denied) return denied
      const cup = current.weighing[itemId]
      if (!cup) return '这条注水记录已经不存在。'
      const nextCup = { ...cup, entries: cup.entries.filter(entry => entry.id !== entryId) }
      return commit({ ...current, weighing: { ...current.weighing, [itemId]: nextCup } })
    },
    // 过淡或超容的杯换杯重冲：重配从零计水，方案基线一并重置。
    restartCup(itemId: string) {
      const denied = requireOperator()
      if (denied) return denied
      if (!findItem(itemId)) return '该样杯已经不存在。'
      const previous = current.weighing[itemId]
      const nextCup = { ...emptyCup(itemId), attempt: (previous?.attempt ?? 0) + 1 }
      return commit({ ...current, weighing: { ...current.weighing, [itemId]: nextCup } })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const target = Number(parameters.target)
        const capacity = Number(parameters.capacity)
        // 以本次演算的读数和方案刷新称量基线；原液字段更新后旧方案在下次演算前保留并标记失效。
        const weighing = { ...current.weighing }
        for (const item of items) {
          const cup = ensureCup(weighing[item.id], item.id)
          weighing[item.id] = {
            ...cup,
            basis: { beverage: Number(item.values.beverage), tds: Number(item.values.tds), target, capacity },
          }
        }
        const run = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
          weighing: structuredClone(weighing),
          readiness: buildReadiness(items, weighing, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs], weighing })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const run = current.runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      // 全组实配浓度与目标相差不超过 0.01 个百分点且未超容才可签发。
      if (!run.readiness) return '这份演算缺少逐杯称量核对，请重新演算后再签发。'
      if (!run.readiness.ready) {
        const blocked = run.readiness.cups.filter(cup => cup.status !== 'ready')
        const detail = blocked.map(cup => `${cup.name}（${cup.reason}）`).join('；')
        return '全组尚未达到签发条件：' + detail
      }
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
