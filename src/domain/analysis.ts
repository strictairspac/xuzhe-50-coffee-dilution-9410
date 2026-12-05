import type { Finding, Item, Parameters, Result } from '../core/types'

const epsilon = 1e-8
const grams = (value: number) => `${Number(value.toFixed(1))} g`

export function evaluate(items: Item[], p: Parameters): Result {
  const target = Number(p.target)
  const capacity = Number(p.capacity)
  const selected = items.filter(item => p.scope === '含实验留样' || item.values.status === '当班盲测')
  const plot: Result['plot'] = { title: '目标装杯量与杯秤容量', unit: 'g', variant: 'bars', marks: [] }
  if (!(target > 0 && capacity > 0 && Number.isFinite(target + capacity))) {
    return { headline: '请核对浓度和杯量', summary: '目标浓度和样杯可用容量必须大于零。', metrics: [], findings: [], plot }
  }

  const findings: Finding[] = []
  let waterToWeigh = 0
  let feasible = 0
  let under = 0
  let over = 0
  let invalid = 0
  let yieldTotal = 0
  for (const item of selected) {
    const dose = Number(item.values.dose)
    const mass = Number(item.values.beverage)
    const tds = Number(item.values.tds)
    const dissolved = mass * tds / 100
    if (!(Number.isFinite(dose + mass + tds) && dose > 0 && mass > 0 && tds >= 0 && tds <= 100 && dissolved <= dose)) {
      invalid++
      findings.push({ id: item.id, title: item.name, value: '读数需回查', detail: '确认粉重与杯中原液净重，并检查折射读数推得的固形物没有超过干粉。', tone: 'warn' })
      continue
    }
    const extraction = dissolved / dose * 100
    const finalMass = dissolved * 100 / target
    const needed = finalMass - mass
    const tooLow = needed < -epsilon
    const tooBig = finalMass > capacity + epsilon
    const attainable = !tooLow && !tooBig
    if (tooLow) under++
    if (tooBig) over++
    if (attainable) {
      feasible++
      waterToWeigh += Math.max(0, needed)
    }
    yieldTotal += extraction
    const preparation = tooLow ? `初始浓度仅 ${tds.toFixed(2)}%，低于目标，需要另冲。`
      : tooBig ? `目标样液净重 ${grams(finalMass)}，超过杯容量，换杯后再配。`
        : `兑水后杯中净重 ${grams(finalMass)}，目标浓度 ${target.toFixed(2)}%。`
    findings.push({
      id: item.id, title: item.name,
      value: tooLow ? '低于目标' : tooBig ? '需换杯' : `兑水 ${grams(Math.max(0, needed))}`,
      detail: `${preparation} 原杯固形物 ${grams(dissolved)}，萃取率 ${extraction.toFixed(2)}%。`,
      tone: attainable ? 'good' : 'warn',
    })
    plot.marks.push({ label: item.name, value: tooLow ? mass : finalMass, limit: capacity, group: tooLow ? '原液净重' : '预计装杯量' })
  }

  const usable = selected.length - invalid
  return {
    headline: !usable ? '等待有效的样杯读数' : under ? '有样杯无法通过兑水达标' : over ? '有样杯需改用大杯' : invalid ? '先补测无效样杯' : '各杯可统一目标浓度',
    summary: `目标为 ${target.toFixed(2)}%，仅汇总可在当前样杯称量的兑水量。按原杯读数计算萃取率，兑清水不改变固形物。`,
    metrics: [
      { label: '可配样杯', value: `${feasible} / ${selected.length}`, detail: `${under} 杯低于浓度目标，${over} 杯超容，${invalid} 杯无效` },
      { label: '合计称水', value: grams(waterToWeigh), detail: '仅统计可在当前用杯配好的样杯' },
      { label: '样杯平均萃取率', value: usable ? `${(yieldTotal / usable).toFixed(2)}%` : '—', detail: '有效样杯等权平均' },
    ],
    findings,
    plot,
  }
}
