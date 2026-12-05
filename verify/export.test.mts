import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const memory = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => memory.has(k) ? memory.get(k)! : null,
  setItem: (k: string, v: string) => memory.set(k, String(v)),
  removeItem: (k: string) => memory.delete(k), clear: () => memory.clear(), key: () => null, length: 0,
} as Storage
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto
if (!crypto.randomUUID) crypto.randomUUID = () => require('node:crypto').randomUUID()

const { createWorkspace } = await import('/workspace/src/core/state.ts')
const store = createWorkspace()
const selected = store.state().items.filter(i => i.values.status === '当班盲测').map(i => i.id)
const params = { target: 1.1, capacity: 330, scope: '当班盲测' }
store.run(params, '温饮盲测', selected)
store.registerWater('CF01', 70.69, '首注')
store.run(params, '温饮盲测', selected)
const runAtSign = store.state().runs[0]

// 模拟 exportHandoff 的序列化内容（不触发 DOM 下载）
const payload = JSON.stringify({ run: runAtSign, handoff: null }, null, 2)
const parsed = JSON.parse(payload)
assert.ok(parsed.run.weighing.CF01, '凭证必须包含逐杯称量快照')
assert.equal(parsed.run.weighing.CF01.entries[0].grams, 70.69)
assert.equal(parsed.run.weighing.CF01.basis.tds, 1.42)
assert.ok(parsed.run.readiness.cups.length === selected.length)
assert.equal(parsed.run.readiness.tolerance, 0.01)

// 签发后再改读数，已导出/历史快照不受影响
const target = store.state().items.find(i => i.id === 'CF01')!
store.save({ ...target, values: { ...target.values, tds: 1.2 } })
const still = JSON.parse(JSON.stringify(store.state().runs.find(r => r.id === runAtSign.id)!))
assert.equal(still.weighing.CF01.basis.tds, 1.42, '旧凭证读数保持签发时的值')
assert.equal(still.readiness.cups.find((c: any) => c.itemId === 'CF01').target, 1.1)
console.log('凭证快照测试通过：导出 JSON 冻结签发时的读数、实加水量与核对结论。')
