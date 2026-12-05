import assert from 'node:assert/strict'
import { assessCup, buildReadiness, TOLERANCE } from '/workspace/src/domain/weighing.ts'
import type { CupWeighing, Item, Parameters } from '/workspace/src/core/types.ts'

const item = (overrides = {}): Item => ({
  id: 'CF01', name: '折纸滤杯 · 匀速绕圈', group: 'A 组',
  values: { dose: 17, beverage: 243, tds: 1.42, status: '当班盲测' }, note: '', ...overrides,
})
const params: Parameters = { target: 1.1, capacity: 330, scope: '当班盲测' }
const cup = (part: Partial<CupWeighing>): CupWeighing => ({ itemId: 'CF01', attempt: 1, entries: [], ...part })
const entry = (grams: number, id: string) => ({ id, grams, at: '2026-12-05T05:00:00.000Z', note: '' })

// 1. 计划兑水量：固形物 243*1.42% = 3.4506g，目标总质量 3.4506/1.1% = 313.6909g，需水 ≈ 70.69g
let r = assessCup(item(), cup({}), 1.1, 330)
assert.equal(r.status, 'off', '未加水时应提示继续称水')
assert.ok(Math.abs(r.plannedWater - 70.6909) < 1e-3, '计划兑水量计算错误')
assert.equal(r.addedWater, 0)

// 2. 按计划量加水后：实配浓度应等于目标，状态可签发
r = assessCup(item(), cup({ entries: [entry(70.69, 'e1')] }), 1.1, 330)
assert.equal(r.status, 'ready')
assert.ok(Math.abs(r.actualTds - 1.1) < 0.0005)
assert.ok(Math.abs(r.diff) <= TOLERANCE)

// 3. 重试不重复计水：把条目从 70.69 改成 35.0（模拟登记错后改条目），合计应为 35 而非 105.69
const edited = cup({ entries: [{ ...entry(35, 'e1') }] })
r = assessCup(item(), edited, 1.1, 330)
assert.equal(r.addedWater, 35, '修改条目不应重复计水')
assert.equal(r.actualMass, 278)

// 多条目求和
r = assessCup(item(), cup({ entries: [entry(30, 'e1'), entry(40.69, 'e2')] }), 1.1, 330)
assert.equal(r.addedWater, 70.69)

// 4. 原液读数抄错后修正（tds 1.42 -> 1.30），已倒的水保留，按修正读数重算
//    固形物 = 243*1.30% = 3.159；若已倒 70.69g 水，总重 313.69，实配 = 3.159/313.69 = 1.0071%（偏淡）
const corrected = item({ values: { dose: 17, beverage: 243, tds: 1.3, status: '当班盲测' } })
const basis = { beverage: 243, tds: 1.42, target: 1.1, capacity: 330 }
r = assessCup(corrected, cup({ entries: [entry(70.69, 'e1')], basis }), 1.1, 330)
assert.equal(r.stale, true, '原液字段更新后旧称水方案应标记失效')
assert.equal(r.addedWater, 70.69, '已倒的水仍保留并参与重算')
assert.ok(r.actualTds < 1.1 && r.status === 'off', '修正后偏淡应提示继续调整')
// 修正后的计划水量：3.159/1.1% - 243 = 287.1818 - 243 = 44.18g
assert.ok(Math.abs(r.plannedWater - 44.1818) < 1e-3)
// 重新演算（basis 刷新）后 stale 清除
const freshBasis = { beverage: 243, tds: 1.3, target: 1.1, capacity: 330 }
r = assessCup(corrected, cup({ entries: [entry(70.69, 'e1')], basis: freshBasis }), 1.1, 330)
assert.equal(r.stale, false)

// 5. 过淡（原液低于目标）：tds 0.95 < 1.1，无论加多少水都无法提浓
const weak = item({ values: { dose: 17, beverage: 240, tds: 0.95, status: '当班盲测' } })
r = assessCup(weak, cup({ entries: [] }), 1.1, 330)
assert.equal(r.status, 'weak')

// 6. 超容：小杯 265g，目标 1.1，固形物 3.4506 -> 目标总重 313.69 > 265
r = assessCup(item(), cup({}), 1.1, 265)
assert.equal(r.status, 'over')
// 实倒后净重超容也算 over
r = assessCup(item(), cup({ entries: [entry(100, 'e1')] }), 1.1, 330)
assert.equal(r.status, 'over')
assert.ok(r.actualMass > r.capacity)

// 7. 换杯重冲：attempt+1、entries 清空，从零计水（在 state 层实现，这里验证重算口径）
const restarted = cup({ attempt: 2, entries: [] })
r = assessCup(item(), restarted, 1.1, 330)
assert.equal(r.attempt, 2)
assert.equal(r.addedWater, 0)
assert.equal(r.status, 'off')

// 8. 无效读数（固形物超过干粉）
const bad = item({ values: { dose: 2, beverage: 243, tds: 1.42, status: '当班盲测' } })
r = assessCup(bad, cup({}), 1.1, 330)
assert.equal(r.status, 'invalid')

// 9. 签发门槛：全组达标才 ready；有一杯不达标则整组不可签发
const goodCup = assessCup(item({ id: 'A' }), cup({ itemId: 'A', entries: [entry(70.69, 'e')] }), 1.1, 330)
const weakCup = assessCup(
  item({ id: 'B', values: { dose: 17, beverage: 240, tds: 0.95, status: '当班盲测' } }),
  cup({ itemId: 'B' }), 1.1, 330)
const report = buildReadiness(
  [item({ id: 'A' }), item({ id: 'B', values: { dose: 17, beverage: 240, tds: 0.95, status: '当班盲测' } })],
  { A: cup({ itemId: 'A', entries: [entry(70.69, 'e')] }), B: cup({ itemId: 'B' }) },
  params)
assert.equal(report.cups.length, 2)
assert.equal(report.ready, false)
assert.equal(goodCup.status, 'ready')
assert.equal(weakCup.status, 'weak')
const allReady = buildReadiness([item({ id: 'A' })], { A: cup({ itemId: 'A', entries: [entry(70.69, 'e')] }) }, params)
assert.equal(allReady.ready, true)

// 10. 容差边界：偏差恰好 0.01 个百分点可签发，0.011 不可
//  目标 1.1，构造实配 1.11：固形物 3.4506，总重 = 3.4506/1.11% = 310.8649，水 = 310.8649-243 = 67.8649
const edgeWater = 3.4506 * 100 / 1.11 - 243
r = assessCup(item(), cup({ entries: [entry(Number(edgeWater.toFixed(4)), 'e')] }), 1.1, 330)
assert.ok(Math.abs(Math.abs(r.diff) - 0.01) < 1e-6)
assert.equal(r.status, 'ready', '0.01 个百分点边界内应可签发')
const overWater = 3.4506 * 100 / 1.111 - 243
r = assessCup(item(), cup({ entries: [entry(Number(overWater.toFixed(4)), 'e')] }), 1.1, 330)
assert.ok(Math.abs(r.diff) > TOLERANCE)
assert.equal(r.status, 'off')

console.log('全部断言通过：修正读数重算、已倒水补记、重试不重复计水、换杯从零计水、容差签发门槛均符合要求。')
