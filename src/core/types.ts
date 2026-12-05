export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'

// 逐杯实加水量登记：每次注水一条，重试修改即改/删条目，不重复计水。
export type WaterEntry = { id: string; grams: number; at: string; note: string }
// 单杯称量状态。换杯重冲时 attempt 加一、entries 清空，重配从零计水。
export type CupWeighing = {
  itemId: string
  attempt: number
  entries: WaterEntry[]
  // 最近一次演算时该杯的原液参数快照；原液字段更新后旧称水方案即标记失效。
  basis?: { beverage: number; tds: number; target: number; capacity: number }
}
export type WeighingState = Record<string, CupWeighing>

export type CupStatus = 'ready' | 'invalid' | 'weak' | 'over' | 'off'

export type CupReadiness = {
  itemId: string
  name: string
  attempt: number
  status: CupStatus
  dissolved: number
  addedWater: number
  actualMass: number
  actualTds: number
  target: number
  diff: number
  capacity: number
  plannedWater: number
  stale: boolean
  reason: string
}

export type ReadinessReport = {
  at: string
  target: number
  capacity: number
  tolerance: number
  ready: boolean
  cups: CupReadiness[]
}

export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  inputs: string[]
  result: Result
  // 演算瞬间的逐杯称量快照与签发核对结论，凭证按签发时的读数和水量导出。
  weighing: WeighingState
  readiness?: ReadinessReport
}
export type Handoff = { runId: string; at: string; note: string }
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role; weighing: WeighingState }
