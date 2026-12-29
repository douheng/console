import { related, advice } from './Diagnosis'

test('deployment candidates must match namespace and a single hash suffix', () => {
  const row = { name: 'web', namespace: 'app' }
  const p = { namespace: 'app', owner: 'ReplicaSet/web-f5c66' }
  expect(
    related('deployments', row, [
      p,
      { ...p, namespace: 'other' },
      { ...p, owner: 'ReplicaSet/web-api-a123' },
    ])
  ).toEqual([p])
})
test('specific diagnostic rules precede general states', () => {
  expect(
    advice('pods', { status: 'Pending', reason: 'ErrImagePull' })
  ).toContain('仓库')
  expect(advice('persistentvolumeclaims', { status: 'Pending' })).toContain(
    '供应器'
  )
  expect(advice('nodes', { status: 'False' })).toContain('kubelet')
})
