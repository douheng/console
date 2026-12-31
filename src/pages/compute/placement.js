import { processCount } from './data'

export function deviceState(card) {
  const value = card.utilization
  const valid = Number.isFinite(value) && value >= 0 && value <= 100
  const active =
    processCount(card) > 0 ||
    (valid && value > 0) ||
    card.memory_used_bytes >= 1024 ** 3
  return {
    active,
    label: valid ? Math.round(value) + '%' : '—',
    level: !valid
      ? 'missing'
      : value === 0
      ? 'zero'
      : value < 50
      ? 'light'
      : value < 85
      ? 'medium'
      : 'heavy',
  }
}

// Never assemble a single Pod from different nodes or infer ownership from telemetry.
export function placement(node, size) {
  const rows = node.resources.filter(r => !r.partitioned)
  const row = rows.length === 1 && rows[0].capacityInfo
  const cards = node.cards.map(card => ({ ...card, ...deviceState(card) }))
  const known =
    row &&
    Number.isSafeInteger(row.eligible) &&
    row.eligible >= 0 &&
    Number.isSafeInteger(row.singlePodMax) &&
    row.singlePodMax >= 0
  const comparable =
    known &&
    node.resources.length === 1 &&
    Number.isSafeInteger(row.allocated) &&
    row.allocated >= 0 &&
    cards.length === row.total &&
    !node.partitionedDevices
  const excess = comparable
    ? Math.max(0, cards.filter(c => c.active).length - row.allocated)
    : null
  const fits = !!known && row.singlePodMax >= size && row.eligible >= size
  return {
    node,
    cards,
    excess,
    fits,
    free: known ? row.eligible : null,
    fragments: known && (fits || row.eligible < size) ? row.eligible % size : 0,
    capped: known && row.eligible >= size && !fits ? row.eligible : 0,
  }
}
