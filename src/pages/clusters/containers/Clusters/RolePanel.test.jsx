import { rolePlan, roleUrl } from './RolePanel'

const m = { mode: 'native', uid: 'uid', name: 'host', memberKey: 'native:uid' }
test('native profile restricts pod access and logs to the selected member and namespace', () => {
  const spec = rolePlan(m, 'team', 'test', 'logs')
  expect(
    spec.rules.find(r => r.resources.includes('pods/log')).resourceNames
  ).toEqual(['uid.team'])
  expect(
    spec.rules.find(r => r.resources.includes('nativeclusters/metrics'))
      .resourceNames
  ).toEqual(['uid'])
  expect(
    spec.rules.every(r => r.verbs.every(v => ['get', 'list'].includes(v)))
  ).toBe(true)
  expect(spec.rules.flatMap(r => r.resources)).not.toContain('secrets')
  expect(
    rolePlan(m, 'team', 'test', 'view').rules.flatMap(r => r.resources)
  ).not.toContain('pods/log')
})
test('platform roles target the member namespace and reject malformed scope', () => {
  expect(rolePlan({ name: 'host' }, 'team', 'test', 'view').kind).toBe('Role')
  expect(roleUrl({ name: 'host' }, 'team')).toContain(
    '/host/rbac.authorization.k8s.io/v1/namespaces/team/roles'
  )
  expect(() => roleUrl(m, '../other')).toThrow()
  expect(() => rolePlan(m, 'team', 'test', 'all')).toThrow()
})
