import { lines } from './Sessions'
import { score, nativeAxes } from './Health'
import { delta } from './Rollout'
import { signals } from './PodEvidence'
import { impact, selects } from './NodeReview'

test('health never treats missing inventory as healthy', () => {
  const rows = [
    { k: 'nodes', row: { status: 'True' } },
    { k: 'pods', row: { status: 'Succeeded' } },
    { k: 'pods', row: { status: 'Failed' } },
  ]
  expect(score(rows, true).value).toBeNull()
  expect(score(rows, false).value).toBe(90)
  expect(score([], false).value).toBeNull()
})
test('version summary withholds literal env and command values', () => {
  const template = v => ({
    spec: {
      containers: [
        { name: 'app', env: [{ name: 'key', value: v }], command: [v] },
      ],
    },
  })
  const change = delta(template('secret1'), template('secret2')).join(' ')
  expect(change).toContain('环境变量')
  expect(change).not.toContain('secret')
})
test('current and previous exits are kept distinct', () => {
  const x = signals(
    {
      states: [
        {
          name: 'web',
          waiting: 'CrashLoopBackOff',
          previous: 'OOMKilled',
          lastCode: 137,
        },
      ],
    },
    []
  )
  expect(x.map(s => s.reason)).toEqual(['CrashLoopBackOff', 'OOMKilled'])
  expect(x[1].code).toBe(137)
})
test('a shared disruption budget must cover all affected replicas in its own namespace', () => {
  const p = {
    labels: { app: 'demo' },
    namespace: 'demo',
    owner: 'ReplicaSet/a',
  }
  const budget = {
    namespace: 'demo',
    selector: { matchLabels: p.labels },
    allowed: 1,
    observed: true,
  }
  expect(impact([p, p], [budget])[0].risks.join()).toContain('余量不足')
  expect(
    impact([p, { ...p, namespace: 'other' }], [budget])[0].risks.join()
  ).not.toContain('余量不足')
  expect(selects({}, {})).toBe(true)
  expect(selects(null, {})).toBe(false)
  expect(
    selects(
      { matchExpressions: [{ key: 'app', operator: 'In', values: ['demo'] }] },
      p.labels
    )
  ).toBe(true)
})
test('filter logs by literal and error together', () => {
  expect(lines('foo\nERROR [a]\nfatal b', '[A]', true)).toEqual(['ERROR [a]'])
})

test('native radar uses measured headroom, excluding completed pods and incomplete samples', () => {
  const rows = [
    { k: 'nodes', row: { name: 'n', status: 'True', cpu: '2', memoryMi: 200 } },
    { k: 'pods', row: { status: 'Succeeded' } },
    { k: 'pods', row: { status: 'Running', podReady: true } },
    { k: 'deployments', row: { status: 'Ready' } },
  ]
  const sample = [{ name: 'n', cpuMilli: 500, memoryMi: 100 }]
  expect(nativeAxes(rows, sample, 0).map(a => a.rate)).toEqual([
    1,
    1,
    1,
    0.75,
    0.5,
  ])
  expect(nativeAxes(rows, [], 0).map(a => a.rate)).toEqual([
    1,
    1,
    1,
    null,
    null,
  ])
  expect(nativeAxes(rows, sample, 1).every(a => a.rate === null)).toBe(true)
})
