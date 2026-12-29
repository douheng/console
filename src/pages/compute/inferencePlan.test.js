import { plans, quickSpec, remainingCards } from './inferencePlan'

const gib = 2 ** 30
const cluster = [{ name: 'pool', enabled: true }]
function plan(used = 0, weight = 3, cap = 2, localNode) {
  const nodes = [
    {
      pool: 'pool',
      name: 'worker',
      state: '就绪',
      model: '4090',
      arch: 'amd64',
      resources: [
        {
          resource: 'nvidia.com/gpu',
          kind: 'GPU',
          allocated: 0,
          allocatable: 2,
          capacityInfo: { eligible: cap },
        },
      ],
      cards: [0, 1].map(() => ({
        kind: 'GPU',
        memory_total_bytes: 24 * gib,
        memory_used_bytes: used * gib,
        utilization: 0,
      })),
    },
  ]
  return plans(
    nodes,
    cluster,
    { status: { localNode, weightBytes: weight * gib } },
    { arch: 'amd64', device: 'gpu' }
  )[0]
}
test('quick deployment uses a fitting whole node, internal access and no overcommit', () => {
  expect(quickSpec(plan(0, 21), 'demo')).toMatchObject({
    cards: 2,
    parallel: 2,
    access: 'ClusterIP',
    model: 'demo',
    pool: 'pool',
  })
  expect(plan(0, 3, 2, 'other')).toBeUndefined()
  expect(plan(5).nodes).toEqual([])
  expect(plan(0, 21, 1).nodes).toEqual([])
  expect(plan(0, 3, 0).nodes).toEqual([])
})

test('950DT requires an explicit Ascend runtime and supports a local volume', () => {
  const node = {
    name: 'worker',
    pool: 'pool',
    model: 'Ascend950DT',
    arch: 'arm64',
    state: '就绪',
    resources: [
      {
        resource: 'huawei.com/npu',
        kind: 'NPU',
        allocated: 0,
        allocatable: 4,
        capacityInfo: { eligible: 4 },
      },
    ],
    cards: [1, 2, 3, 4].map(() => ({
      kind: 'NPU',
      memory_total_bytes: 96 * gib,
      memory_used_bytes: 0,
    })),
  }
  const model = {
    status: {
      weightBytes: 90 * gib,
      heads: 30,
      maxContext: 2048,
      localNode: 'worker',
    },
  }
  const gpu = { id: 'cuda', arch: 'arm64', device: 'gpu' }
  const npu = { id: 'ascend', arch: 'arm64', device: 'npu' }
  expect(plans([node], cluster, model, [gpu])[0].nodes).toEqual([])
  const p = plans([node], cluster, model, [gpu, npu])[0]
  expect(quickSpec(p, 'qwen')).toMatchObject({
    runtime: 'ascend',
    cards: 2,
    context: 2048,
    resource: 'huawei.com/npu',
  })
  model.status.heads = 31
  expect(plans([node], cluster, model, [npu])[0].nodes).toEqual([])
})

test('use the most restrictive global card quota without counting scoped quotas', () => {
  const q = (max, used) => ({
    status: {
      hard: { 'requests.nvidia.com/gpu': max },
      used: { 'requests.nvidia.com/gpu': used },
    },
  })
  expect(
    remainingCards(
      [
        q('6', '2'),
        q('3', '2'),
        { ...q('1', '1'), spec: { scopes: ['Terminating'] } },
      ],
      'nvidia.com/gpu'
    )
  ).toBe(1)
  expect(remainingCards([q('3', '3')], 'huawei.com/npu')).toBe(Infinity)
})
