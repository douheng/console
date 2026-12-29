import React, { useState, useRef, useEffect } from 'react'
import { getClusterUrl } from 'utils'
import styles from './index.scss'

export async function stream(reader, onChunk) {
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const lines = buffer.split('\n')
    buffer = done ? '' : lines.pop()
    for (const line of lines.filter(l => l.startsWith('data:'))) {
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      if (data) onChunk(JSON.parse(data))
    }
    if (done) throw new Error('推理流提前结束，请检查服务状态')
  }
}

export default function Chat({ url, service }) {
  const [probe, result] = useState('')
  const [testing, test] = useState(false)
  const [copy, feedback] = useState('复制调用命令')
  const link = service.link
  const model = link?.model || service.metadata.name
  const endpoint = link
    ? `http://${link.service}.${service.metadata.namespace}.svc:${link.port}/v1/chat/completions`
    : `http://ai-${service.metadata.name}.${service.metadata.namespace}.svc:8000/v1/chat/completions`
  const command = `curl -sS '${endpoint}' -H 'Content-Type: application/json' -d '${JSON.stringify(
    {
      model,
      messages: [{ role: 'user', content: '你好' }],
      max_tokens: 128,
      stream: false,
    }
  )}'`
  const [history, set] = useState([])
  const [text, input] = useState('')
  const [temp, temperature] = useState(0.7)
  const [limit, max] = useState(512)
  const [stats, show] = useState('')
  const [busy, wait] = useState(false)
  const abort = useRef(null)
  useEffect(() => () => abort.current?.abort(), [])
  async function verify() {
    if (busy) return
    const control = new AbortController()
    abort.current = control
    const timeout = setTimeout(() => control.abort(), 60000)
    const start = performance.now()
    wait(true)
    test(true)
    result('等待接口响应…')
    try {
      const response = await fetch(getClusterUrl(`/${url}`), {
        method: 'POST',
        credentials: 'include',
        signal: control.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: '你好' }],
          max_tokens: 128,
          temperature: 0,
          stream: false,
        }),
      })
      if (!response.ok) {
        result(
          response.status === 409
            ? '服务尚未就绪或已重建，请核对登记信息'
            : response.status === 403
            ? '没有调用权限'
            : `接口未通过（HTTP ${response.status}），请检查模型 ID、服务端口及对话模板`
        )
        return
      }
      const body = await response.json()
      const reply = body?.choices?.[0]?.message?.content
      result(
        typeof reply === 'string' && reply.trim()
          ? `调用成功 · ${Math.round(
              performance.now() - start
            )} ms · ${reply.slice(0, 180)}`
          : '已收到响应，但缺少 OpenAI 格式的文本回复'
      )
    } catch (err) {
      result(
        control.signal.aborted
          ? '测试已停止或超过 60 秒'
          : '未收到有效 JSON，请检查服务及网络'
      )
    } finally {
      clearTimeout(timeout)
      if (!control.signal.aborted || abort.current === control) {
        test(false)
        wait(false)
      }
    }
  }
  async function send(e) {
    e.preventDefault()
    if (!text.trim() || busy) return
    const messages = [...history, { role: 'user', content: text }].slice(-19)
    const start = performance.now()
    let answer = ''
    let first
    let usage
    const control = new AbortController()
    abort.current = control
    wait(true)
    set(messages)
    input('')
    show('等待首个 Token…')
    try {
      const r = await fetch(getClusterUrl(`/${url}`), {
        method: 'POST',
        credentials: 'include',
        signal: control.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          messages,
          temperature: temp,
          max_tokens: limit,
        }),
      })
      if (
        !r.ok ||
        !r.headers.get('content-type')?.includes('text/event-stream')
      )
        throw new Error(
          r.status === 409
            ? '服务尚未就绪或已被重建，请核对登记信息'
            : r.status === 403
            ? '没有使用该项目推理服务的权限'
            : '请求失败，请检查模型 ID、服务、权限与模型对话模板'
        )
      await stream(r.body.getReader(), item => {
        const part = item.choices?.[0]?.delta?.content
        if (item.usage) usage = item.usage
        if (part) {
          if (!first) {
            first = performance.now()
            show('生成中…')
          }
          answer += part
          set([...messages, { role: 'assistant', content: answer }])
        }
      })
      if (!answer) throw new Error('接口没有返回文本，请检查模型是否支持对话')
      const elapsed = performance.now() - start
      show(
        `首 Token ${
          first ? `${Math.round(first - start)} ms` : '—'
        } · 输入 ${usage?.prompt_tokens ??
          '—'} · 输出 ${usage?.completion_tokens ?? '—'} · 平均 ${
          usage?.completion_tokens
            ? `${((1000 * usage.completion_tokens) / elapsed).toFixed(
                1
              )} Token/s`
            : '—'
        } · 总耗时 ${(elapsed / 1000).toFixed(2)} s`
      )
    } catch (err) {
      show(control.signal.aborted ? '已停止' : err.message)
      if (!answer) {
        set(messages.slice(0, -1))
        input(text)
      }
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className={styles.conversation} aria-live="polite">
        {history.length
          ? history.map((m, i) => (
              <div key={i}>
                <strong>{m.role === 'user' ? '我' : model}</strong>
                <div>{m.content}</div>
              </div>
            ))
          : '输入问题，测试模型的对话效果。'}
      </div>
      <small>{stats}</small>
      <form data-editing={busy || !!text} onSubmit={send}>
        {!history.length && (
          <button
            type="button"
            disabled={busy}
            onClick={() => input('你好，请用一句话介绍自己。')}
          >
            填入测试问题
          </button>
        )}
        <textarea
          aria-label="输入问题"
          placeholder="请输入问题"
          disabled={busy}
          maxLength={12000}
          value={text}
          onChange={e => input(e.target.value)}
          rows={4}
          style={{ width: '100%', padding: 12 }}
        />
        <div className={styles.actions}>
          <label>
            温度{' '}
            <input
              type="number"
              min={0}
              max={2}
              step={0.1}
              value={temp}
              onChange={e => temperature(+e.target.value)}
            />
          </label>
          <label>
            最大 Token{' '}
            <input
              type="number"
              min={1}
              max={4096}
              value={limit}
              onChange={e => max(+e.target.value)}
            />
          </label>
          {busy ? (
            <button type="button" onClick={() => abort.current.abort()}>
              停止生成
            </button>
          ) : (
            <button disabled={!text.trim()} className={styles.primary}>
              发送
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              set([])
              show('')
            }}
          >
            清空对话
          </button>
        </div>
      </form>
      <h3>API 调用 · OpenAI 兼容</h3>
      <div className={styles.guide}>
        <button type="button" disabled={busy} onClick={verify}>
          {testing ? '正在测试…' : '测试 API'}
        </button>
        <span>通过平台向模型发送一次“你好”，最多生成 128 个 Token。</span>
        {probe && <span role="status">{probe}</span>}
      </div>
      <p>
        模型名 {model} ·
        在可访问该服务的集群内终端执行。请勿向公网暴露未鉴权的服务。
      </p>
      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {command}
      </pre>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command)
            feedback('已复制')
          } catch {
            feedback('请手动复制上方命令')
          }
        }}
      >
        {copy}
      </button>
    </>
  )
}
