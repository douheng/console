import { summarize } from './ResourceFacts'

test('keeps display fields and excludes credentials and inline values', () => {
  const m = {
    kind: 'Deployment',
    metadata: { annotations: { secret: 'hidden' } },
    spec: {
      template: {
        spec: {
          containers: [
            {
              name: 'main',
              image: 'test',
              env: [{ value: 'hidden' }],
              args: ['hidden'],
              readinessProbe: { exec: { command: ['hidden'] } },
            },
          ],
          initContainers: [{ name: 'first', image: 'test' }],
        },
      },
    },
  }
  const result = summarize(m)
  expect(result.containers.map(c => c.name)).toEqual(['first', 'main'])
  expect(JSON.stringify(result)).not.toContain('hidden')
})
test('renders service ports without undefined sections', () => {
  expect(
    summarize({
      kind: 'Service',
      metadata: {},
      spec: { ports: [{ port: 80, targetPort: 8080, protocol: 'TCP' }] },
    }).facts
  ).toContainEqual(['端口映射', '80/TCP → 8080'])
})
