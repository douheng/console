import React from 'react'
import { Link } from 'react-router-dom'
import styles from './index.scss'
import { useData } from './aiData'
import { core } from './schedule'

export const launchStage = {
  Scheduling: '等待调度',
  Preparing: '准备容器与挂载',
  ImageError: '拉取镜像失败，请核对内网地址与拉取凭据',
  StartError: '容器启动失败，请检查引擎日志与设备驱动',
  Loading: '已运行，等待模型健康检查',
}

function ServiceRow({ row, projects, cluster, patch, remove }) {
  const { data, error } = useData(
    row.project && !row.uid && `${core(cluster, row.project)}/services`,
    row.project
  )
  const services = (data?.items || []).filter(
    s =>
      s.spec.clusterIP &&
      s.spec.clusterIP !== 'None' &&
      s.spec.type !== 'ExternalName' &&
      Object.keys(s.spec.selector || {}).length
  )
  const ports = (
    services.find(s => s.metadata.name === row.service)?.spec.ports || []
  ).filter(p => p.protocol === 'TCP')
  return (
    <fieldset className={styles.fields}>
      <label>
        开放项目
        <select
          disabled={!!row.uid}
          required
          value={row.project}
          onChange={e =>
            patch({ project: e.target.value, service: '', port: 0 })
          }
        >
          {projects.map(ns => (
            <option key={ns}>{ns}</option>
          ))}
        </select>
      </label>
      <label>
        集群内 Service
        <select
          required
          disabled={!!row.uid}
          value={row.service}
          onChange={e => patch({ service: e.target.value, port: 0 })}
        >
          <option value="" disabled>
            {error ||
              (!data
                ? '读取服务中…'
                : services.length
                ? '请选择服务'
                : '无符合条件的服务')}
          </option>
          {row.uid ? (
            <option>{row.service}</option>
          ) : (
            services.map(s => (
              <option key={s.metadata.uid}>{s.metadata.name}</option>
            ))
          )}
        </select>
      </label>
      <label>
        HTTP 服务端口
        <select
          required
          value={row.port || ''}
          disabled={!!row.uid}
          onChange={e => patch({ port: Number(e.target.value) })}
        >
          <option value="" disabled>
            请选择端口
          </option>
          {row.uid ? (
            <option>{row.port}</option>
          ) : (
            ports.map(p => <option key={p.port}>{p.port}</option>)
          )}
        </select>
      </label>
      <label>
        API 模型 ID
        <input
          required
          maxLength={160}
          placeholder="与服务实际对外名称一致"
          value={row.model}
          onChange={e => patch({ model: e.target.value })}
        />
      </label>
      <button type="button" onClick={remove}>
        取消登记
      </button>
    </fieldset>
  )
}

export function LinkEditor({ cluster, projects, links = [], onChange }) {
  return (
    <div className={styles.wide} id="linked">
      <h3>接入已有推理服务</h3>
      <p>
        选择项目内提供 /v1/chat/completions 的 HTTP
        服务。仅接入允许项目成员使用的免密流式接口。保存时校验服务与端口，不发送推理请求。取消登记不会停止原服务。
      </p>
      {links.map((row, i) => (
        <ServiceRow
          key={row.uid || i}
          {...{ row, projects, cluster }}
          patch={patch =>
            onChange(links.map((l, j) => (i === j ? { ...l, ...patch } : l)))
          }
          remove={() => onChange(links.filter((l, j) => i !== j))}
        />
      ))}
      <button
        type="button"
        disabled={!projects.length}
        onClick={() =>
          onChange([
            ...links,
            { project: projects[0], service: '', port: 0, model: '' },
          ])
        }
      >
        ＋ 登记已有服务
      </button>
    </div>
  )
}

export function LinkedServices({ links, base, ns, admin }) {
  if (!links.length && !admin) return null
  return (
    <div className={styles.advanced}>
      {admin && <Link to={`${base}/servingConfig#linked`}>接入已有服务 →</Link>}
      {links.map(l => (
        <div className={styles.guide} key={l.uid}>
          <b>{l.model}</b>
          <span>
            外部管理 · {l.service}:{l.port}
          </span>
          <Link
            to={{
              pathname: `${base}/playground`,
              search: `?service=linked.${l.service}`,
              state: { project: ns },
            }}
          >
            在线对话与 API →
          </Link>
        </div>
      ))}
    </div>
  )
}
