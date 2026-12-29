import { snapshot } from './Watch'
import { nativeCall } from './nativeApi'
import { normalizeAlerts } from './Center'

test('preserves active, acknowledged and ended member states', () => {
  const m = { mode: 'native' }
  const data = {
    policy: { enabled: true },
    points: [{ t: Date.now() / 1000 }],
    events: [
      { kind: 'cpu', start: 1 },
      { kind: 'ram', start: 2, acknowledged: 'reader' },
      { kind: 'missing', start: 3, end: 4 },
    ],
  }
  const r = normalizeAlerts(m, data)
  expect(r.items.map(x => x.state)).toEqual(['告警中', '已确认', '已恢复'])
  expect(r.warning).toBe('')
  expect(normalizeAlerts(m, { ...data, points: [] }).warning).toContain('中断')
})
test('preserves Prometheus pending state and rejects invalid data', () => {
  const d = normalizeAlerts(
    {},
    {
      data: {
        alerts: [{ labels: { alertname: 'HighCPU' }, state: 'pending' }],
      },
    }
  )
  expect(d.items[0].state).toBe('等待触发')
  expect(() => normalizeAlerts({}, {})).toThrow()
})

jest.mock('./nativeApi', () => ({ nativeCall: jest.fn(), api: 'native' }))
test('keeps node, usage and alert responses separate', async () => {
  nativeCall.mockImplementation(async (method, url) => {
    if (url.endsWith('/trend'))
      return {
        policy: { enabled: true },
        points: [{ t: Date.now() / 1000 }],
        events: [{ start: 1, kind: 'ram' }],
      }
    if (url.endsWith('/metrics'))
      return {
        items: [
          {
            name: 'node',
            cpuMilli: 100,
            memoryMi: 50,
            timestamp: new Date().toISOString(),
          },
        ],
      }
    return {
      items: [{ name: 'node', status: 'True', cpu: '2', memoryMi: 100 }],
    }
  })
  const s = await snapshot({ mode: 'native', uid: 'member' })
  expect(s.ready).toBe(1)
  expect(s.totals.count).toBe(1)
  expect(s.alerts.items[0].title).toBe('内存使用率')
  expect(s.risk).toBe(true)
})
