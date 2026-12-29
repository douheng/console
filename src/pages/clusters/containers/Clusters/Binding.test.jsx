import { binding } from './Binding'
import { series } from './Trend'

const role = { metadata: { name: 'viewer', uid: 'test', namespace: 'default' } }
test('avoid conflicts with existing platform roles', () => {
  const b = binding(role, 'reader', true, [])
  expect(() =>
    binding(role, 'reader', true, [{ ...b, roleRef: { name: 'other' } }])
  ).toThrow()
  expect(() => binding(role, 'admin', true, [])).toThrow()
  expect(binding(role, 'reader', false, []).roleRef.kind).toBe('Role')
})
test('missing samples break a trend line', () => {
  const points = [1, 61, 121, 181].map(t => ({
    t,
    nodes: t === 61 ? 0 : 1,
    cpu: 2530,
  }))
  const d = series(points, 'cpu', 0, 3600)
  expect(d.match(/M/g)).toHaveLength(2)
  expect(d.match(/L/g)).toHaveLength(1)
})
