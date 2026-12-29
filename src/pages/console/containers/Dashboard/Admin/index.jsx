// Modified by PanShu contributors in 2026.
/*
 * This file is part of KubeSphere Console.
 * Copyright (C) 2019 The KubeSphere Console Authors.
 *
 * KubeSphere Console is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * KubeSphere Console is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with KubeSphere Console.  If not, see <https://www.gnu.org/licenses/>.
 */

import { release } from 'utils/release'
import React from 'react'
import { Link } from 'react-router-dom'
import { fleetPages } from 'utils/fleetPages'
import { inject, observer } from 'mobx-react'
import ClusterStore from 'stores/cluster'
import { Icon, Loading } from '@kube-design/components'
import { Panel, Text } from 'components/Base'

import PlatformMonitorStore from 'stores/monitoring/platform'
import RolePanel from '../../../../clusters/containers/Clusters/RolePanel'
import Watch from '../../../../clusters/containers/Clusters/Watch'
import Fleet from '../../../../clusters/containers/Clusters/FleetPanel'
import Capabilities from '../../../../clusters/containers/Clusters/Capabilities'
import { memberPage } from '../../../../clusters/containers/Clusters/members'
import {
  nativeCall,
  api,
} from '../../../../clusters/containers/Clusters/nativeApi'

import PlatformStatus from './PlatformStatus'
import History from './History'

import styles from './index.scss'

const MetricTypes = {
  workspace_count: 'kubesphere_workspace_count',
  account_count: 'kubesphere_user_count',
  app_template_count: 'kubesphere_app_template_count',
}

@inject('rootStore')
@observer
export default class AdminDashboard extends React.Component {
  monitorStore = new PlatformMonitorStore()

  state = {}

  load = async () => {
    this.setState({ members: null, partial: false })
    const store = new ClusterStore()
    const [platform, native] = await Promise.all([
      store
        .fetchGrantedList({ limit: -1 })
        .then(() => store.list.data.slice())
        .catch(() => null),
      globals.app.isMultiCluster
        ? nativeCall('get', api)
            .then(r => r.items || [])
            .catch(e => (e.status === 403 ? [] : null))
        : [],
    ])
    if (!this.closed)
      this.setState({
        members: memberPage(
          platform || [],
          native || [],
          1,
          Number.MAX_SAFE_INTEGER
        ).items,
        partial: !platform || !native,
      })
  }

  componentWillUnmount() {
    this.closed = true
  }

  componentDidMount() {
    this.load()
    if (this.props.path === '/dashboard')
      this.monitorStore.fetchMetrics({
        metrics: Object.values(MetricTypes),
      })
  }

  handleClusterClick = () => {
    this.props.rootStore.routing.push('/clusters')
  }

  renderPage(page) {
    const { members, partial } = this.state
    const selected = new URLSearchParams(this.props.search).get('member')
    const { path } = page
    const current =
      members?.find(m => m.memberKey === selected) ||
      members?.find(m => m.isHost) ||
      members?.[0]
    const checks = path === '/cluster-checks'
    const invalid = selected && !members?.some(m => m.memberKey === selected)
    return (
      <>
        <nav className={styles.tabs} aria-label="平台功能">
          <Link to="/dashboard">← 工作台</Link>
          {fleetPages.map(x => (
            <Link
              key={x.path}
              to={
                selected &&
                ['/permission-center', '/cluster-checks'].includes(x.path)
                  ? `${x.path}?member=${encodeURIComponent(selected)}`
                  : x.path
              }
              aria-current={path === x.path ? 'page' : undefined}
            >
              {x.title}
            </Link>
          ))}
        </nav>
        {partial && (
          <button onClick={this.load}>部分集群信息加载失败，点击重试</button>
        )}
        {!members ? (
          <Loading spinning />
        ) : !members.length ? (
          <p>暂无可访问的集群</p>
        ) : (
          <>
            {path === '/monitor-board' && <Watch members={members} />}
            {path === '/alert-center' && <Watch members={members} alertsOnly />}
            {path === '/fleet-resources' && <Fleet members={members} />}
            {(checks || path === '/permission-center') &&
              (invalid ? (
                <p>
                  此集群不可用或无访问权限。<Link to={path}>重新选择集群</Link>
                </p>
              ) : (
                <>
                  <div className={styles.picker}>
                    <h2>{page.title}</h2>
                    <label>
                      {checks ? '检测集群' : '授权集群'}{' '}
                      <select
                        value={current.memberKey}
                        onChange={e =>
                          this.props.rootStore.routing.push(
                            `${path}?member=${encodeURIComponent(
                              e.target.value
                            )}`
                          )
                        }
                      >
                        {members.map(m => (
                          <option key={m.memberKey} value={m.memberKey}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Link to={current.entry}>进入集群 →</Link>
                  </div>
                  {checks ? (
                    <Capabilities
                      key={current.memberKey}
                      member={current}
                      standalone
                    />
                  ) : (
                    <RolePanel key={current.memberKey} member={current} />
                  )}
                </>
              ))}
          </>
        )}
      </>
    )
  }

  render() {
    const page = fleetPages.find(x => x.path === this.props.path)
    if (page) return this.renderPage(page)
    const { isLoading } = this.monitorStore
    const { members, partial } = this.state
    const native = members?.filter(m => m.mode === 'native') || []
    const version = release(globals.ksConfig?.productVersion)
    return (
      <Loading spinning={isLoading}>
        <>
          <Panel className={styles.info} title={t('PLATFORM_INFORMATION')}>
            <Text title={version} description={t('PLATFORM_VERSION')} />
            <Text
              title={members ? members.length : '…'}
              description={partial ? '已加载集群' : t('CLUSTER_PL')}
              onClick={this.handleClusterClick}
            />
            {native.length > 0 && (
              <Text
                title={native.length}
                description="其中原生成员"
                onClick={this.handleClusterClick}
              />
            )}
          </Panel>
          {partial && (
            <button onClick={this.load}>部分集群信息加载失败，点击重试</button>
          )}
          {members?.length > 0 && (
            <div className={styles.heading}>
              <h3>集群概览</h3>
              <Link to="/clusters">管理全部集群 →</Link>
            </div>
          )}
          <div className={styles.members}>
            {members?.map(m => (
              <Link
                key={m.memberKey}
                to={m.entry}
                aria-label={`进入集群 ${m.name}`}
              >
                <div className={styles.identity}>
                  <div className={styles.badge}>
                    <Icon name="cluster" size={32} />
                  </div>
                  <div>
                    <strong title={m.name}>{m.name}</strong>
                    <small>
                      {m.isHost
                        ? '主集群'
                        : m.mode === 'native'
                        ? '原生成员'
                        : '增强成员'}
                    </small>
                  </div>
                  <span className={m.isReady ? styles.ready : styles.pending}>
                    {m.isReady ? '就绪' : '未就绪'}
                  </span>
                </div>
                <footer>
                  <span>
                    {m.kubernetesVersion || m.k8sVersion || 'Kubernetes'}
                    {m.nodeCount != null && m.nodeCount !== '-'
                      ? ` · ${m.nodeCount} 个节点`
                      : ''}
                  </span>
                  <b>进入集群 →</b>
                </footer>
              </Link>
            ))}
          </div>
          <div className={styles.heading}>
            <h3>快捷操作</h3>
          </div>
          <nav className={styles.shortcuts} aria-label="快捷操作">
            {fleetPages.map(x => (
              <Link key={x.path} to={x.path}>
                <Icon name={x.icon} size={24} />
                <strong>{x.title}</strong>
                <span>→</span>
                <small>{x.desc}</small>
              </Link>
            ))}
          </nav>
          <Panel className={styles.status} title={t('PLATFORM_RESOURCES')}>
            <PlatformStatus metrics={this.monitorStore.data} />
          </Panel>
          <Panel title={t('RECENT_ACCESS')}>
            {members && <History members={members} />}
          </Panel>
        </>
      </Loading>
    )
  }
}
