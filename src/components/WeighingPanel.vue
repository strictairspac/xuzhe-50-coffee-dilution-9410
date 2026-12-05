<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { Item, Parameters, WeighingState } from '../core/types'
import { buildReadiness, grams, statusLabel, statusTone, totalWater } from '../domain/weighing'
import { useWorkspace, workspace } from '../store'
import { rowTime } from '../core/workspace'

const props = defineProps<{ items: Item[]; parameters: Parameters }>()
const app = useWorkspace()
const feedback = ref('')
const drafts = reactive<Record<string, { grams: string; note: string }>>({})
const confirmReset = ref('')

const weighing = computed<WeighingState>(() => app.state.weighing)
const readiness = computed(() => buildReadiness(props.items, weighing.value, props.parameters))
const editable = computed(() => app.state.role === 'operator')

function draft(itemId: string) {
  if (!drafts[itemId]) drafts[itemId] = { grams: '', note: '' }
  return drafts[itemId]
}

function runAction(message: string) {
  feedback.value = message
}

function addWater(itemId: string) {
  const form = draft(itemId)
  const value = Number(form.grams)
  const error = workspace.registerWater(itemId, value, form.note)
  if (error) { feedback.value = error; return }
  feedback.value = ''
  form.grams = ''
  form.note = ''
}

function editWater(itemId: string, entryId: string, event: Event) {
  runAction(workspace.updateWater(itemId, entryId, Number((event.target as HTMLInputElement).value)))
}

function deleteWater(itemId: string, entryId: string) {
  confirmReset.value = ''
  runAction(workspace.removeWater(itemId, entryId))
}

function resetCup(itemId: string, name: string) {
  if (confirmReset.value !== itemId) {
    confirmReset.value = itemId
    feedback.value = `${name} 将换杯重冲并清空已登记水量，再次确认后执行。`
    return
  }
  confirmReset.value = ''
  runAction(workspace.restartCup(itemId))
}
</script>

<template>
  <section class="panel weighing-panel" data-testid="weighing-panel">
    <div class="actions">
      <h2>逐杯称量登记</h2>
      <StatusPill :tone="readiness.ready ? 'good' : 'warn'">
        {{ readiness.ready ? '全组可签发' : `${readiness.cups.filter(cup => cup.status === 'ready').length} / ${readiness.cups.length} 杯达标` }}
      </StatusPill>
    </div>
    <p class="muted">按修正后的原液读数逐杯登记实加水量；重试直接修改或删除注水条目，合计由条目重算，不重复计水。换杯重冲则从零计水。</p>
    <p v-if="!items.length" class="empty">请先在上方选择至少一条样杯并演算。</p>
    <div v-else class="cup-list">
      <article v-for="cup in readiness.cups" :key="cup.itemId" class="cup-card" :data-status="cup.status">
        <header class="cup-head">
          <div>
            <h3>{{ cup.name }}</h3>
            <small>第 {{ cup.attempt }} 次配冲 · 已实加水 {{ grams(cup.addedWater) }}</small>
          </div>
          <StatusPill :tone="statusTone(cup.status)">{{ statusLabel(cup.status) }}</StatusPill>
        </header>

        <p v-if="cup.stale" class="cup-stale" role="alert">原液字段已更新，演算时的旧称水方案失效：已倒的水仍保留在下方，按修正读数与实加水量重算，重新演算后刷新方案。</p>
        <p class="cup-reason" :class="{ muted: cup.status === 'ready' }">{{ cup.reason }}</p>

        <dl class="cup-metrics">
          <div><dt>计划兑水量</dt><dd>{{ grams(cup.plannedWater) }}</dd></div>
          <div><dt>当前净重</dt><dd :class="{ over: cup.status === 'over' }">{{ grams(cup.actualMass) }} / {{ grams(cup.capacity) }}</dd></div>
          <div><dt>实配浓度</dt><dd>{{ cup.actualTds.toFixed(2) }}%<small>差 {{ Math.abs(cup.diff).toFixed(2) }} 个百分点</small></dd></div>
        </dl>

        <ul v-if="weighing[cup.itemId]?.entries.length" class="water-entries">
          <li v-for="entry in weighing[cup.itemId].entries" :key="entry.id">
            <label class="entry-water"><span>实加水 g</span>
              <input type="number" min="0.1" step="0.1" :value="entry.grams" :disabled="!editable"
                @change="editWater(cup.itemId, entry.id, $event)" />
            </label>
            <div class="entry-meta"><small>{{ rowTime(entry.at) }}</small><small v-if="entry.note">{{ entry.note }}</small></div>
            <AppButton class="small-button" :disabled="!editable" @click="deleteWater(cup.itemId, entry.id)">删除</AppButton>
          </li>
        </ul>
        <p v-else class="muted entry-empty">尚未登记注水，可先补记已经倒入杯中的水。</p>

        <form v-if="editable" class="entry-add" novalidate @submit.prevent="addWater(cup.itemId)">
          <label class="field"><span>本次实加水 g</span>
            <input v-model="draft(cup.itemId).grams" type="number" min="0.1" max="3000" step="0.1" placeholder="如 32.5" />
          </label>
          <label class="field entry-note"><span>备注</span>
            <input v-model="draft(cup.itemId).note" type="text" placeholder="可选" />
          </label>
          <AppButton primary type="submit">登记加水</AppButton>
        </form>

        <div class="cup-actions">
          <AppButton class="small-button" :disabled="!editable"
            @click="resetCup(cup.itemId, cup.name)">
            {{ confirmReset === cup.itemId ? '确认换杯重冲' : '换杯重冲（从零计水）' }}
          </AppButton>
          <small v-if="totalWater(weighing[cup.itemId]) > 0">重冲将清空本杯 {{ grams(totalWater(weighing[cup.itemId])) }} 已登记水量，其余杯接着称。</small>
        </div>
      </article>
    </div>
    <p v-if="feedback" class="feedback" role="alert">{{ feedback }}</p>
  </section>
</template>
