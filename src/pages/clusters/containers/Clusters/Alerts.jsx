import React, { useState } from 'react'
import { Button } from '@kube-design/components'
import { Link } from 'react-router-dom'
import { api, nativeCall } from './nativeApi'
import styles from './fleet.scss'

const labels = { cpu: 'CPU 使用率', ram: '内存使用率', missing: '节点指标缺失' }
const when = t => new Date(t * 1000).toLocaleString()
export default function Alerts({ member, data, refresh }) {
  const { events, policy, manage, revision } = data
  const [confirm, review] = useState(false)
  const [draft, set] = useState(null)
  const [busy, lock] = useState(false)
  const [msg, show] = useState('')
  const list = events || []
  const active = list.filter(a => !a.end)
  async function save(payload) {
    lock(true)
    try {
      const result = await nativeCall('put', `${api}/${member.uid}/alerts`, {
        revision,
        ...payload,
      })
      if (!result.saved) throw new Error('请刷新核对状态')
      set(null)
      review(false)
      show(
        payload.notify !== undefined
          ? '通知设置已更新'
          : payload.ack
          ? '已确认告警'
          : '告警规则已保存'
      )
      refresh()
    } catch (e) {
      show(e.status === 409 ? '告警已更新，请刷新后重试' : e.message)
    } finally {
      lock(false)
    }
  }
  const render = a => (
    <div className={styles.tools} key={a.kind + a.start}>
      <strong style={{ color: a.end ? '#52667c' : '#bb5118' }}>
        {labels[a.kind]} ·{' '}
        {a.end
          ? a.closed
            ? '规则变更关闭'
            : '已恢复'
          : a.acknowledged
          ? '已确认'
          : '告警中'}
      </strong>
      <span>
        {when(a.start)} {a.end ? ` → ${when(a.end)}` : ''}
      </span>
      {a.acknowledged && <span>确认人 {a.acknowledged}</span>}
      {manage && !a.acknowledged && !a.end && (
        <Button
          disabled={busy}
          onClick={() => save({ ack: a.kind, start: a.start })}
        >
          确认告警
        </Button>
      )}
    </div>
  )
  return (
    <div className={styles.alerts}>
      <div className={styles.tools}>
        <strong>告警管理 · 活跃 {active.length}</strong>
        <span>
          {policy.enabled
            ? `CPU ≥ ${policy.cpu}% · 内存 ≥ ${policy.ram}% · 指标缺失 · 连续 ${policy.consecutive} 次`
            : '规则未启用'}
        </span>
        {manage && !draft && (
          <Button
            disabled={busy}
            onClick={() => {
              show('')
              set(
                policy.cpu
                  ? policy
                  : { enabled: true, cpu: 80, ram: 85, consecutive: 3 }
              )
            }}
          >
            编辑告警规则
          </Button>
        )}
      </div>
      {draft && (
        <form
          onSubmit={e => {
            e.preventDefault()
            save({ policy: draft })
          }}
        >
          <p>
            按集群可分配资源计算，每分钟评估。修改规则会关闭当前活跃告警并重新计数。通知转发需单独开启。
          </p>
          <div className={styles.tools}>
            <label>
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={e => set({ ...draft, enabled: e.target.checked })}
              />{' '}
              启用规则
            </label>
            {[
              ['cpu', 'CPU 阈值'],
              ['ram', '内存阈值'],
              ['consecutive', '连续次数'],
            ].map(([k, name]) => (
              <label key={k}>
                {name}{' '}
                <input
                  aria-label={name}
                  type="number"
                  required
                  min="1"
                  max={k === 'consecutive' ? 30 : 100}
                  value={draft[k]}
                  onChange={e =>
                    set({
                      ...draft,
                      [k]: e.target.value === '' ? '' : Number(e.target.value),
                    })
                  }
                />
                {k === 'consecutive' ? ' 次' : '%'}
              </label>
            ))}
            <button type="submit" disabled={busy}>
              保存告警规则
            </button>
            <button type="button" disabled={busy} onClick={() => set(null)}>
              取消编辑
            </button>
          </div>
        </form>
      )}
      {data.relay && (
        <div className={styles.tools}>
          <strong>平台通知 · {data.relay.enabled ? '已开启' : '未开启'}</strong>
          {data.relay.last > 0 && (
            <span>
              {when(data.relay.last)} ·{' '}
              {data.relay.failed ? '最近提交失败' : 'Alertmanager 已接收'}
            </span>
          )}
          {data.canNotify && (
            <>
              <Link to="/settings/notification-configuration">
                通知渠道配置
              </Link>
              {!confirm || confirm.revision !== revision ? (
                <Button
                  disabled={busy || !!draft}
                  onClick={() =>
                    review({ enabled: data.relay.enabled, revision })
                  }
                >
                  {data.relay.enabled ? '关闭转发' : '开启转发'}
                </Button>
              ) : (
                <>
                  <span>
                    {data.relay.enabled
                      ? '停止转发并结束已提交的告警'
                      : '将当前和后续活跃告警转交管理集群的 Alertmanager，可能通知已配置的收件人'}{' '}
                    · {member.name}
                  </span>
                  <Button
                    disabled={busy}
                    onClick={() => save({ notify: !data.relay.enabled })}
                  >
                    确认通知设置
                  </Button>
                  <Button disabled={busy} onClick={() => review(false)}>
                    取消
                  </Button>
                </>
              )}
            </>
          )}
          <p>
            邮件、钉钉、企业微信、Slack 和 Webhook 由平台通知渠道配置。过滤标签
            alerttype=native，cluster={member.name}。接收状态仅表示网关受理。
          </p>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
      {active.map(render)}
      <details>
        <summary>已结束告警 · {list.length - active.length}</summary>
        <div className={styles.scroll}>
          {list.filter(a => a.end).map(render)}
        </div>
      </details>
    </div>
  )
}
