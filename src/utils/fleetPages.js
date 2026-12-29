export const fleetPages = [
  {
    path: '/monitor-board',
    title: '监控大屏',
    icon: 'monitor',
    desc: '集群状态与资源用量',
  },
  {
    path: '/alert-center',
    title: '告警中心',
    icon: 'bell',
    desc: '跨集群告警与事件确认',
  },
  {
    path: '/permission-center',
    title: '权限管理',
    icon: 'role',
    desc: '成员角色与账号授权',
  },
  {
    path: '/fleet-resources',
    title: '全局资源',
    icon: 'application',
    desc: '资源检索、拓扑与诊断',
  },
  {
    path: '/cluster-checks',
    title: '集群能力',
    icon: 'dashboard',
    desc: '接入检测与变更记录',
  },
]

export function platformNavs(navs, isAdmin) {
  if (!isAdmin) return navs
  return navs.concat({
    name: 'monitor-board',
    title: '多集群中心',
    icon: 'monitor',
    desc: '统一查看集群监控、告警与资源，管理成员权限。',
  })
}
