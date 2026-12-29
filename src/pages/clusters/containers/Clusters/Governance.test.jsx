import { prepare } from './Governance'
import { nativeCall } from './nativeApi'

jest.mock('./nativeApi', () => ({ api: 'native', nativeCall: jest.fn() }))
const m = { mode: 'native', uid: 'test' }
const row = { name: 'a', namespace: 'ns', uid: 'a', resourceVersion: '1' }
test('reject protected, cross-project and oversized batches before requests', async () => {
  for (const [ns, items] of [
    ['kube-system', [row]],
    ['other', [row]],
    ['ns', Array(11).fill(row)],
  ]) {
    await expect(prepare(m, ns, items)).rejects.toThrow()
  }
  expect(nativeCall).not.toHaveBeenCalled()
})
test('restart preflight cannot send confirmation or overwrite changed deployments', async () => {
  nativeCall.mockResolvedValueOnce({
    metadata: { ...row, resourceVersion: '2' },
  })
  await expect(prepare(m, 'ns', [row])).rejects.toThrow(/变化/)
  nativeCall
    .mockResolvedValueOnce({ metadata: row, spec: { template: {} } })
    .mockResolvedValueOnce({ applied: false })
  const tasks = await prepare(m, 'ns', [row])
  expect(tasks[0].payload.confirm).toBeUndefined()
  expect(
    tasks[0].payload.manifest.spec.template.metadata.annotations[
      'kubectl.kubernetes.io/restartedAt'
    ]
  ).toBeTruthy()
})

test('batch resources preserve unspecified values and preflight the right kind', async () => {
  const web = {
    name: 'web',
    resources: { requests: { memory: '32Mi' }, limits: { cpu: '1' } },
  }
  nativeCall
    .mockResolvedValueOnce({
      metadata: row,
      spec: { template: { spec: { containers: [web] } } },
    })
    .mockResolvedValueOnce({ applied: false })
  const [task] = await prepare(m, 'ns', [row], 'statefulsets', '资源配置', {
    container: 'web',
    cpu: '50m',
  })
  expect(task.url).toContain('resource=statefulsets')
  expect(web.resources).toEqual({
    requests: { cpu: '50m', memory: '32Mi' },
    limits: { cpu: '1' },
  })
  expect(task.payload.confirm).toBeUndefined()
})
test('daemonsets cannot be scaled in a batch', async () => {
  nativeCall.mockResolvedValueOnce({ metadata: row, spec: {} })
  await expect(
    prepare(m, 'ns', [row], 'daemonsets', '调整副本', { replicas: '2' })
  ).rejects.toThrow()
})
