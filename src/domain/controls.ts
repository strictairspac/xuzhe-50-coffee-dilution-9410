import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {"key": "target", "label": "目标浓度", "type": "number", "unit": "%", "min": 0.01, "max": 20, "step": 0.01},
  {"key": "capacity", "label": "样杯可用容量", "type": "number", "unit": "g", "min": 1, "max": 3000, "step": 0.1},
  {"key": "scope", "label": "本次样杯", "type": "select", "options": ["当班盲测", "含实验留样"]},
]

export const scenarios: Scenario[] = [
  {"name": "温饮盲测", "description": "统一至 1.10% 浓度，盲测用杯最大 330 g。", "values": {"target": 1.1, "capacity": 330, "scope": "当班盲测"}},
  {"name": "高浓对照", "description": "提高目标读数到 1.40%，观察哪些样杯无法靠稀释达到。", "values": {"target": 1.4, "capacity": 330, "scope": "当班盲测"}},
  {"name": "小杯留样并入", "description": "保留实验样，换成 265 g 小杯检查装杯限制。", "values": {"target": 1.1, "capacity": 265, "scope": "含实验留样"}},
]
