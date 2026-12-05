<script setup lang="ts">
import type { ReadinessReport } from '../core/types'
import { grams, statusLabel, statusTone } from '../domain/weighing'

defineProps<{ report: ReadinessReport }>()
</script>

<template>
  <section class="panel readiness-panel" data-testid="readiness-panel">
    <div class="actions">
      <h2>签发核对</h2>
      <StatusPill :tone="report.ready ? 'good' : 'warn'">
        {{ report.ready ? '满足签发条件' : '暂不可签发' }}
      </StatusPill>
    </div>
    <p class="muted">
      目标 {{ report.target.toFixed(2) }}%，容差 ±{{ report.tolerance.toFixed(2) }} 个百分点，杯秤容量 {{ grams(report.capacity) }}。
      全组实配浓度达标且未超容才可签发；凭证按本次演算时的读数与实加水量导出。
    </p>
    <ul class="readiness-list">
      <li v-for="cup in report.cups" :key="cup.itemId" :data-status="cup.status">
        <div class="readiness-head">
          <strong>{{ cup.name }}</strong>
          <StatusPill :tone="statusTone(cup.status)">{{ statusLabel(cup.status) }}</StatusPill>
        </div>
        <small>第 {{ cup.attempt }} 次配冲 · 实加水 {{ grams(cup.addedWater) }} · 净重 {{ grams(cup.actualMass) }} · 实配 {{ cup.actualTds.toFixed(2) }}% · 差 {{ Math.abs(cup.diff).toFixed(2) }} 个百分点</small>
        <p>{{ cup.reason }}</p>
      </li>
    </ul>
  </section>
</template>
