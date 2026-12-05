import type { CupReadiness, CupWeighing, Item, Parameters, ReadinessReport, WeighingState } from '../core/types'

// 签发容差：实配浓度与目标相差不超过 0.01 个百分点。
export const TOLERANCE = 0.01
const epsilon = 1e-9

export function grams(value: number) {
  return `${Number(value.toFixed(1))} g`
}

export function emptyCup(itemId: string): CupWeighing {
  return { itemId, attempt: 1, entries: [] }
}

function isCup(value: WeighingState | CupWeighing | undefined): value is CupWeighing {
  return !!value && 'itemId' in value && 'entries' in value
}

export function ensureCup(weighing: WeighingState | CupWeighing | undefined, itemId: string): CupWeighing {
  if (isCup(weighing)) return weighing
  return weighing?.[itemId] ?? emptyCup(itemId)
}

// 实加水量始终由条目求和：重试改条目而不是再记一笔，因此不会重复计水。
export function totalWater(cup: CupWeighing | undefined): number {
  return (cup?.entries ?? []).reduce((sum, entry) => sum + entry.grams, 0)
}

type ValidCup = { ok: boolean; dose: number; mass: number; tds: number; dissolved: number }

function readItem(item: Item): ValidCup {
  const dose = Number(item.values.dose)
  const mass = Number(item.values.beverage)
  const tds = Number(item.values.tds)
  const dissolved = mass * tds / 100
  const ok = Number.isFinite(dose + mass + tds) && dose > 0 && mass > 0
    && tds >= 0 && tds <= 100 && dissolved <= dose
  return { ok, dose, mass, tds, dissolved: ok ? dissolved : 0 }
}

// 演算时记录原液参数与方案基线；原液字段或方案更新后，旧称水方案即失效。
export function isStale(cup: CupWeighing | undefined, item: Item, target: number, capacity: number): boolean {
  if (!cup?.basis) return false
  return cup.basis.beverage !== Number(item.values.beverage)
    || cup.basis.tds !== Number(item.values.tds)
    || cup.basis.target !== target
    || cup.basis.capacity !== capacity
}

export function assessCup(item: Item, cup: CupWeighing | undefined, target: number, capacity: number): CupReadiness {
  const data = readItem(item)
  const attempt = cup?.attempt ?? 1
  const addedWater = totalWater(cup)
  const actualMass = data.ok ? data.mass + addedWater : addedWater
  const actualTds = data.ok && actualMass > 0 ? data.dissolved * 100 / actualMass : 0
  const plannedWater = data.ok && target > 0 ? Math.max(0, data.dissolved * 100 / target - data.mass) : 0
  const diff = actualTds - target
  const stale = isStale(cup, item, target, capacity)
  const base = {
    itemId: item.id, name: item.name, attempt, addedWater, dissolved: data.dissolved,
    actualMass, actualTds, target, diff, capacity, plannedWater, stale,
  }

  if (!data.ok) {
    return { ...base, status: 'invalid', reason: '粉重、原液净重或折射读数需回查，确认固形物没有超过干粉。' }
  }
  // 原液浓度本身低于目标：兑水只会更淡，只能换杯重冲。
  if (data.tds < target - epsilon) {
    return {
      ...base, status: 'weak',
      reason: `原液读数 ${data.tds.toFixed(2)}% 低于目标 ${target.toFixed(2)}%，兑水无法提浓，请换杯重冲。`,
    }
  }
  // 达标所需总净重已经超过杯秤容量：即使还没倒水也无法在当前杯中配成。
  const requiredMass = data.dissolved * 100 / target
  if (requiredMass > capacity + epsilon) {
    return {
      ...base, status: 'over',
      reason: `达标需净重 ${grams(requiredMass)}，超过杯秤容量 ${grams(capacity)}，请换杯重冲，重配从零计水。`,
    }
  }
  if (actualMass > capacity + epsilon) {
    return {
      ...base, status: 'over',
      reason: `当前净重 ${grams(actualMass)} 超过杯秤容量 ${grams(capacity)}，请换杯重冲，重配从零计水。`,
    }
  }
  if (Math.abs(diff) > TOLERANCE + epsilon) {
    return {
      ...base, status: 'off',
      reason: `实配浓度 ${actualTds.toFixed(2)}%，与目标相差 ${Math.abs(diff).toFixed(2)} 个百分点，请按修正读数继续逐杯称水。`,
    }
  }
  return {
    ...base, status: 'ready',
    reason: `实配浓度 ${actualTds.toFixed(2)}%，与目标相差 ${Math.abs(diff).toFixed(2)} 个百分点，净重未超容。`,
  }
}

export function buildReadiness(items: Item[], weighing: WeighingState, parameters: Parameters): ReadinessReport {
  const target = Number(parameters.target)
  const capacity = Number(parameters.capacity)
  const cups = items.map(item => assessCup(item, weighing[item.id], target, capacity))
  return {
    at: new Date().toISOString(),
    target,
    capacity,
    tolerance: TOLERANCE,
    ready: cups.length > 0 && cups.every(cup => cup.status === 'ready'),
    cups,
  }
}

export function statusLabel(status: CupReadiness['status']): string {
  return { ready: '可签发', invalid: '读数需回查', weak: '过淡换杯', over: '超容换杯', off: '继续称水' }[status]
}

export function statusTone(status: CupReadiness['status']): 'good' | 'warn' | 'neutral' {
  return status === 'ready' ? 'good' : status === 'off' ? 'neutral' : 'warn'
}
