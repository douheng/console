import React, { useState, useEffect } from 'react'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import { Link } from 'react-router-dom'
import Chat from './Chat'
import { TaskDetail } from './TaskTools'
import { LinkedServices, launchStage } from './Deployment'
import { plans, quickSpec, memoryEstimate } from './inferencePlan'
import { profilesFor } from './Catalog'
import Studio from './Studio'
import DeviceSelect from './DeviceSelect'
import { fail, useData } from './aiData'
import { call, core, choices } from './schedule'
import confirmAction from './confirmAction'
import { Usage } from './Accounting'
import styles from './index.scss'

export const pages = {
  instances: '开发实例',
  workspaces: '工作空间',
  models: '模型中心',
  serving: '推理服务',
  inference: '服务监控',
  playground: '模型体验',
  usage: '算力使用统计',
  ranking: '项目用量排行',
  efficiency: '资源利用率分析',
}
const phases = {
  Ready: '就绪',
  Starting: '启动中',
  Scanning: '扫描中',
  Stopped: '已停止',
  Stopping: '停止中',
  Error: '异常',
}
const initial = {
  replicas: 1,
  cards: 1,
  parallel: 1,
  context: 8192,
  memory: 90,
  dtype: 'auto',
  access: 'ClusterIP',
}
const phase = o =>
  o.status?.observedGeneration === o.metadata.generation
    ? o.status?.phase
    : null
const name = o => o.metadata.name
const modelTitle = o => `${name(o)} · ${o.spec.version}`
const pending = data =>
  data.items?.some(
    o => !phase(o) || ['Starting', 'Stopping', 'Scanning'].includes(phase(o))
  )

function ServiceDetail({ item, cluster, ns, base, time, nodes, admin, close }) {
  const [selected, select] = useState('')
  const heading = React.useRef(null)
  useEffect(() => {
    heading.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  const [refresh, update] = useState(0)
  const id = name(item)
  const spec = item.spec
  const status = item.status || {}
  const revision = `${time}:${refresh}:${item.metadata.resourceVersion}`
  const pods = useData(
    `${core(cluster, ns)}/pods?labelSelector=${encodeURIComponent(
      `compute.douheng.cn/inference=${id}`
    )}`,
    revision
  )
  const pod = pods.data?.items.find(p => p.metadata.uid === selected)
  return (
    <section>
      <h2 ref={heading}>
        {id} · {phases[phase(item)] || '同步中'}
        <button onClick={() => update(x => x + 1)}>刷新实例</button>
        <button onClick={close}>关闭服务详情</button>
      </h2>
      <p>
        模型 {spec.model} · {spec.runtime || '默认引擎'} · {spec.pool} /{' '}
        {spec.gpu || spec.resource || 'GPU'} · 每副本 {spec.cards} 卡 · 上下文{' '}
        {spec.context} · {spec.dtype}
      </p>
      <p>
        就绪 {status.ready || 0} / {spec.replicas} ·{' '}
        {status.endpoint || spec.access}
      </p>
      {phase(item) === 'Ready' && (
        <Link to={`${base}/playground?service=${id}`}>
          在线体验与测试 API →
        </Link>
      )}
      <p>
        {launchStage[status.stage]} {status.message}
      </p>
      {pods.error ||
        (!pods.data
          ? '正在读取运行实例…'
          : !pods.data.items.length &&
            (spec.replicas
              ? '尚未发现运行实例，请检查副本创建状态及项目配额。'
              : '已缩容至零'))}
      {pods.data?.items.map(p => {
        const cs = [
          ...(p.status.initContainerStatuses || []),
          ...(p.status.containerStatuses || []),
        ]
        const ready = p.status.conditions?.some(
          c => c.type === 'Ready' && c.status === 'True'
        )
        const failed = cs.find(
          c => c.state.waiting || c.state.terminated?.exitCode
        )
        const reason = failed?.state.waiting || failed?.state.terminated
        const last = (failed || cs.find(c => c.lastState?.terminated))
          ?.lastState?.terminated
        return (
          <div className={styles.member} key={p.metadata.uid}>
            <b>{name(p)}</b>
            <span>
              {p.spec.nodeName || '等待调度'} ·{' '}
              {reason?.reason || p.status.phase} ·{' '}
              {ready ? 'Pod 已就绪' : 'Pod 未就绪'} · 重启{' '}
              {cs.reduce((sum, c) => sum + c.restartCount, 0)} 次
            </span>
            {last && (
              <span>
                上次退出 {last.reason} ({last.exitCode})
              </span>
            )}
            <button onClick={() => select(p.metadata.uid)}>日志与事件</button>
          </div>
        )
      })}
      {pod && (
        <TaskDetail
          key={selected}
          initialTab="日志"
          task={{
            namespace: ns,
            name: name(pod),
            uid: selected,
            node: admin ? pod.spec.nodeName : undefined,
            containers: [
              ...pod.spec.containers,
              ...(pod.spec.initContainers || []),
            ].map(c => c.name),
          }}
          {...{ cluster, base, nodes }}
          time={revision}
          close={() => select('')}
        />
      )}
    </section>
  )
}
export default function AI({
  provided,
  launch,
  requestCapacity,
  cluster,
  section,
  base,
  project,
  setProject,
  nodes,
  time,
  reload,
}) {
  const prefix = globals.app.isMultiCluster ? `/clusters/${cluster}` : ''
  const api = `kapis${prefix}/ai.douheng.cn/v1alpha1`
  const stats = ['usage', 'ranking', 'efficiency'].includes(section)
  const fallback = useData(!provided && !stats && `${api}/settings`, time)
  const settings = provided || fallback
  if (stats) return <Usage {...{ section, time, api }} />
  const projects = settings.data?.projects || []
  const ns = projects.includes(project) ? project : projects[0]
  const studio = ['instances', 'workspaces'].includes(section)
  const images = settings.data?.studioImages || {}
  if (!settings.data)
    return (
      <section>
        <h2>{pages[section]}</h2>
        <p>
          {settings.denied
            ? '您没有查看此环境的权限，请联系平台管理员。'
            : settings.error || '正在读取环境配置…'}
        </p>
      </section>
    )
  const ready = studio
    ? Object.keys(images).length > 0 ||
      profilesFor(settings.data, ns).length > 0 ||
      section === 'workspaces'
    : !!settings.data.image
  const links = (settings.data.links || []).filter(l => l.project === ns)
  const linkedOnly =
    !studio &&
    !ready &&
    ['serving', 'playground'].includes(section) &&
    settings.data.links?.length
  if (!ns || (!ready && !linkedOnly)) {
    const restricted = !ns && settings.data.configured && !settings.data.admin
    const title = studio ? 'AI 开发环境' : '模型推理环境'
    return (
      <section className={styles.welcome}>
        {studio && projects.length > 1 && (
          <select
            aria-label="开发项目"
            value={ns}
            onChange={e => setProject(e.target.value)}
          >
            {projects.map(x => (
              <option key={x}>{x}</option>
            ))}
          </select>
        )}
        <h2>{restricted ? '暂无可访问的项目' : `${title}尚未启用`}</h2>
        <p>
          {restricted
            ? '请联系项目管理员为您开通对应的项目权限。'
            : studio
            ? '通过浏览器使用 JupyterLab 或 VS Code Web，在工作空间中保存代码和数据。'
            : '启用后即可管理模型、部署推理服务并在线体验模型。'}
        </p>
        {!restricted &&
          (settings.data.admin ? (
            <>
              <p>
                {!ns && '尚未选择开放项目。'}
                {!ready &&
                  (studio
                    ? '请至少配置一种开发工具。'
                    : '请选择默认引擎，或在推理镜像页接入已有服务。')}
              </p>
              <Link
                to={
                  base +
                  (!ns
                    ? '/basicConfig'
                    : !studio
                    ? '/servingConfig'
                    : settings.data.runtimes?.some(r => r.tool !== 'vllm')
                    ? '/studioConfig'
                    : '/runtimes')
                }
              >
                前往配置 →
              </Link>
            </>
          ) : (
            <p>请联系平台管理员启用此功能。</p>
          ))}
      </section>
    )
  }
  const root = `apis${prefix}/compute.douheng.cn/v1alpha1/namespaces/${ns}`
  return (
    <div className={styles.schedule}>
      <section>
        <h2>
          <span>
            项目{' '}
            <select
              aria-label={studio ? '开发项目' : '推理项目'}
              value={ns}
              onChange={e => setProject(e.target.value)}
            >
              {projects.map(x => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </span>
          <small>{studio ? '开发环境 · 项目共享' : 'OpenAI 兼容服务'}</small>
        </h2>
      </section>
      {studio ? (
        <Studio
          defaults={settings.data}
          activityUrl={
            api + '/settings?view=activity&project=' + encodeURIComponent(ns)
          }
          launch={launch}
          requestCapacity={requestCapacity}
          key={ns}
          {...{ cluster, root, section, base, nodes, time, reload, ns, images }}
        />
      ) : (
        <Catalog
          defaults={settings.data}
          links={links}
          requestCapacity={requestCapacity}
          key={ns}
          {...{ cluster, root, section, base, nodes, time, reload, ns }}
          api={`${api}/namespaces/${ns}`}
        />
      )}
    </div>
  )
}

function Catalog({
  defaults,
  links,
  requestCapacity,
  root,
  section,
  api,
  cluster,
  ns,
  base,
  nodes,
  time,
  reload,
}) {
  const runtimes = (defaults.runtimes || []).filter(x => x.tool === 'vllm')
  const primary = runtimes.find(x => x.image === defaults.image)
  const engines = [
    primary || { device: 'gpu', image: defaults.image },
    ...runtimes.filter(x => x !== primary),
  ]
  const needsModels =
    !!defaults.image && ['models', 'serving'].includes(section)
  const [detail, showDetail] = useState('')
  const models = useData(
    needsModels && `${root}/aimodels`,
    time,
    section === 'models' && pending
  )
  const services = useData(
    `${root}/inferenceservices`,
    time,
    section === 'serving' && pending
  )
  const pvc = useData(
    section === 'models' && `${core(cluster, ns)}/persistentvolumeclaims`,
    time
  )
  const pools = useData(
    needsModels &&
      section === 'serving' &&
      `kapis${
        globals.app.isMultiCluster ? `/clusters/${cluster}` : ''
      }/compute.douheng.cn/v1alpha1/pools?project=${ns}`,
    time
  )
  const quotas = useData(
    needsModels &&
      section === 'serving' &&
      `${core(cluster, ns)}/resourcequotas`,
    time
  )
  const [edit, set] = useState(null)
  const [target, pick] = useState(
    () => new URLSearchParams(window.location.search).get('model') || ''
  )
  const [preferred, prefer] = useState('')
  const [concurrency, setConcurrency] = useState(1)
  const [submitted, mark] = useState('')
  const readyModels = (models.data?.items || []).filter(
    o => phase(o) === 'Ready'
  )
  const selectedModel = target
    ? readyModels.find(m => name(m) === target)
    : readyModels[0]
  useEffect(() => {
    if (section === 'serving' && requestCapacity)
      requestCapacity(edit || selectedModel ? section : '')
  }, [!!edit, !!selectedModel, section, requestCapacity])
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [selected, choose] = useState(
    () => new URLSearchParams(window.location.search).get('service') || ''
  )
  const isModel = section === 'models'
  const ready = (services.data?.items || []).filter(o => phase(o) === 'Ready')
  if (section === 'playground')
    links.forEach(l =>
      ready.push({
        metadata: { uid: l.uid, name: `linked.${l.service}`, namespace: ns },
        link: l,
      })
    )
  const service = selected ? ready.find(o => name(o) === selected) : ready[0]
  const list = (isModel ? models : services).data?.items || []
  const current = !isModel && list.find(o => o.metadata.uid === detail)
  const url = root + (isModel ? '/aimodels' : '/inferenceservices')
  const issue =
    error || models.error || services.error || pvc.error || pools.error
  async function act(o, spec, remove = false, newID = edit?.id) {
    if (busy) return
    warn('')
    if (
      remove &&
      !(await confirmAction(
        `删除项目 ${ns} 中的${
          isModel ? '模型登记（保留 PVC）' : '推理服务和关联工作负载'
        } ${name(o)}？`
      ))
    )
      return
    wait(true)
    try {
      const path = url + (o ? `/${name(o)}` : '')
      if (remove)
        await call('delete', path, {
          kind: 'DeleteOptions',
          apiVersion: 'v1',
          preconditions: {
            uid: o.metadata.uid,
            resourceVersion: o.metadata.resourceVersion,
          },
        })
      else if (o)
        await call('patch', path, {
          metadata: { resourceVersion: o.metadata.resourceVersion },
          spec,
        })
      else
        await call('post', path, {
          apiVersion: 'compute.douheng.cn/v1alpha1',
          kind: isModel ? 'AIModel' : 'InferenceService',
          metadata: {
            name: newID,
            namespace: ns,
            annotations: { 'kubesphere.io/creator': globals.user?.username },
          },
          spec,
        })
      if (!remove) mark(o ? name(o) : newID)
      else if (remove && name(o) === submitted) mark('')
      set(null)
      reload()
    } catch (e) {
      warn(fail(e))
    } finally {
      wait(false)
    }
  }
  if ((!isModel && !services.data) || (isModel && !models.data))
    return <section>{issue || '正在读取模型和服务…'}</section>
  if (['inference', 'playground'].includes(section))
    return (
      <section>
        <h2>
          {pages[section]}
          {ready.length > 0 && (
            <select
              aria-label="选择服务"
              value={service ? name(service) : ''}
              onChange={e => choose(e.target.value)}
            >
              {!service && <option value="">所选服务未就绪，请重新选择</option>}
              {ready.map(o => (
                <option key={name(o)} value={name(o)}>
                  {o.link ? `${o.link.model} · ${o.link.service}` : name(o)}
                </option>
              ))}
            </select>
          )}
        </h2>
        {!service ? (
          <p>
            当前服务未就绪，<Link to={`${base}/serving`}>查看推理服务 →</Link>
          </p>
        ) : section === 'inference' ? (
          <Metrics url={`${api}/metrics/${name(service)}`} time={time} />
        ) : (
          <Chat
            key={service.metadata.uid}
            service={service}
            url={`${api}/chat/${name(service)}`}
          />
        )}
      </section>
    )
  const linked = (
    <LinkedServices {...{ links, ns, base }} admin={defaults.admin} />
  )
  if (!defaults.image)
    return (
      <section>
        {!links.length && (
          <p>项目 {ns} 尚未接入服务，请切换项目或联系管理员。</p>
        )}
        {linked}
      </section>
    )
  const spec = edit?.spec || {}
  const candidates =
    selectedModel && section === 'serving'
      ? plans(
          nodes || [],
          pools.data?.items || [],
          selectedModel,
          engines,
          quotas.data?.items
        )
      : []
  const usable = candidates.filter(p => p.nodes.length && !p.issues.length)
  const choice = preferred ? usable.find(p => p.key === preferred) : usable[0]
  const modelInfo = selectedModel?.status
  const estimate =
    choice &&
    memoryEstimate(
      modelInfo,
      choice.cards,
      choice.context,
      concurrency,
      choice.minMemory
    )
  const gib = bytes => (bytes / 2 ** 30).toFixed(2) + ' GiB'
  const compatible = engines.filter(
    r =>
      r.id &&
      (spec.resource === 'huawei.com/npu'
        ? r.device === 'npu' && r.arch === 'arm64'
        : r.device === 'gpu') &&
      nodes.some(
        n =>
          n.pool === spec.pool &&
          n.model === spec.gpu &&
          (r.arch === 'multi' || n.arch === r.arch)
      )
  )
  const pinned =
    compatible.find(r => r.id === spec.runtime) ||
    (!spec.runtime && compatible[0])
  const legacyGPU =
    (!spec.resource || spec.resource === 'nvidia.com/gpu') &&
    !primary &&
    !spec.runtime
  const serviceID = selectedModel
    ? `${name(selectedModel).slice(0, 36)}-api`
    : ''
  const existing = list.find(o => name(o) === serviceID)
  const claims = (pvc.data?.items || []).filter(
    v => v.status?.phase === 'Bound' || v.status?.phase === 'Pending'
  )
  const last = list.find(o => name(o) === submitted)
  const progress = last && phase(last)
  function field(k, label, options, type = 'text', min, max) {
    return (
      <label>
        {label}
        {options ? (
          <select
            required
            value={spec[k] ?? ''}
            onChange={e =>
              set({
                ...edit,
                spec: {
                  ...spec,
                  [k]: e.target.value,
                  ...(k === 'pool'
                    ? { gpu: '', resource: undefined, runtime: undefined }
                    : {}),
                },
              })
            }
          >
            <option value="">请选择</option>
            {options.map(v => (
              <option key={v.id || v} value={v.id || v}>
                {v.label || v}
              </option>
            ))}
          </select>
        ) : (
          <input
            required={
              !['directory', 'sha256', 'precision', 'parameters'].includes(k)
            }
            type={type}
            min={min}
            max={max}
            value={spec[k] ?? ''}
            onChange={e =>
              set({
                ...edit,
                ...(k === 'directory' && !edit.original && !edit.named
                  ? {
                      id:
                        e.target.value
                          .split('/')
                          .filter(Boolean)
                          .pop()
                          ?.toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')
                          .slice(0, 40)
                          .replace(/^-|-$/g, '') || '',
                    }
                  : {}),
                spec: {
                  ...spec,
                  [k]:
                    type === 'number' ? Number(e.target.value) : e.target.value,
                  ...(k === 'cards'
                    ? { parallel: Number(e.target.value) }
                    : {}),
                },
              })
            }
          />
        )}
      </label>
    )
  }
  const options = choices(nodes, spec.pool).filter(
    o => o.resource === (spec.resource || 'nvidia.com/gpu')
  )
  return (
    <section>
      <h2>
        {pages[section]} · {list.length}
        <button
          disabled={!isModel && !models.data}
          className={styles.primary}
          onClick={() =>
            set({
              id: '',
              spec: isModel
                ? {
                    version: 'v1',
                    claim: claims.length === 1 ? name(claims[0]) : '',
                  }
                : {
                    ...initial,
                    model: selectedModel ? name(selectedModel) : '',
                  },
            })
          }
        >
          {isModel ? '＋ 导入模型' : '自定义部署'}
        </button>
      </h2>
      {!isModel && !edit && linked}
      {submitted && (
        <div role="status" className={styles.guide}>
          <b>
            {submitted} · {phases[progress] || '提交成功，正在同步'}
          </b>
          {(progress === 'Starting' && launchStage[last?.status?.stage]) ||
            last?.status?.message ||
            (progress === 'Stopped'
              ? '已停止'
              : progress === 'Stopping'
              ? '正在释放副本'
              : progress === 'Ready'
              ? '已就绪'
              : isModel
              ? '正在检查目录及权重文件'
              : '正在创建副本、调度和加载模型')}
          {progress === 'Ready' && (
            <Link
              to={{
                pathname: base + (isModel ? '/serving' : '/playground'),
                search: `?${isModel ? 'model' : 'service'}=${submitted}`,
                state: { project: ns },
              }}
            >
              {isModel ? '选择部署方案 →' : '在线对话与 API →'}
            </Link>
          )}
          <button onClick={reload}>刷新进度</button>
        </div>
      )}
      {isModel && (
        <p>
          从项目存储导入已有模型，不上传或复制权重。校验完成后可一键部署。
          {pvc.data &&
            !claims.length &&
            '当前项目没有可用存储卷，请先将模型目录绑定为本项目的 PVC。'}
        </p>
      )}
      {!isModel && models.data && !edit && (
        <div className={styles.guide}>
          <b>快速部署</b>
          {selectedModel?.status.localNode && (
            <small>
              本地模型卷仅限 {selectedModel.status.localNode}
              ，跨节点部署请导入共享存储。
            </small>
          )}
          {!readyModels.length ? (
            <Link to={`${base}/models`}>请先导入并校验模型 →</Link>
          ) : (
            <>
              <select
                aria-label="快速部署模型"
                value={selectedModel ? name(selectedModel) : ''}
                onChange={e => {
                  pick(e.target.value)
                  prefer('')
                }}
              >
                {!selectedModel && (
                  <option value="" disabled>
                    请选择就绪模型
                  </option>
                )}
                {readyModels.map(m => (
                  <option key={name(m)} value={name(m)}>
                    {modelTitle(m)}
                  </option>
                ))}
              </select>
              {selectedModel &&
                (existing ? (
                  <span>
                    同名服务 {serviceID} 已存在，请查看下方列表或自定义部署。
                  </span>
                ) : (
                  <>
                    <small>
                      {[
                        modelInfo.architecture,
                        modelInfo.dtype,
                        modelInfo.quantization,
                        modelInfo.weightBytes &&
                          `${(modelInfo.weightBytes / 2 ** 30).toFixed(
                            2
                          )} GiB 权重`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                    {(usable.length > 1 || preferred) && (
                      <select
                        aria-label="选择部署方案"
                        value={preferred}
                        onChange={e => prefer(e.target.value)}
                      >
                        <option value="">自动推荐</option>
                        {preferred && !choice && (
                          <option value={preferred} disabled>
                            原方案已不可用，请重新选择
                          </option>
                        )}
                        {usable.map(p => (
                          <option key={p.key} value={p.key}>
                            {p.title} · {p.gpu} × {p.cards} · {p.arch}
                          </option>
                        ))}
                      </select>
                    )}
                    {choice ? (
                      <span>
                        {preferred ? '已选' : '推荐'} {choice.title} ·{' '}
                        {choice.gpu} × {choice.cards} · 候选节点{' '}
                        {choice.nodes.join('、')} · 引擎{' '}
                        {choice.runtime || '默认 vLLM'} · 服务 {serviceID}
                      </span>
                    ) : (
                      <span className={styles.note}>
                        {!pools.data
                          ? '正在核对资源池'
                          : !nodes?.length
                          ? '未取得节点容量，请刷新或核对权限'
                          : candidates
                              .map(c => c.issues.join('；'))
                              .join('；') ||
                            '没有可用的授权资源池，请检查项目与节点归属'}
                      </span>
                    )}
                    <button
                      className={styles.primary}
                      disabled={busy || !choice || submitted === serviceID}
                      onClick={() =>
                        act(
                          null,
                          quickSpec(choice, name(selectedModel)),
                          false,
                          serviceID
                        )
                      }
                    >
                      一键部署
                    </button>
                    <small>
                      单副本 · {choice?.context || 4096} 上下文 ·
                      仅集群内访问。按权重不超过显存的 70%
                      估算卡数，实际依赖模型并行支持、配额和调度结果。
                    </small>
                    {choice &&
                      (estimate ? (
                        <div>
                          <label>
                            估算并发
                            <select
                              aria-label="估算并发"
                              value={concurrency}
                              onChange={e =>
                                setConcurrency(Number(e.target.value))
                              }
                            >
                              {[1, 2, 4, 8, 16, 32].map(n => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </label>
                          <small>
                            每卡估算 · 权重 {gib(estimate.weights)} · KV 缓存{' '}
                            {gib(estimate.cache)} · 最小单卡显存{' '}
                            {gib(choice.minMemory)}
                          </small>
                          <small
                            className={
                              estimate.margin <= 0 ? styles.note : undefined
                            }
                          >
                            {estimate.margin <= 0
                              ? '显存预算不足，建议减少并发、缩短上下文或增加卡数'
                              : '90% 显存预算内剩余 ' + gib(estimate.margin)}
                          </small>
                          <small>
                            按权重均分、每路占满上下文和 16 位 KV
                            缓存估算，未扣除引擎与多模态开销。并发仅用于评估，不修改部署参数。
                          </small>
                        </div>
                      ) : (
                        <small>
                          模型结构信息不足或缓存布局不适用，仅按权重估算。旧模型可重新扫描。
                        </small>
                      ))}
                    {choice && Number.isFinite(choice.quota) && (
                      <small>项目可申请 {choice.quota} 卡</small>
                    )}
                    {choice && quotas.error && (
                      <small>未能读取项目配额，提交后由集群校验。</small>
                    )}
                    {choice && modelInfo.quantization && (
                      <small>
                        请确认引擎支持 {modelInfo.quantization}{' '}
                        量化，权重大小不等于运行时显存。
                      </small>
                    )}
                    {choice && candidates.some(p => p.issues.length) && (
                      <details>
                        <summary>其他方案不可用的原因</summary>
                        {candidates
                          .map(p => p.issues.join('；'))
                          .filter(Boolean)
                          .join('；')}
                      </details>
                    )}
                    {selectedModel.status.chatTemplate === false && (
                      <small>未发现常见对话模板，请先核对分词器配置。</small>
                    )}
                  </>
                ))}
            </>
          )}
        </div>
      )}
      {issue && (
        <div role="alert" className={styles.warning}>
          {issue}
        </div>
      )}
      {edit && (
        <form
          className={styles.fields}
          onSubmit={e => {
            e.preventDefault()
            if (!isModel && !pinned && !legacyGPU)
              return warn('请先登记匹配设备和架构的推理引擎')
            const deployment = pinned ? { ...spec, runtime: pinned.id } : spec
            act(
              edit.original,
              isModel
                ? {
                    ...spec,
                    parameters: spec.parameters || null,
                    precision: spec.precision || null,
                  }
                : edit.original?.spec.replicas === 0
                ? { ...deployment, replicas: 0, resumeReplicas: spec.replicas }
                : deployment
            )
          }}
        >
          <label>
            {isModel ? '模型标识（小写英文、数字、连字符）' : '服务名称'}
            <input
              disabled={!!edit.original}
              required
              maxLength={40}
              pattern={'[a-z0-9]([a-z0-9\\-]*[a-z0-9])?'}
              value={edit.id}
              onChange={e => set({ ...edit, id: e.target.value, named: true })}
            />
          </label>
          {isModel ? (
            <>
              {field('version', '模型版本')}
              {field(
                'claim',
                '模型所在存储卷',
                claims.map(v => ({
                  id: name(v),
                  label: `${name(v)} · ${v.spec.storageClassName ||
                    '静态卷'} · ${v.status.phase}`,
                }))
              )}
              {field('directory', '相对目录（留空扫描卷根目录）')}
              <details className={styles.advanced}>
                <summary>可选信息与完整性校验</summary>
                <div className={styles.fields}>
                  {field('parameters', '参数量（如 32B）')}
                  {field('precision', '权重精度（如 FP16）')}
                  {field('sha256', '预期目录 SHA-256（选填）')}
                </div>
              </details>
              <small className={styles.wide}>
                例如权重位于卷内 models/qwen/config.json，填写
                models/qwen。每个版本单独登记，扫描
                config.json、权重分片并计算目录摘要。模型使用期间请勿修改文件。
              </small>
            </>
          ) : (
            <>
              {field(
                'model',
                '就绪模型',
                (models.data?.items || [])
                  .filter(o => phase(o) === 'Ready')
                  .map(o => ({ id: name(o), label: modelTitle(o) }))
              )}
              {field(
                'pool',
                '资源池',
                (pools.data?.items || [])
                  .filter(o => o.enabled)
                  .map(o => ({ id: o.name, label: o.title || o.name }))
              )}
              <DeviceSelect
                nodes={nodes}
                spec={spec}
                onChange={device =>
                  set({
                    ...edit,
                    spec: { ...spec, ...device, runtime: undefined },
                  })
                }
              />
              {spec.gpu &&
                (compatible.length ? (
                  <label>
                    推理引擎
                    <select
                      required
                      value={pinned?.id || ''}
                      onChange={e =>
                        set({
                          ...edit,
                          spec: { ...spec, runtime: e.target.value },
                        })
                      }
                    >
                      <option value="" disabled>
                        请选择匹配的引擎
                      </option>
                      {compatible.map(r => (
                        <option value={r.id} key={r.id}>
                          {r.id} · {r.framework} · {r.arch}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <small>
                    {legacyGPU
                      ? '使用默认 NVIDIA 推理镜像'
                      : '没有匹配的推理镜像，请联系管理员'}
                  </small>
                ))}
              {field('cards', '每副本卡数 / 张量并行度', null, 'number', 1, 16)}
              <div className={styles.wide}>
                <b>共申请 {spec.cards * spec.replicas} 张加速卡</b>
                {spec.resource === 'huawei.com/npu' && (
                  <small>请确认推理镜像支持 950DT 和 vLLM Ascend。</small>
                )}
                {spec.gpu &&
                  options
                    .filter(x => x.model === spec.gpu)
                    .map(x => (
                      <small key={x.model} className={styles.note}>
                        {x.max < spec.cards
                          ? '单节点余量不足，无法放下单个副本'
                          : x.free != null &&
                            x.free < spec.cards * spec.replicas
                          ? '当前总余量不足，部分副本可能等待调度'
                          : `单节点最大余量 ${x.max} 卡，实际调度还受配额与节点限制影响`}
                      </small>
                    ))}
              </div>
              {field(
                'replicas',
                edit.original?.spec.replicas === 0 ? '启动后副本数' : '副本数',
                null,
                'number',
                1,
                64
              )}
              {field('context', '最大上下文', null, 'number', 128, 1048576)}
              {field('memory', '显存利用上限（%）', null, 'number', 10, 99)}
              {field('dtype', '数据类型', [
                'auto',
                'float16',
                'bfloat16',
                'float32',
              ])}
              {field('access', '访问方式', [
                'ClusterIP',
                'NodePort',
                'Ingress',
              ])}
              {spec.access === 'Ingress' && field('host', '访问域名')}
              <small className={styles.wide}>
                资源不足时副本将等待调度。滚动更新可能短暂中断单副本服务。
                {spec.access !== 'ClusterIP' &&
                  '外部访问不自带鉴权，需配置访问控制。'}
              </small>
            </>
          )}
          <div className={styles.actions}>
            <button disabled={busy} className={styles.primary}>
              {isModel && !edit.original ? '导入并校验' : '保存'}
            </button>
            <button type="button" onClick={() => set(null)}>
              取消
            </button>
          </div>
        </form>
      )}
      {isModel && services.error && (
        <p>无法确认模型引用关系，编辑和删除暂不可用。</p>
      )}
      {current && (
        <ServiceDetail
          key={detail}
          item={current}
          {...{ cluster, ns, base, time, nodes }}
          admin={defaults.admin}
          close={() => showDetail('')}
        />
      )}
      <table>
        <thead>
          <tr>
            {(isModel
              ? [
                  '模型 / 版本',
                  '存储位置',
                  '精度 / 参数量',
                  '扫描结果',
                  '状态',
                  '操作',
                ]
              : [
                  '服务 / 模型',
                  '资源池 / 型号',
                  '就绪副本',
                  '访问地址',
                  '状态',
                  '操作',
                ]
            ).map(x => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map(o => {
            const d = o.spec
            const s = o.status || {}
            const id = name(o)
            const used =
              isModel &&
              (!services.data ||
                services.data.items.some(v => v.spec.model === id))
            return (
              <tr key={o.metadata.uid}>
                <td>
                  <b>{id}</b>
                  {!isModel && (
                    <button onClick={() => showDetail(o.metadata.uid)}>
                      服务详情
                    </button>
                  )}
                  <small>
                    {isModel
                      ? [d.version, s.architecture].filter(Boolean).join(' · ')
                      : d.model}
                  </small>
                </td>
                {isModel ? (
                  <>
                    <td>
                      {d.claim}/{d.directory}
                      {s.localNode && <small>本地卷 · {s.localNode}</small>}
                    </td>
                    <td>
                      {s.dtype || d.precision || '—'} / {d.parameters || '—'}
                      {s.quantization && <small>量化 · {s.quantization}</small>}
                      {s.maxContext > 0 && (
                        <small>上下文上限 {s.maxContext} tokens</small>
                      )}
                    </td>
                    <td>
                      {s.files
                        ? `${(s.bytes / 2 ** 30).toFixed(2)} GiB · ${
                            s.files
                          } 个文件`
                        : '—'}
                      {s.weightBytes > 0 && (
                        <small>
                          权重 {(s.weightBytes / 2 ** 30).toFixed(2)} GiB ·{' '}
                          {s.chatTemplate
                            ? '检测到对话模板'
                            : '未发现常见对话模板'}
                        </small>
                      )}
                      {s.digest && (
                        <details>
                          <summary>SHA-256</summary>
                          <code style={{ overflowWrap: 'anywhere' }}>
                            {s.digest}
                          </code>
                        </details>
                      )}
                    </td>
                  </>
                ) : (
                  <>
                    <td>
                      {d.pool} · {d.gpu}
                      <small>
                        {d.cards} 卡 / 副本 · {d.runtime || '默认引擎'}
                      </small>
                    </td>
                    <td>
                      {s.ready || 0} / {d.replicas}
                      <small>
                        已更新 {s.updated ?? '—'} · 可用 {s.available ?? '—'}
                      </small>
                    </td>
                    <td>
                      {phase(o) === 'Ready' ? (
                        <details>
                          <summary>调用示例</summary>
                          <small>集群内 OpenAI 兼容接口</small>
                          <code
                            style={{ overflowWrap: 'anywhere' }}
                          >{`curl http://ai-${id}.${ns}.svc:8000/v1/chat/completions -H 'Content-Type: application/json' -d '${JSON.stringify(
                            {
                              model: id,
                              messages: [{ role: 'user', content: '你好' }],
                            }
                          )}'`}</code>
                        </details>
                      ) : null}
                      {s.endpoint || '—'}
                      <small>
                        {s.nodePort ? `节点端口 ${s.nodePort}` : d.access}
                      </small>
                    </td>
                  </>
                )}
                <td>
                  <b
                    className={
                      phase(o) === 'Ready' ? styles.ready : styles.note
                    }
                  >
                    {(phase(o) === 'Starting' && launchStage[s.stage]) ||
                      phases[phase(o)] ||
                      '同步中'}
                  </b>
                  <small>
                    {['ImagePullBackOff', 'ErrImagePull'].includes(s.message)
                      ? '无法拉取扫描镜像，请检查项目拉取凭据或在目标节点预载镜像。'
                      : s.message}
                  </small>
                  {isModel && phase(o) === 'Ready' && (
                    <Link
                      to={{
                        pathname: `${base}/serving`,
                        search: `?model=${id}`,
                        state: { project: ns },
                      }}
                    >
                      部署此模型 →
                    </Link>
                  )}
                  {!isModel && phase(o) === 'Ready' && (
                    <div className={styles.actions}>
                      <Link to={`${base}/playground?service=${id}`}>体验</Link>
                      {defaults.admin && (
                        <Link to={`${base}/inference?service=${id}`}>监控</Link>
                      )}
                    </div>
                  )}
                </td>
                <td>
                  <div className={styles.actions}>
                    <button
                      disabled={busy || used || (!isModel && !models.data)}
                      onClick={() =>
                        set({
                          id,
                          original: o,
                          spec: {
                            ...d,
                            ...(!isModel && !d.replicas
                              ? { replicas: d.resumeReplicas || 1 }
                              : {}),
                          },
                        })
                      }
                    >
                      编辑
                    </button>
                    {isModel ? (
                      <button
                        disabled={busy}
                        onClick={() => act(o, { rescan: String(Date.now()) })}
                      >
                        重新扫描
                      </button>
                    ) : (
                      <>
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(
                              o,
                              d.replicas
                                ? { replicas: 0, resumeReplicas: d.replicas }
                                : { replicas: d.resumeReplicas || 1 }
                            )
                          }
                        >
                          {d.replicas ? '停止' : '启动'}
                        </button>
                        <button
                          disabled={busy || !d.replicas}
                          onClick={() =>
                            act(o, { restart: String(Date.now()) })
                          }
                        >
                          重启
                        </button>
                      </>
                    )}
                    <button
                      className={styles.danger}
                      title={
                        used
                          ? services.data
                            ? '请先移除引用此模型的服务'
                            : '无法确认模型引用关系'
                          : ''
                      }
                      disabled={busy || used}
                      onClick={() => act(o, null, true)}
                    >
                      删除
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!list.length && (
        <p>
          {isModel
            ? '暂无模型，请点击「导入模型」选择项目存储卷。'
            : '暂无服务。模型校验通过后，选择快速部署或自定义部署。'}
        </p>
      )}
    </section>
  )
}

function Metrics({ url, time }) {
  const { data, error } = useData(url, time)
  const [period, range] = useState('1h')
  const [key, pick] = useState('output')
  const trend = useData(
    data?.metrics &&
      Object.keys(data.metrics).length &&
      `${url}?period=${period}`,
    time
  )
  const points = (trend.data?.series?.[key] || []).map(
    ([timestamp, value]) => ({
      timestamp: timestamp * 1000,
      value: value == null ? null : Number(value.toFixed(2)),
    })
  )
  const labels = {
    running: ['并发请求', ''],
    waiting: ['等待请求', ''],
    rps: ['成功请求', ' 次/s'],
    input: ['输入', ' Token/s'],
    output: ['输出', ' Token/s'],
    ttft: ['平均首 Token 延迟', ' ms'],
    ttftP95: ['首 Token 延迟 P95', ' ms'],
    tpot: ['平均输出间隔', ' ms'],
    gapP95: ['输出间隔 P95', ' ms'],
    requestTpot: ['按请求平均每 Token 耗时', ' ms'],
    cache: ['KV Cache', '%'],
    errors: ['请求失败率', '%'],
  }
  return (
    <>
      <small>请求速率、吞吐与延迟按最近 5 分钟计算，其余为当前采样。</small>
      {error ||
        (!data
          ? '加载中…'
          : !Object.keys(data.metrics).length
          ? '暂无指标，请检查 ServiceMonitor 和采集目标。'
          : null)}
      <div className={styles.aiStats}>
        {Object.entries(labels).map(([k, [text, unit]]) => (
          <div key={k}>
            {text}
            <strong>
              {data?.metrics?.[k] == null
                ? '—'
                : Number(data.metrics[k].toFixed(2)) + unit}
            </strong>
          </div>
        ))}
      </div>
      <h2>
        服务趋势
        <div className={styles.actions}>
          <select
            aria-label="服务指标"
            value={key}
            onChange={e => pick(e.target.value)}
          >
            {Object.entries(labels).map(([id, v]) => (
              <option key={id} value={id}>
                {v[0]}
                {v[1]}
              </option>
            ))}
          </select>
          <select
            aria-label="监控周期"
            value={period}
            onChange={e => range(e.target.value)}
          >
            {['1h', '6h', '24h'].map(x => (
              <option key={x} value={x}>
                最近 {parseInt(x, 10)} 小时
              </option>
            ))}
          </select>
        </div>
      </h2>
      {points.some(t => t.value != null) ? (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={points} margin={{ right: 32, top: 12 }}>
            <CartesianGrid vertical={false} stroke="#e8eef5" />
            <XAxis
              dataKey="timestamp"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={x => new Date(x).toTimeString().slice(0, 5)}
            />
            <YAxis />
            <Tooltip labelFormatter={x => new Date(x).toLocaleString()} />
            <Line
              type="linear"
              name={labels[key][0]}
              unit={labels[key][1]}
              dataKey="value"
              stroke="#008563"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <p>{trend.error || '当前时段暂无可用趋势样本'}</p>
      )}
    </>
  )
}
