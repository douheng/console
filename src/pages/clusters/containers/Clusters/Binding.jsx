import React, { useState } from 'react'
import { Button } from '@kube-design/components'
import { nativeCall } from './nativeApi'
import styles from './fleet.scss'

const mark = 'native.douheng.cn/managed-binding'
const group = 'rbac.authorization.k8s.io'
export function binding(role, user, native, bindings) {
  if (!/^[a-z0-9]([-a-z0-9.]{0,61}[a-z0-9])?$/.test(user) || user === 'admin')
    throw new Error('请填写普通平台账号')
  if (
    bindings.some(
      b =>
        (native || b.roleRef.name === role.metadata.name) &&
        b.subjects?.some(s => s.kind === 'User' && s.name === user)
    )
  )
    throw new Error(
      native ? '账号已有平台角色，不能重复绑定' : '该账号已绑定此角色'
    )
  const apiGroup = native ? 'iam.kubesphere.io' : group
  return {
    apiVersion: native ? 'iam.kubesphere.io/v1alpha2' : `${group}/v1`,
    kind: native ? 'GlobalRoleBinding' : 'RoleBinding',
    metadata: {
      name: native ? user : `ps-${role.metadata.name}.${user}`,
      namespace: role.metadata.namespace,
      annotations: { [mark]: role.metadata.uid },
    },
    roleRef: {
      apiGroup,
      kind: native ? 'GlobalRole' : 'Role',
      name: role.metadata.name,
    },
    subjects: [{ apiGroup: group, kind: 'User', name: user }],
  }
}
export default function Binding({ role, url, native, refresh }) {
  const [user, set] = useState('')
  const [msg, show] = useState('')
  const [plan, preview] = useState()
  const [busy, lock] = useState(false)
  const path = url.replace(/roles$/, 'rolebindings')
  async function run(remove) {
    lock(true)
    try {
      const current = await nativeCall('get', `${url}/${role.metadata.name}`)
      if (current.metadata.resourceVersion !== role.metadata.resourceVersion)
        throw new Error('角色已变化，请刷新授权')
      const { items } = await nativeCall('get', path)
      let obj
      let method
      let target = path
      if (remove) {
        const b = items.find(
          x =>
            x.metadata.annotations?.[mark] === role.metadata.uid &&
            x.subjects?.length === 1 &&
            x.subjects[0].kind === 'User' &&
            x.subjects[0].name === user &&
            x.roleRef.name === role.metadata.name &&
            x.roleRef.kind === (native ? 'GlobalRole' : 'Role')
        )
        if (!b) throw new Error('未找到由本入口创建的对应绑定')
        method = 'delete'
        target += `/${b.metadata.name}`
        obj = {
          kind: 'DeleteOptions',
          apiVersion: 'v1',
          preconditions: {
            uid: b.metadata.uid,
            resourceVersion: b.metadata.resourceVersion,
          },
        }
      } else {
        obj = binding(role, user, native, items)
        const account = await nativeCall(
          'get',
          `apis/iam.kubesphere.io/v1alpha2/users/${user}`
        )
        if (
          account.metadata.name !== user ||
          account.metadata.deletionTimestamp
        )
          throw new Error('账号不可用')
        method = 'post'
      }
      const key = JSON.stringify({ obj, target, method })
      if (plan && plan.key !== key)
        throw new Error('授权状态已改变，请重新预检')
      // Never issue DELETE during preview. Some proxies drop dryRun on DELETE.
      if (plan || !remove)
        await nativeCall(method, target + (plan ? '' : '?dryRun=All'), obj)
      if (plan) {
        preview(null)
        set('')
        show(remove ? '已撤销绑定' : '已绑定账号')
        refresh()
      } else {
        preview({ remove, key })
        show('')
      }
    } catch (e) {
      preview(null)
      show(e.message)
    } finally {
      lock(false)
    }
  }
  return (
    <div className={styles.tools}>
      <input
        aria-label="绑定账号"
        placeholder="普通平台账号"
        disabled={busy || !!plan}
        value={user}
        onChange={e => set(e.target.value.trim())}
      />
      {plan ? (
        <>
          <span>
            {role.metadata.name} · {user}
          </span>
          <Button disabled={busy} onClick={() => run(plan.remove)}>
            {plan.remove ? '确认撤销' : '确认绑定'}
          </Button>
          <Button disabled={busy} onClick={() => preview(null)}>
            取消
          </Button>
        </>
      ) : (
        <>
          <Button disabled={busy || !user} onClick={() => run(false)}>
            预检绑定
          </Button>
          <Button disabled={busy || !user} onClick={() => run(true)}>
            预检撤销
          </Button>
        </>
      )}
      <span role="status">{msg}</span>
    </div>
  )
}
