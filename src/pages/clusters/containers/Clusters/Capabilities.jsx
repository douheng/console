import React, { useEffect, useState } from 'react'
import { Button } from '@kube-design/components'
import RolePanel from './RolePanel'
import Governance from './Governance'
import { list, kinds } from './fleet'
import styles from './fleet.scss'

export default function Capabilities({ member, ns = 'default', standalone }) {
  const [tick, retry] = useState(0)
  const [report, set] = useState({})
  const name = member.memberKey || member.uid
  useEffect(() => {
    let live = true
    set({})
    const checks = [
      'nodes',
      'namespaces',
      'storageclasses',
      'deployments',
      'pods',
      'ingresses',
      'metrics',
    ]
    async function next() {
      while (live && checks.length) {
        const k = checks.shift()
        let result
        try {
          const { rows, grants, complete } = await list(
            member,
            k,
            ['pods', 'deployments', 'ingresses'].includes(k) ? ns : null,
            isActive,
            true
          )
          result = rows.length ? '可读取' : '可读取 · 暂无数据'
          if (k === 'metrics')
            result = rows.length ? '已收到节点指标' : '无指标样本'
          if (k === 'pods' && grants)
            result += complete
              ? ` · 日志${grants.logs ? '已授权' : '未授权'} · 终端${
                  grants.terminal ? '已授权' : '未授权'
                }`
              : ' · 日志与终端权限待确认'
        } catch (e) {
          result =
            e.status === 403
              ? '无访问权限'
              : e.status === 404
              ? '接口未发现'
              : `检测失败 · ${e.message}`
        }
        if (live) set(old => ({ ...old, [k]: result }))
      }
    }
    const isActive = () => live
    async function detectComponents() {
      const names = []
      let missing = 0
      const scopes =
        member.mode === 'native'
          ? [
              'kube-system',
              'kubesphere-monitoring-system',
              'monitoring',
              'logging',
              'ingress-nginx',
              'gpu-operator',
            ]
          : [null]
      for (const project of scopes) {
        if (!live) return
        try {
          const { rows } = await list(member, 'pods', project, isActive)
          for (const row of rows) names.push(row.name)
        } catch (e) {
          missing++
        }
      }
      if (live) set(old => ({ ...old, signals: { names, missing } }))
    }
    detectComponents()
    next()
    next()
    return () => {
      live = false
    }
  }, [name, ns, tick])
  return (
    <div className={styles.box}>
      <div className={styles.tools}>
        <strong>集群能力 · {member.name}</strong>
        <Button onClick={() => retry(tick + 1)}>重新检测</Button>
      </div>
      <p>
        项目范围为 {ns}
        。检测使用当前账号，只读取接口。未发现接口或缺少权限时无法判断组件是否安装。
      </p>
      <div className={styles.grid}>
        {[
          'nodes',
          'namespaces',
          'storageclasses',
          'deployments',
          'pods',
          'ingresses',
          'metrics',
        ].map(k => (
          <div key={k}>
            <strong>{kinds[k] || '节点指标'}</strong>
            <p>{report[k] || '检测中…'}</p>
          </div>
        ))}
      </div>
      <details>
        <summary>组件线索 · {report.signals ? '展开查看' : '正在检测'}</summary>
        <p>
          按可见容器组名称匹配，不能确认服务可用性。原生成员只检查常见系统项目。
          {report.signals?.missing > 0 ? '部分项目不可读取。' : ''}
        </p>
        {report.signals &&
          Object.entries({
            网络插件: /calico|cilium|flannel|kindnet|antrea/i,
            存储插件: /csi-|local-path-provisioner|rook-ceph/i,
            Prometheus: /prometheus/i,
            日志采集: /fluent-bit|fluentd|promtail|filebeat|vector-agent/i,
            'Ingress 控制器': /ingress.*controller|traefik/i,
            'GPU 设备插件': /nvidia-device-plugin|amd-gpu-device-plugin/i,
          }).map(([label, pattern]) => (
            <p key={label}>
              {label} ·{' '}
              {report.signals.names
                .filter(n => pattern.test(n))
                .slice(0, 3)
                .join('、') || '未检测到匹配项'}
            </p>
          ))}
      </details>
      {!standalone && (
        <details>
          <summary>统一权限管理</summary>
          <RolePanel key={name} member={member} />
        </details>
      )}
      <Governance member={member} />
    </div>
  )
}
