import { abnormal, collect } from './FleetPanel'
import { list } from './fleet'

jest.mock('./fleet', () => ({
  ...jest.requireActual('./fleet'),
  list: jest.fn(),
}))
test('inventory keeps partial results scoped to authorised namespaces', async () => {
  list.mockImplementation((m, k, ns) => {
    if (k === 'namespaces')
      return Promise.resolve({ rows: [{ name: 'one' }, { name: 'two' }] })
    if (ns === 'two') return Promise.reject(new Error('forbidden'))
    return Promise.resolve({ rows: [{ namespace: ns, name: 'ok' }] })
  })
  const result = await collect(
    { mode: 'native', name: 'bare' },
    ['pods'],
    () => true
  )
  expect(result.data.map(i => i.row.namespace)).toEqual(['one'])
  expect(result.errors[0]).toContain('two')
})
test('completed pods are not incidents', () => {
  expect(abnormal('pods', { status: 'Succeeded' })).toBe(false)
  expect(abnormal('pods', { status: 'Running', podReady: false })).toBe(true)
})
