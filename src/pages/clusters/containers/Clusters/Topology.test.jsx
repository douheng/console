import { owned, matches } from './Topology'

test('controller matching survives name reuse', () => {
  const r = { namespace: 'app', uid: 'deployment' }
  const p = { namespace: 'app', ownerUID: 'rs' }
  const sets = [{ namespace: 'app', uid: 'rs', ownerUID: r.uid }]
  expect(
    owned('deployments', r, [p, { ...p, namespace: 'old' }], sets)
  ).toEqual([p])
  expect(owned('deployments', { ...r, uid: 'new' }, [p], sets)).toEqual([])
})
test('empty and partial service selectors cannot invent edges', () => {
  const p = { namespace: 'app', labels: { a: '1' } }
  expect(matches({ namespace: 'app', selector: {} }, p)).toBe(false)
  expect(matches({ namespace: 'app', selector: { a: '1', b: '2' } }, p)).toBe(
    false
  )
  expect(matches({ namespace: 'app', selector: { a: '1' } }, p)).toBe(true)
})
