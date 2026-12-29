import React, { useEffect, useState } from 'react'
import { isEqual, cloneDeep } from 'lodash'
import { nativeCall, api } from './nativeApi'
import { endpoint, list } from './fleet'
import styles from './health.scss'

export function delta(before, after) {
  const diff = []
  for (const kind of ['initContainers', 'containers']) {
    const old = before?.spec?.[kind] || []
    const next = after?.spec?.[kind] || []
    for (const name of new Set([...old, ...next].map(c => c.name))) {
      const a = old.find(c => c.name === name)
      const b = next.find(c => c.name === name)
      if (!a || !b) diff.push(name + (a ? ' 移除' : ' 新增'))
      else {
        if (a.image !== b.image)
          diff.push(`${name} 镜像 ${a.image} → ${b.image}`)
        for (const [k, title] of Object.entries({
          env: '环境变量',
          envFrom: '变量来源',
          resources: '资源配额',
          volumeMounts: '挂载',
          command: '命令',
          args: '参数',
          readinessProbe: '就绪检查',
          livenessProbe: '存活检查',
          startupProbe: '启动检查',
        })) {
          if (!isEqual(a[k], b[k])) diff.push(`${name} ${title}变更`)
        }
      }
    }
  }
  if (!isEqual(before?.spec?.volumes, after?.spec?.volumes))
    diff.push('存储卷变更')
  if (!isEqual(before?.metadata, after?.metadata)) diff.push('标签或注解变更')
  return diff.length
    ? diff
    : [isEqual(before, after) ? '模板相同' : '其他模板字段有变化']
}
export async function fetchDeployment(m, row, kind = 'deployments') {
  const q = {
    resource: kind,
    namespace: row.namespace,
    name: row.name,
  }
  const obj =
    m.mode === 'native'
      ? await nativeCall('get', `${api}/${m.uid}/manifest`, q)
      : await nativeCall(
          'get',
          `${endpoint(m, kind, row.namespace)}/${row.name}`
        )
  if (obj.metadata.uid !== row.uid) throw new Error('工作负载已替换，请刷新')
  return obj
}
export async function updateDeployment(m, obj, apply, kind = 'deployments') {
  const { name, namespace, uid, resourceVersion } = obj.metadata
  if (m.mode === 'native') {
    const result = await nativeCall(
      'post',
      `${api}/${m.uid}/changes?${new URLSearchParams({
        resource: kind,
        name,
        namespace,
      })}`,
      {
        manifest: obj,
        uid,
        resourceVersion,
        verb: 'update',
        ...(apply ? { confirm: name } : {}),
      }
    )
    if (result.applied !== apply) throw new Error('变更状态未确认')
  } else {
    const result = await nativeCall(
      'put',
      `${endpoint(m, kind, namespace)}/${name}${apply ? '' : '?dryRun=All'}`,
      obj
    )
    if (result.metadata?.uid !== uid) throw new Error('请刷新确认结果')
  }
}
export default function Rollout({ m, row, kind = 'deployments' }) {
  const [status, set] = useState(row)
  const [rev, versions] = useState([])
  const [current, save] = useState()
  const [choice, select] = useState('')
  const [plan, review] = useState()
  const [confirm, type] = useState('')
  const [msg, show] = useState('')
  const [tick, reload] = useState(0)
  const [busy, lock] = useState(false)
  useEffect(() => {
    let live = true
    let timer
    async function check() {
      try {
        const d = (await list(m, kind, row.namespace)).rows.find(
          x => x.uid === row.uid
        )
        if (live) set(d)
      } catch (e) {
        if (live) set(null)
      }
      if (live) timer = setTimeout(check, 10000)
    }
    async function history(attempt = 0) {
      const obj = await fetchDeployment(m, row, kind)
      let items
      if (m.mode === 'native') {
        const res = await nativeCall('get', `${api}/${m.uid}/manifest`, {
          resource: kind,
          namespace: row.namespace,
          name: row.name,
          history: true,
        })
        if (res.uid !== row.uid) throw new Error('对象已替换')
        if (res.resourceVersion !== obj.metadata.resourceVersion) {
          if (attempt >= 4) throw new Error('版本正在更新，请重新诊断')
          await new Promise(resolve => setTimeout(resolve, 800))
          if (live) return history(attempt + 1)
          return
        }
        items = res.items || []
      } else {
        const res = await nativeCall(
          'get',
          endpoint(
            m,
            kind === 'deployments' ? 'replicasets' : 'controllerrevisions',
            row.namespace
          )
        )
        items = res.items
          .filter(x =>
            x.metadata.ownerReferences?.some(
              a => a.controller && a.uid === row.uid
            )
          )
          .map(x => {
            if (kind !== 'deployments') {
              const template = cloneDeep(x.data?.spec?.template)
              if (!template?.spec) return {}
              delete template.$patch
              return { revision: x.revision, template }
            }
            const template = cloneDeep(x.spec.template)
            if (template.metadata?.labels)
              delete template.metadata.labels['pod-template-hash']
            return {
              revision: Number(
                x.metadata.annotations?.['deployment.kubernetes.io/revision']
              ),
              template,
            }
          })
          .filter(x => x.revision)
          .sort((a, b) => b.revision - a.revision)
      }
      if (live) {
        save(obj)
        versions(items)
      }
    }
    check()
    history().catch(e => {
      if (live) show(old => [old, e.message].filter(Boolean).join(' · '))
    })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [tick])
  const target = rev.find(x => String(x.revision) === choice)
  async function submit() {
    lock(true)
    try {
      if (plan && confirm !== row.name) return
      const obj = plan || cloneDeep(current)
      if (!plan) {
        obj.spec.template = target.template
        if (obj.metadata?.managedFields) delete obj.metadata.managedFields
        delete obj.status
      }
      await updateDeployment(m, obj, !!plan, kind)
      if (plan) {
        versions([])
        save(null)
        review(null)
        type('')
        select('')
        show('回滚已提交，请核对下方副本进度')
        reload(tick + 1)
      } else review(obj)
    } catch (e) {
      show(e.message)
      review(null)
    } finally {
      lock(false)
    }
  }
  return (
    <div className={styles.release}>
      <strong>发布与回滚</strong> · 每 10 秒核对副本
      <p>
        {status
          ? `就绪 ${status.ready || 0}/${
              status.replicas
            } · 新版本 ${status.updated ?? '—'} · 可用 ${status.available ||
              0} · ${status.status}`
          : '无法核对工作负载状态'}
      </p>
      <header>
        <select
          aria-label="对比历史版本"
          value={choice}
          disabled={busy || !!plan}
          onChange={e => {
            select(e.target.value)
            type('')
            show('')
          }}
        >
          <option value="">选择版本与当前模板对比</option>
          {rev.map(x => (
            <option key={x.revision} value={x.revision}>
              版本 {x.revision}
            </option>
          ))}
        </select>
        {target && !plan && (
          <button
            disabled={busy || isEqual(current.spec.template, target.template)}
            onClick={submit}
          >
            预检回滚
          </button>
        )}
        {plan && (
          <>
            <span>
              {m.name} / {row.namespace} → 版本 {choice}
            </span>
            <input
              aria-label="确认回滚名称"
              placeholder="输入工作负载名称"
              value={confirm}
              onChange={e => type(e.target.value)}
            />
            <button disabled={busy || confirm !== row.name} onClick={submit}>
              确认回滚
            </button>
            <button disabled={busy} onClick={() => review(null)}>
              取消回滚
            </button>
          </>
        )}
      </header>
      {target && (
        <p>
          当前 → 历史版本 ·{' '}
          {delta(current.spec.template, target.template).join('、')}
        </p>
      )}
      {current?.spec.updateStrategy?.type === 'OnDelete' && (
        <p>当前策略为 OnDelete，需手动替换容器组才会应用新模板。</p>
      )}
      {current?.spec.updateStrategy?.rollingUpdate?.partition > 0 && (
        <p>已启用分区更新，部分副本将保留旧模板。</p>
      )}
      <p role="status">{msg}</p>
    </div>
  )
}
