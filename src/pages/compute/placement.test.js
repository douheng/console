import { placement, deviceState, capability } from './placement'

function node(eligible, singlePodMax = eligible) {
  return {
    cards: [{ utilization: 0 }, { process_count: 1 }],
    resources: [
      { capacityInfo: { eligible, singlePodMax, allocated: 0, total: 2 } },
    ],
  }
}

test('placement separates per-node remainders and policy caps', () => {
  expect(placement(node(7), 4)).toMatchObject({
    fits: true,
    fragments: 3,
    capped: 0,
  })
  expect(placement(node(7, 2), 4)).toMatchObject({
    fits: false,
    fragments: 0,
    capped: 7,
  })
  expect(placement(node(2), 4)).toMatchObject({ fits: false, fragments: 2 })
  expect(placement(node(0), 1).free).toBe(0)
})

test('incomplete or shared rows cannot prove excess activity', () => {
  const n = node(2)
  expect(placement(n, 1).excess).toBe(1)
  expect(placement({ ...n, cards: n.cards.slice(1) }, 1).excess).toBeNull()
  expect(placement({ ...n, partitionedDevices: true }, 1).excess).toBeNull()
  expect(placement({ ...n, resources: [{}] }, 1).free).toBeNull()
  n.resources[0].partitioned = true
  expect(placement(n, 1)).toMatchObject({
    free: null,
    excess: null,
    fits: false,
  })
})

test('missing telemetry differs from zero and memory activity', () => {
  expect(deviceState({}).label).toBe('—')
  expect(deviceState({ utilization: 0 }).label).toBe('0%')
  expect(deviceState({ utilization: 101 }).active).toBe(false)
  expect(deviceState({ memory_used_bytes: 2 ** 30 }).active).toBe(true)
})

test('whole-card profile requires matching vendor telemetry and valid memory pairs', () => {
  const r = {
    kind: 'NPU',
    resource: 'huawei.com/npu',
    allocatable: 1,
    allocated: 0,
  }
  const n = {
    resources: [r],
    cards: [
      { kind: 'GPU' },
      {
        kind: 'NPU',
        memory_total_bytes: 80,
        memory_used_bytes: 2,
        process_count: 2,
      },
    ],
  }
  expect(capability(n, r)).toMatchObject({
    minMemory: 80,
    excess: 1,
    complete: true,
  })
  n.cards[1].memory_used_bytes = 81
  expect(capability(n, r).minMemory).toBeNull()
  n.cards[1].partition = true
  expect(capability(n, r)).toMatchObject({
    whole: false,
    minMemory: null,
    excess: null,
  })
})
