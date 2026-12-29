import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@kube-design/components'
import { nativeCall } from './nativeApi'
import Binding from './Binding'
import styles from './fleet.scss'

const group = 'native.douheng.cn'
const access = 'iam.kubesphere.io/v1alpha2'
const rbac = 'rbac.authorization.k8s.io/v1'
const valid = v => /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(v)
export function rolePlan(m, namespace, name, profile) {
  if (!valid(namespace) || !valid(name) || !['view', 'logs'].includes(profile))
    throw new Error('请检查项目名、角色名称及权限级别')
  const native = m.mode === 'native'
  const spec = {
    apiVersion: native ? access : rbac,
    kind: native ? 'GlobalRole' : 'Role',
    metadata: {
      name,
      ...(native ? {} : { namespace }),
      annotations: {
        'native.douheng.cn/target': m.memberKey || `native:${m.uid}`,
        'native.douheng.cn/project': namespace,
      },
    },
  }
  const rule = (api, resources, verbs, id) => ({
    apiGroups: [api],
    resources,
    verbs,
    ...(id ? { resourceNames: [id] } : {}),
  })
  const read = ['get', 'list']
  const apps = ['deployments', 'statefulsets', 'daemonsets', 'replicasets']
  const core = ['pods', 'services', 'events', 'persistentvolumeclaims']
  if (native) {
    spec.rules = [
      rule(group, ['nativeclusters'], ['list']),
      rule(
        group,
        [
          'nativeclusters',
          'nativeclusters/resources',
          'nativeclusters/metrics',
          'nativeclusters/trend',
        ],
        ['get'],
        m.uid
      ),
      rule(group, ['nodes', 'nodemetrics'], ['list'], m.uid),
      rule(
        group,
        [...apps, ...core, 'ingresses'],
        ['list'],
        `${m.uid}.${namespace}`
      ),
    ]
    if (profile === 'logs')
      spec.rules.push(
        rule(group, ['pods/log'], ['get'], `${m.uid}.${namespace}`),
        rule(group, ['nativeclusters/logs'], ['get'], m.uid)
      )
  } else {
    spec.rules = [
      rule('apps', apps, read),
      rule('', core, read),
      rule('networking.k8s.io', ['ingresses'], read),
    ]
    if (profile === 'logs') spec.rules.push(rule('', ['pods/log'], ['get']))
  }
  return spec
}
export function roleUrl(m, ns) {
  if (!valid(ns)) throw new Error('项目名无效')
  return m.mode === 'native'
    ? `apis/${access}/globalroles`
    : `apis/clusters/${encodeURIComponent(
        m.name
      )}/${rbac}/namespaces/${ns}/roles`
}
export default function RolePanel({ member: m }) {
  const [ns, project] = useState('default')
  const [name, rename] = useState('')
  const [profile, select] = useState('view')
  const [plan, set] = useState()
  const [entries, load] = useState()
  const [err, fail] = useState('')
  const [busy, wait] = useState(false)
  const [confirm, type] = useState('')
  const [tick, refresh] = useState(0)
  const [filter, find] = useState('')
  const native = m.mode === 'native'
  useEffect(() => {
    let live = true
    load(null)
    if (!valid(ns)) return undefined
    const timer = setTimeout(async () => {
      try {
        const url = roleUrl(m, ns)
        const [roles, bindings] = await Promise.all([
          nativeCall('get', url),
          nativeCall('get', url.replace(/roles$/, 'rolebindings')),
        ])
        if (live)
          load(
            roles.items
              .filter(
                x =>
                  !native ||
                  x.rules?.some(
                    r =>
                      r.apiGroups?.includes(group) &&
                      r.resourceNames?.some(
                        id => id === m.uid || id === `${m.uid}.${ns}`
                      )
                  )
              )
              .map(x => ({
                name: x.metadata.name,
                role: x,
                rules: x.rules,
                subjects: bindings.items
                  .filter(
                    b =>
                      b.roleRef.name === x.metadata.name &&
                      b.roleRef.kind === (native ? 'GlobalRole' : 'Role')
                  )
                  .flatMap(b => b.subjects || [])
                  .map(s => `${s.kind} / ${s.name}`),
              }))
          )
      } catch (e) {
        if (live) load(e.message)
      }
    }, 350)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [ns, tick, m.memberKey])
  async function submit() {
    wait(true)
    fail('')
    try {
      const obj = plan || rolePlan(m, ns, name, profile)
      if (plan && confirm !== name) return
      const result = await nativeCall(
        'post',
        roleUrl(m, ns) + (plan ? '' : '?dryRun=All'),
        obj
      )
      if (result?.metadata?.name !== name) throw new Error('请刷新核对角色状态')
      if (plan) {
        set(null)
        rename('')
        type('')
        refresh(v => v + 1)
        fail('角色已创建，尚未绑定账号。')
      } else set(obj)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className={styles.box}>
      <div className={styles.tools}>
        <strong>统一权限管理 · {m.name}</strong>
        <input
          aria-label="授权项目"
          value={ns}
          disabled={busy || !!plan}
          onChange={e => {
            load(null)
            project(e.target.value)
          }}
        />
        <Button onClick={() => refresh(tick + 1)}>刷新授权</Button>
        <Link to={native ? '/access/accounts' : `/clusters/${m.name}/members`}>
          账号与成员
        </Link>
      </div>
      <p>
        {native
          ? '原生成员按集群 UID 与项目范围创建平台角色，包含节点及节点指标读取权限。实际权限还受接入凭据限制。'
          : '在选定集群的项目中创建 Kubernetes Role。'}
      </p>
      <p>下方仅列出直接角色绑定，不含管理员通配授权、组继承及其他间接授权。</p>
      <input
        aria-label="筛选权限"
        placeholder="搜索角色或绑定对象"
        value={filter}
        onChange={e => find(e.target.value)}
      />
      <div className={styles.scroll}>
        {!valid(ns)
          ? '项目名称无效'
          : !entries
          ? '正在读取授权…'
          : typeof entries === 'string'
          ? entries
          : entries.length
          ? entries
              .filter(r =>
                [r.name, ...r.subjects].some(s => s.includes(filter))
              )
              .map(r => (
                <details key={r.name}>
                  <summary>
                    {r.name} · {r.subjects.join('、') || '无直接绑定'}
                  </summary>
                  {r.role.metadata.annotations?.['native.douheng.cn/project'] ===
                    ns &&
                    r.role.metadata.annotations?.['native.douheng.cn/target'] ===
                      (m.memberKey || `native:${m.uid}`) && (
                      <Binding
                        key={ns + r.role.metadata.uid}
                        role={r.role}
                        native={native}
                        url={roleUrl(m, ns)}
                        refresh={() => refresh(v => v + 1)}
                      />
                    )}
                  <pre>{JSON.stringify(r.rules, null, 2)}</pre>
                </details>
              ))
          : '未发现对应角色'}
      </div>
      <h5>新增只读角色</h5>
      <p>
        创建不会修改现有账号或绑定。开启日志权限后可读取该项目的容器日志，请注意敏感信息。
      </p>
      <div className={styles.tools}>
        <input
          aria-label="新角色名"
          placeholder="角色名称"
          value={name}
          disabled={busy || !!plan}
          onChange={e => rename(e.target.value)}
        />
        <select
          aria-label="权限模板"
          value={profile}
          disabled={busy || !!plan}
          onChange={e => select(e.target.value)}
        >
          <option value="view">资源只读</option>
          <option value="logs">资源只读及日志</option>
        </select>
        {!plan && (
          <Button
            disabled={busy || !valid(ns) || !valid(name)}
            onClick={submit}
          >
            预检授权
          </Button>
        )}
      </div>
      {plan && (
        <>
          <div className={styles.scroll}>
            <pre>{JSON.stringify(plan, null, 2)}</pre>
          </div>
          <div className={styles.tools}>
            <input
              aria-label="确认角色名称"
              placeholder="输入角色名确认"
              value={confirm}
              onChange={e => type(e.target.value)}
            />
            <Button disabled={busy || confirm !== name} onClick={submit}>
              确认创建角色
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                set(null)
                type('')
              }}
            >
              取消创建
            </Button>
          </div>
        </>
      )}
      {err && <p role="status">{err}</p>}
    </div>
  )
}
