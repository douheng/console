import { available, wholeResource } from './schedule'

import { capability } from './placement'

// Advisory only. File bytes are not necessarily resident weight bytes.
export function memoryEstimate(status, cards, context, concurrency, memory) {
  const { weightBytes, layers, kvHeads, headDim, heads } = status || {}
  if (
    ![
      weightBytes,
      layers,
      kvHeads,
      headDim,
      heads,
      cards,
      context,
      concurrency,
      memory,
    ].every(v => Number.isSafeInteger(v) && v > 0) ||
    heads % cards ||
    heads % kvHeads ||
    (kvHeads % cards && cards % kvHeads)
  )
    return null
  // Two tensors per layer, two bytes per element, replicated KV heads for TP > KV.
  const cache =
    4 * layers * Math.max(1, kvHeads / cards) * headDim * context * concurrency
  if (!Number.isSafeInteger(cache + weightBytes)) return null
  const weights = weightBytes / cards
  return { weights, cache, margin: memory * 0.9 - weights - cache }
}

// Scoped quotas require admission context. Only use unscoped limits for estimates.
export function remainingCards(quotas, resource) {
  const key = `requests.${resource}`
  let left = Infinity
  for (const q of quotas || []) {
    const scoped = q.spec?.scopes?.length || q.spec?.scopeSelector
    const hard = q.status?.hard?.[key] ?? q.spec?.hard?.[key]
    const used = q.status?.used?.[key]
    if (
      !scoped &&
      hard != null &&
      used != null &&
      Number.isFinite(Number(hard) - Number(used))
    )
      left = Math.min(left, Math.max(0, Number(hard) - Number(used)))
  }
  return left
}
export function plans(nodes, pools, model, engine, quotas) {
  const groups = new Map()
  const engines = Array.isArray(engine) ? engine : engine ? [engine] : []
  const heads = model?.status?.heads
  const maxContext = model?.status?.maxContext
  const local = model?.status?.localNode
  const weights = model?.status?.weightBytes || model?.status?.bytes
  for (const n of nodes) {
    const r = !local || n.name === local ? wholeResource(n) : null
    const pool = pools.find(p => p.enabled && p.name === n.pool)
    if (
      r &&
      pool &&
      n.model &&
      ['nvidia.com/gpu', 'huawei.com/npu'].includes(r.resource)
    ) {
      const npu = r.resource === 'huawei.com/npu'
      const matching = engines.filter(
        im =>
          im.device === (npu ? 'npu' : 'gpu') &&
          (!im.arch || im.arch === 'multi' || im.arch === n.arch) &&
          (!npu || (im.id && im.arch === 'arm64'))
      )
      const chosen = matching[0]
      const key = [n.pool, n.model, r.resource, n.arch, chosen?.id].join('/')
      const plan = groups.get(key) || {
        key,
        quota: remainingCards(quotas, r.resource),
        runtime: chosen?.id,
        arch: n.arch,
        context: maxContext ? Math.min(maxContext, 4096) : 4096,
        pool: n.pool,
        gpu: n.model,
        resource: r.resource,
        title: pool.title || n.pool,
        free: 0,
        issues: [],
        nodes: [],
        cards: 1,
      }
      const profile = capability(n, r)
      const count = available(n)
      const limit = Math.min(
        count || 0,
        pool.maxCards || 16,
        r.capacityInfo?.singlePodMax ?? 16
      )
      const minMem = profile.minMemory
      const need = [1, 2, 4, 8, 16].find(
        x =>
          weights && (!heads || heads % x === 0) && weights <= minMem * x * 0.7
      )
      const error = !chosen
        ? npu
          ? '请登记匹配 ARM64 与 950DT 的 vLLM Ascend 镜像'
          : '没有匹配该架构的 NVIDIA 推理镜像'
        : maxContext && maxContext < 128
        ? '模型上下文不足 128'
        : count == null
        ? '未取得资源余量'
        : !limit
        ? '没有可调度整卡'
        : !minMem
        ? '显存采集不完整'
        : profile.excess > 0
        ? '有未登记的设备占用'
        : !weights
        ? '缺少模型大小'
        : need && need > plan.quota
        ? `项目配额仅剩 ${plan.quota} 卡，需要 ${need} 卡`
        : !need && heads
        ? '显存不足或注意力头数不能按候选卡数均分'
        : !need || need > limit
        ? '单节点可用显存或卡数不足'
        : ''
      if (error) plan.issues.push(`${n.name} · ${error}`)
      else {
        plan.minMemory = Math.min(plan.minMemory || Infinity, minMem)
        plan.nodes.push(n.name)
        plan.free += count
        plan.cards = Math.max(plan.cards, need)
      }
      groups.set(key, plan)
    }
  }
  return [...groups.values()]
    .filter(p => p.nodes.length || p.issues.length)
    .sort(
      (a, b) =>
        a.cards - b.cards || b.free - a.free || a.pool.localeCompare(b.pool)
    )
}
export function quickSpec(plan, model) {
  return {
    model,
    pool: plan.pool,
    resource: plan.resource,
    gpu: plan.gpu,
    cards: plan.cards,
    parallel: plan.cards,
    replicas: 1,
    ...(plan.runtime ? { runtime: plan.runtime } : {}),
    context: plan.context || 4096,
    memory: 90,
    dtype: 'auto',
    access: 'ClusterIP',
  }
}
