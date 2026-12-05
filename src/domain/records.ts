import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {"key": "dose", "label": "研磨粉重", "type": "number", "unit": "g", "min": 1, "max": 100, "step": 0.1},
  {"key": "beverage", "label": "原液净重", "type": "number", "unit": "g", "min": 1, "max": 1500, "step": 0.1},
  {"key": "tds", "label": "原液折射读数", "type": "number", "unit": "%", "min": 0, "max": 20, "step": 0.01},
  {"key": "status", "label": "杯样用途", "type": "select", "options": ["当班盲测", "实验留样"]},
]

export const seedRecords: Item[] = [
  {"id": "CF01", "name": "折纸滤杯 · 匀速绕圈", "group": "A 组", "values": {"dose": 17, "beverage": 243, "tds": 1.42, "status": "当班盲测"}, "note": "蒸馏水清零后读取，液面静置约 30 秒。"},
  {"id": "CF02", "name": "锥形滤杯 · 两次注入", "group": "A 组", "values": {"dose": 17, "beverage": 246, "tds": 1.31, "status": "当班盲测"}, "note": "比对低水位与高水位停留时长。"},
  {"id": "CF03", "name": "平底滤杯 · 五段注入", "group": "B 组", "values": {"dose": 17, "beverage": 236, "tds": 1.37, "status": "当班盲测"}, "note": "使用同一批浅烘豆，冷却后读数。"},
  {"id": "CF04", "name": "折纸滤杯 · 中心细流", "group": "B 组", "values": {"dose": 17, "beverage": 252, "tds": 1.28, "status": "当班盲测"}, "note": "中心水位较低，读数来自杯中部液样。"},
  {"id": "CF05", "name": "冰桶前热液留杯", "group": "留样", "values": {"dose": 18, "beverage": 220, "tds": 1.59, "status": "实验留样"}, "note": "独立冰镇对照片，不占盲测容量。"},
  {"id": "CF06", "name": "低浓度兑杯预样", "group": "留样", "values": {"dose": 16, "beverage": 240, "tds": 1.19, "status": "实验留样"}, "note": "用于演练低于目标时的重冲标记。"},
]
