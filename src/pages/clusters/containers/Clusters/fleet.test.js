import { capacity, resourcePath, endpoint, normalize, list } from './fleet'

const m = { mode: 'native', name: 'host', uid: 'bare' }
test('member routes use registry identity', () => {
  expect(endpoint(m, 'nodes')).toContain('/bare/resources')
  expect(endpoint({ name: 'host' }, 'pods', 'test')).toBe(
    'api/clusters/host/v1/namespaces/test/pods'
  )
  expect(endpoint({ name: 'host' }, 'deployments')).toBe(
    'apis/clusters/host/apps/v1/deployments'
  )
})
test('readiness comes from observed status', () => {
  expect(
    normalize(
      {
        metadata: { name: 'app', generation: 2 },
        spec: { replicas: 1 },
        status: { readyReplicas: 1, observedGeneration: 1 },
      },
      'deployments'
    ).status
  ).toBe('Progressing')
})
test('native pagination retains scope', async () => {
  global.request = {
    get: jest
      .fn()
      .mockResolvedValueOnce({ items: [{ name: 'a' }], continue: 'token' })
      .mockResolvedValueOnce({ items: [{ name: 'b' }] }),
  }
  expect((await list(m, 'pods', 'test')).rows).toHaveLength(2)
  expect(request.get.mock.calls[1][1]).toEqual({
    resource: 'pods',
    namespace: 'test',
    continue: 'token',
  })
  delete global.request
})

test('only nodes with known metrics contribute to both sides of utilization', () => {
  const nodes = [
    { name: 'host', cpu: '2', memory: '1Gi' },
    { name: 'other', cpu: '4', memory: '1Gi' },
  ]
  expect(capacity(nodes, [])).toBe('无可用指标')
  expect(
    capacity(nodes, [
      {
        metadata: { name: 'host' },
        usage: { cpu: '500000000n', memory: '524288Ki' },
      },
    ])
  ).toContain('25% · 内存 50% · 样本 1/2')
  expect(
    capacity(
      [{ name: 'node', cpu: '2000m', memoryMi: 100 }],
      [{ name: 'node', cpuMilli: 200, memoryMi: 30 }]
    )
  ).toContain('10% · 内存 30%')
})
test('resource links preserve cluster and project identity', () => {
  const r = { name: 'a', namespace: 'test' }
  expect(resourcePath(m, 'pods', r)).toBe(
    '/clusters/native/bare/pods?namespace=test&object=a'
  )
  expect(resourcePath({ name: 'host' }, 'pods', r)).toBe(
    '/clusters/host/projects/test/pods/a'
  )
})
