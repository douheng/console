import { api, nativeCall, nativePath } from './nativeApi'

export const kinds = {
  nodes: '节点',
  namespaces: '项目',
  deployments: '部署',
  statefulsets: '有状态副本集',
  daemonsets: '守护进程集',
  pods: '容器组',
  services: '服务',
  ingresses: '应用路由',
  persistentvolumeclaims: '持久卷声明',
  storageclasses: '存储类',
  events: '事件',
}
export const workload = k =>
  ['deployments', 'statefulsets', 'daemonsets'].includes(k)
export const scoped = k =>
  !['nodes', 'namespaces', 'storageclasses'].includes(k)
export function endpoint(m, k, ns) {
  if (m.mode === 'native')
    return `${api}/${m.uid}${k === 'metrics' ? '/metrics' : '/resources'}`
  const group =
    workload(k) || k === 'replicasets' || k === 'controllerrevisions'
      ? 'apps'
      : {
          ingresses: 'networking.k8s.io',
          poddisruptionbudgets: 'policy',
          storageclasses: 'storage.k8s.io',
          metrics: 'metrics.k8s.io',
        }[k]
  const prefix =
    m.name === 'default' && !globals.app.isMultiCluster
      ? ''
      : `/clusters/${encodeURIComponent(m.name)}`
  const scope = ns ? `namespaces/${encodeURIComponent(ns)}/` : ''
  const base = group ? `apis${prefix}/${group}` : `api${prefix}`
  return k === 'metrics' ? `${base}/v1beta1/nodes` : `${base}/v1/${scope}${k}`
}
export function normalize(item, k) {
  if (!item.metadata) return item
  const { metadata: a, spec: s = {}, status: t = {} } = item
  const row = {
    name: a.name,
    uid: a.uid,
    resourceVersion: a.resourceVersion,
    ownerUID: a.ownerReferences?.find(x => x.controller)?.uid,
    labels: k === 'pods' ? a.labels : undefined,
    selector: k === 'services' ? s.selector : undefined,
    services:
      k === 'ingresses'
        ? [
            s.defaultBackend?.service?.name,
            ...(s.rules || []).flatMap(
              r => r.http?.paths?.map(p => p.backend?.service?.name) || []
            ),
          ].filter(Boolean)
        : undefined,
    namespace: a.namespace,
    created: a.creationTimestamp,
    status: t.phase || '',
    owner: a.ownerReferences
      ?.filter(x => x.controller)
      .map(x => `${x.kind}/${x.name}`)[0],
  }
  if (k === 'poddisruptionbudgets')
    return {
      ...row,
      selector: s.selector,
      allowed: t.disruptionsAllowed,
      observed: t.observedGeneration >= a.generation,
    }
  if (k === 'nodes')
    return {
      os: t.nodeInfo?.osImage,
      kernel: t.nodeInfo?.kernelVersion,
      runtime: t.nodeInfo?.containerRuntimeVersion,
      version: t.nodeInfo?.kubeletVersion,
      podLimit: t.allocatable?.pods,
      taints: s.taints,
      unschedulable: s.unschedulable,
      pressure: t.conditions
        ?.filter(c => c.type !== 'Ready' && c.status === 'True')
        .map(c => c.type),
      ...row,
      status: t.conditions?.find(x => x.type === 'Ready')?.status || 'Unknown',
      cpu: t.allocatable?.cpu,
      memory: t.allocatable?.memory,
    }
  if (workload(k)) {
    const replicas = s.replicas ?? t.desiredNumberScheduled
    const ready = t.readyReplicas ?? t.numberReady ?? 0
    return {
      ...row,
      replicas,
      ready,
      updated: t.updatedReplicas ?? t.updatedNumberScheduled ?? 0,
      available: t.availableReplicas ?? t.numberAvailable ?? 0,
      status:
        k === 'deployments' && s.paused
          ? 'Paused'
          : k === 'deployments' &&
            ((t.updatedReplicas || 0) !== replicas ||
              (t.replicas || 0) !== replicas ||
              (t.availableReplicas || 0) !== replicas)
          ? 'Progressing'
          : ready === replicas &&
            (t.updatedReplicas ?? t.updatedNumberScheduled ?? 0) === replicas &&
            (t.availableReplicas ?? t.numberAvailable ?? 0) === replicas &&
            t.observedGeneration >= a.generation
          ? 'Ready'
          : 'Progressing',
    }
  }
  if (k === 'pods') {
    const states = [
      ...(t.initContainerStatuses || []),
      ...(t.containerStatuses || []),
    ]
    return {
      ...row,
      containerNames: s.containers?.map(x => x.name) || [],
      hasLocal: s.volumes?.some(v => v.emptyDir || v.hostPath),
      states: states.map(x => ({
        name: x.name,
        ready: x.ready,
        restarts: x.restartCount,
        waiting: x.state?.waiting?.reason,
        terminated: x.state?.terminated?.reason,
        code: x.state?.terminated?.exitCode,
        previous: x.lastState?.terminated?.reason,
        lastCode: x.lastState?.terminated?.exitCode,
      })),
      podReady: t.conditions?.some(
        x => x.type === 'Ready' && x.status === 'True'
      ),
      node: s.nodeName,
      claims: s.volumes
        ?.map(x => x.persistentVolumeClaim?.claimName)
        .filter(Boolean),
      configMaps: s.volumes?.map(x => x.configMap?.name).filter(Boolean),
      reason:
        states.find(x => x.state?.waiting?.reason)?.state.waiting.reason ||
        states.find(
          x =>
            x.lastState?.terminated?.reason === 'OOMKilled' && x.state?.waiting
        )?.lastState.terminated.reason ||
        t.reason,
      restarts: states.reduce((n, x) => n + x.restartCount, 0),
    }
  }
  return {
    ...row,
    status: row.status || s.type || item.type || item.provisioner,
    reason: item.reason,
    involvedUID: item.involvedObject?.uid,
    last: item.lastTimestamp,
    count: item.count,
  }
}
export async function list(m, k, ns, active = () => true, probe = false) {
  const native = m.mode === 'native'
  const params = native
    ? {
        resource: k,
        ...(ns ? { namespace: ns } : {}),
        ...(probe || workload(k) ? { permissions: true } : {}),
      }
    : { limit: probe ? 1 : 200 }
  const rows = []
  let page
  let token = ''
  do {
    page = await nativeCall(
      'get',
      endpoint(m, k, ns),
      k === 'metrics'
        ? {}
        : { ...params, ...(token ? { continue: token } : {}) }
    )
    if (!Array.isArray(page.items)) throw new Error('未收到有效资源列表')
    rows.push(...page.items.map(x => (k === 'metrics' ? x : normalize(x, k))))
    token = native ? page.continue : page.metadata?.continue
  } while (!probe && token && active())
  return { rows, grants: page.grants, complete: page.reviewComplete }
}
export function target(m, k, ns) {
  return m.mode === 'native'
    ? nativePath(m.uid, k, ns || 'default')
    : `/clusters/${m.name}/${{
        namespaces: 'projects',
        persistentvolumeclaims: 'volumes',
      }[k] || k}`
}

export function resourcePath(m, k, r) {
  if (m.mode === 'native')
    return `${target(m, k, r.namespace)}&object=${encodeURIComponent(r.name)}`
  const root = `/clusters/${m.name}`
  const section = k === 'persistentvolumeclaims' ? 'volumes' : k
  if (scoped(k)) return `${root}/projects/${r.namespace}/${section}/${r.name}`
  return `${target(m, k)}/${r.name}`
}
export function usageTotals(nodes, metrics) {
  const total = { cpu: 0, ram: 0, cores: 0, memory: 0, count: 0 }
  function quantity(value, units) {
    const parts = String(value).match(/^([0-9.]+)([a-zA-Z]*)$/)
    return parts ? Number(parts[1]) * (parts[2] ? units[parts[2]] : 1) : NaN
  }
  const cpu = v => quantity(v, { n: 1e-9, u: 1e-6, m: 0.001 })
  const mem = v => quantity(v, { Ki: 1024, Mi: 1048576, Gi: 1073741824 })
  for (const n of nodes) {
    const sample = metrics.find(x => (x.metadata?.name || x.name) === n.name)
    // Missing samples must not contribute to capacity.
    // eslint-disable-next-line no-continue
    if (!sample) continue
    const cores = cpu(n.cpu)
    const memory = n.memoryMi != null ? n.memoryMi * 1048576 : mem(n.memory)
    const used = sample.usage ? cpu(sample.usage.cpu) : sample.cpuMilli / 1000
    const ram = sample.usage
      ? mem(sample.usage.memory)
      : sample.memoryMi * 1048576
    if (
      ![cores, memory, used, ram].every(Number.isFinite) ||
      cores <= 0 ||
      memory <= 0
    )
      // eslint-disable-next-line no-continue
      continue
    total.cores += cores
    total.memory += memory
    total.cpu += used
    total.ram += ram
    total.count++
  }
  return total
}
export function capacity(nodes, metrics) {
  const total = usageTotals(nodes, metrics)
  return total.count
    ? `CPU ${Math.round((total.cpu * 100) / total.cores)}% · 内存 ${Math.round(
        (total.ram * 100) / total.memory
      )}% · 样本 ${total.count}/${nodes.length}`
    : '无可用指标'
}
