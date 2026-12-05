import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)

// --- 最小浏览器环境垫片 ---
const memory = new Map<string, string>()
globalThis.localStorage = {
  getItem: (key: string) => memory.has(key) ? memory.get(key)! : null,
  setItem: (key: string, value: string) => { memory.set(key, String(value)) },
  removeItem: (key: string) => { memory.delete(key) },
  clear: () => memory.clear(),
  key: () => null,
  length: 0,
} as Storage
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto
if (!crypto.randomUUID) crypto.randomUUID = () => require('node:crypto').randomUUID()

const { workspace, createWorkspace } = await import('/workspace/src/core/state.ts')
const { seedRecords } = await import('/workspace/src/domain/records.ts')

// 用全新工作区，避免与其他测试共享单例状态
const store = createWorkspace()
const find = (id: string) => store.state().items.find(item => item.id === id)!
const params = { target: 1.1, capacity: 330, scope: '当班盲测' }
const selected = store.state().items.filter(i => i.values.status === '当班盲测').map(i => i.id)

// 访客不能演算
store.role('reader')
assert.ok(store.run(params, '温饮盲测', selected).includes('访客'))
// 录入员可演算
store.role('operator')
assert.equal(store.run(params, '温饮盲测', selected), '')
const runId = store.state().runs[0].id
assert.ok(store.state().runs[0].readiness, '演算应生成签发核对报告')
assert.equal(store.state().runs[0].readiness!.ready, false, '尚未称水，不可签发')

// 逐杯登记实加水量（以 CF01 为例：计划水 ≈ 70.69g）
const cup01 = 'CF01'
assert.equal(store.registerWater(cup01, 30, '先倒一半'), '')
assert.equal(store.registerWater(cup01, 40.69, ''), '')
let state = store.state()
assert.equal(state.weighing[cup01].entries.length, 2)
assert.equal(Math.round(state.weighing[cup01].entries.reduce((s, e) => s + e.grams, 0) * 100) / 100, 70.69)

// 重试修改条目不重复计水
const entryId = state.weighing[cup01].entries[0].id
assert.equal(store.updateWater(cup01, entryId, 35), '')
state = store.state()
assert.equal(state.weighing[cup01].entries.length, 2, '改条目不应新增记录')
assert.equal(Math.round(state.weighing[cup01].entries.reduce((s, e) => s + e.grams, 0) * 100) / 100, 75.69)
// 非法水量被拒
assert.ok(store.registerWater(cup01, -5, '').includes('大于零'))
assert.ok(store.registerWater('NOPE', 10, '').includes('不存在'))

// 复核员不能登记
store.role('reviewer')
assert.ok(store.registerWater(cup01, 10, '').includes('仅可查看'))
// 未达标不能签发
const signError = store.sign(runId, '交接说明')
assert.ok(signError.includes('尚未达到签发条件'), signError)

// 回到录入员，修正 CF01 的原液读数（模拟抄错：1.42 -> 1.30），已倒水保留
store.role('operator')
const edited = { ...find(cup01), values: { ...find(cup01).values, tds: 1.3 } }
assert.equal(store.save(edited), '')
// 旧演算的快照读数仍是 1.42（凭证按签发时的读数导出，不可被后续编辑污染）
const frozen = store.state().runs.find(r => r.id === runId)!
const frozenCup = frozen.weighing[cup01]
assert.equal(frozenCup.basis!.tds, 1.42, '历史演算快照必须冻结')
assert.equal(frozen.inputs.length, selected.length)

// 重新演算：刷新基线、重新核对
assert.equal(store.run(params, '温饮盲测', selected), '')
const newRun = store.state().runs[0]
assert.equal(newRun.readiness!.cups.find(c => c.itemId === cup01)!.stale, false, '重新演算后失效标记应清除')
// 已倒的 75.69g 水仍在
assert.equal(newRun.weighing[cup01].entries.reduce((s, e) => s + e.grams, 0), 75.69)

// 让全部当班杯恰好达标：按每杯计划水量覆盖登记
for (const item of store.state().items.filter(i => i.values.status === '当班盲测')) {
  const cupReport = newRun.readiness!.cups.find(c => c.itemId === item.id)!
  if (cupReport.status === 'weak') continue // 演练数据里没有低于目标的当班杯
  // 清空旧条目（删除全部），再按计划量登记一条
  for (const entry of [...store.state().weighing[item.id].entries]) {
    assert.equal(store.removeWater(item.id, entry.id), '')
  }
  assert.equal(store.registerWater(item.id, Number(cupReport.plannedWater.toFixed(2)), '按修正方案'), '')
}
assert.equal(store.run(params, '温饮盲测', selected), '')
const finalRun = store.state().runs[0]
assert.equal(finalRun.readiness!.ready, true, '全组达标后应允许签发')
for (const cup of finalRun.readiness!.cups) {
  assert.equal(cup.status, 'ready', `${cup.name} 应达标：${cup.reason}`)
  assert.ok(cup.actualMass <= cup.capacity + 1e-9)
  assert.ok(Math.abs(cup.diff) <= 0.01 + 1e-9)
}

// 换杯重冲：attempt+1、水量清零，其余杯不受影响
const otherId = selected.find(id => id !== cup01)!
const otherWaterBefore = store.state().weighing[otherId].entries.reduce((s, e) => s + e.grams, 0)
assert.equal(store.restartCup(cup01), '')
const restarted = store.state().weighing[cup01]
assert.equal(restarted.attempt, 2)
assert.equal(restarted.entries.length, 0)
assert.equal(store.state().weighing[otherId].entries.reduce((s, e) => s + e.grams, 0), otherWaterBefore, '其余杯接着称，不受影响')

// 复核员签发全组达标的演算（先重跑一次，CF01 清零后需要重新处理）
for (const item of store.state().items.filter(i => i.values.status === '当班盲测')) {
  const report = store.state().runs[0].readiness!.cups.find(c => c.itemId === item.id)!
  if (store.state().weighing[item.id].entries.length === 0) {
    assert.equal(store.registerWater(item.id, Number(report.plannedWater.toFixed(2)), '重冲后称量'), '')
  }
}
assert.equal(store.run(params, '温饮盲测', selected), '')
const readyRun = store.state().runs[0]
assert.equal(readyRun.readiness!.ready, true)
store.role('reviewer')
assert.equal(store.sign(readyRun.id, '全组达标，留档盲测。'), '')
assert.ok(store.state().handoffs.some(h => h.runId === readyRun.id))
// 重复签发被拒
assert.ok(store.sign(readyRun.id, '再签一次').includes('已签发'))
// 录入员不能签发
store.role('operator')
assert.ok(store.sign(store.state().runs[1].id, 'x').includes('复核员'))

// 持久化：刷新页面（重建工作区）后状态仍在
const reloaded = createWorkspace()
assert.equal(reloaded.state().weighing[cup01].attempt, 2)
assert.ok(reloaded.state().handoffs.length >= 1)
assert.ok(reloaded.state().runs[0].readiness, '刷新后签发核对报告应随快照保留')

// 旧版无 weighing 字段的存储也能兼容
memory.clear()
const { readState, writeState } = await import('/workspace/src/core/storage.ts')
const legacy = { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator' }
writeState(legacy as never)
const normalized = readState()!
assert.deepEqual(normalized.weighing, {}, '旧状态应补出空 weighing')

console.log('集成测试通过：称量登记/重试不重复计水/读数修正冻结与重算/换杯重冲/签发门槛/持久化与旧数据兼容。')
