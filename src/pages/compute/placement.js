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

// A single inventory for overview and inference. Keep logical shares out of
// physical memory and occupancy estimates.
export function capability(node, resource) {
  const cards = node.cards.filter(c => c.kind === resource.kind && !c.partition)
  const whole =
    !resource.partitioned &&
    !node.partitionedDevices &&
    !node.cards.some(c => c.kind === resource.kind && c.partition) &&
    !node.resources.some(r => r.kind === resource.kind && r.partitioned)
  const complete =
    whole && cards.length > 0 && cards.length === resource.allocatable
  const measured =
    complete &&
    cards.every(
      c =>
        Number.isFinite(c.memory_total_bytes) &&
        c.memory_total_bytes > 0 &&
        Number.isFinite(c.memory_used_bytes) &&
        c.memory_used_bytes >= 0 &&
        c.memory_used_bytes <= c.memory_total_bytes
    )
  const active = cards.filter(c => deviceState(c).active).length
  return {
    resource: resource.resource,
    kind: resource.kind,
    model: node.model || node.models,
    arch: node.arch,
    whole,
    complete,
    active,
    minMemory: measured
      ? Math.min(...cards.map(c => c.memory_total_bytes))
      : null,
    excess:
      complete &&
      Number.isSafeInteger(resource.allocated) &&
      resource.allocated >= 0
        ? Math.max(0, active - resource.allocated)
        : null,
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
  const profile =
    known && node.resources.length === 1
      ? capability(node, {
          ...rows[0],
          allocatable: row.total,
          allocated: row.allocated,
        })
      : null
  const excess = profile?.excess ?? null
  const fits = !!known && row.singlePodMax >= size && row.eligible >= size
  return {
    node,
    profile,
    cards,
    excess,
    fits,
    free: known ? row.eligible : null,
    fragments: known && (fits || row.eligible < size) ? row.eligible % size : 0,
    capped: known && row.eligible >= size && !fits ? row.eligible : 0,
  }
}
