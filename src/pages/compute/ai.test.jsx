import React from 'react'
import { render, unmountComponentAtNode } from 'react-dom'
import { act, Simulate } from 'react-dom/test-utils'
import { MemoryRouter } from 'react-router-dom'
import { TextDecoder, TextEncoder } from 'util'
import AI from './AI'
import { summarize, exportSheet, csvReport, advice } from './Accounting'
import { stream } from './Chat'
import { call } from './schedule'

jest.mock('utils/events', () => ({ eventKeys: {} }))

test('preserves the usage API message for plain text failures', async () => {
  const error = {
    status: 503,
    message: '计量查询失败，请检查 Prometheus 和记录规则',
  }
  global.request = {
    get: (url, params, options, reject) => reject({ status: 503 }, error),
  }
  await expect(call('get', '/usage')).rejects.toEqual(error)
})

test('aggregates utilization by observed card time, excluding missing telemetry', () => {
  const rows = summarize(
    [
      { namespace: 'demo', cards: 2, observed: 1, busy: 80, idle: 0 },
      { namespace: 'demo', cards: 1, observed: 0.5, busy: 0, idle: 0.5 },
    ],
    'namespace'
  )
  expect(rows).toEqual([
    { id: 'demo', cards: 3, observed: 1.5, busy: 80, idle: 0.5 },
  ])
  expect(exportSheet([['a&b', '<tag>', 2]])).toContain('a&amp;b')
  expect(exportSheet([['<tag>']])).not.toContain('<tag>')
})

test('handles split UTF-8 and split SSE records', async () => {
  global.TextDecoder = TextDecoder
  const data = new TextEncoder().encode(
    'data: {"answer":"你好"}\r\n\r\ndata: [DONE]\n'
  )
  let i = 0
  const chunks = []
  await stream(
    {
      read: async () => ({ done: i >= data.length, value: data.slice(i, ++i) }),
    },
    v => chunks.push(v)
  )
  expect(chunks).toEqual([{ answer: '你好' }])
})

test('renders the model, deployment, monitoring, chat and accounting pages', async () => {
  globals.app = { isMultiCluster: false }
  const root = document.createElement('div')
  const obj = {
    metadata: { name: 'qwen', generation: 1, uid: 'test' },
    status: {
      observedGeneration: 1,
      phase: 'Ready',
      updated: 1,
      available: 1,
      endpoint: 'http://ai-qwen.demo.svc:8000/v1',
    },
    spec: { model: 'qwen', claim: 'models', version: 'v1', replicas: 1 },
  }
  global.request = {
    get: jest.fn(async url => {
      if (url.endsWith('/settings'))
        return { projects: ['demo'], image: 'local/vllm:v0.11.0' }
      if (url.includes('/metrics/'))
        return { metrics: { input: 45, output: 0 } }
      if (url.includes('/usage?'))
        return { items: [{ namespace: 'demo', node: 'node1', cards: 3 }] }
      return { items: [obj] }
    }),
  }
  for (const [section, expected] of Object.entries({
    models: '导入模型',
    serving: '自定义部署',
    inference: '45 Token/s',
    playground: 'OpenAI',
    usage: '分配与使用',
    ranking: 'demo',
    efficiency: 'node1',
  })) {
    await act(async () => {
      render(
        <MemoryRouter>
          <AI
            key={section}
            section={section}
            base="/compute/default"
            project="demo"
            cluster="default"
            time={1}
            nodes={[]}
          />
        </MemoryRouter>,
        root
      )
      await new Promise(r => setTimeout(r, 10))
    })
    expect(root.textContent).toContain(expected)
    if (section === 'serving') {
      expect(root.querySelector('a[href*="/inference?"]')).toBeNull()
      expect(root.textContent).toContain('已更新 1 · 可用 1')
      expect(root.textContent).toContain(
        'http://ai-qwen.demo.svc:8000/v1/chat/completions'
      )
      expect(
        root.querySelector('a[href$="/playground?service=qwen"]')
      ).toBeTruthy()
    }
  }
  unmountComponentAtNode(root)
})

test('model list survives denied service lookup without enabling unsafe deletion', async () => {
  const root = document.createElement('div')
  global.request = {
    get: async url => {
      if (url.endsWith('/inferenceservices'))
        throw Object.assign(new Error('Forbidden'), { status: 403 })
      if (url.endsWith('/aimodels'))
        return {
          items: [
            {
              metadata: { name: 'demo-model', uid: 'model' },
              spec: { claim: 'weights' },
              status: { phase: 'Ready' },
            },
          ],
        }
      return { items: [] }
    },
  }
  await act(async () => {
    render(
      <MemoryRouter>
        <AI
          section="models"
          provided={{ data: { projects: ['demo'], image: 'engine' } }}
          nodes={[]}
        />
      </MemoryRouter>,
      root
    )
  })
  expect(root.textContent).toContain('demo-model')
  expect(root.textContent).toContain('无法确认模型引用关系')
  expect(
    Array.from(root.querySelectorAll('button')).find(
      b => b.textContent === '删除'
    ).disabled
  ).toBe(true)
  unmountComponentAtNode(root)
})

test('tracks startup until ready and reads scoped pod logs and events', async () => {
  const root = document.createElement('div')
  let reads = 0
  const pod = {
    metadata: { name: 'worker', uid: 'pod-id' },
    spec: { nodeName: 'gpu-node', containers: [{ name: 'engine' }] },
    status: {
      phase: 'Running',
      containerStatuses: [
        {
          state: { running: {} },
          restartCount: 1,
          lastState: { terminated: { reason: 'OOMKilled', exitCode: 137 } },
        },
      ],
    },
  }
  global.request = {
    get: jest.fn(async (url, params) => {
      if (url.endsWith('/inferenceservices')) {
        reads++
        return {
          items: [
            {
              metadata: { name: 'svc', uid: 'svc-id', generation: 1 },
              spec: { model: 'demo', replicas: 1 },
              status: {
                phase: reads === 1 ? 'Starting' : 'Ready',
                observedGeneration: 1,
              },
            },
          ],
        }
      }
      if (url.endsWith('/aimodels'))
        throw Object.assign(new Error('Forbidden'), { status: 403 })
      if (
        url.endsWith('/pods?labelSelector=compute.douheng.cn%2Finference%3Dsvc')
      )
        return { items: [pod] }
      if (url.endsWith('/pods/worker')) return pod
      if (url.endsWith('/pods/worker/log') && params.container === 'engine')
        return 'engine log'
      if (
        url.endsWith('/events') &&
        params.fieldSelector === 'involvedObject.uid=pod-id'
      )
        return {
          items: [
            {
              metadata: { uid: 'event' },
              reason: 'Started',
              message: 'engine started',
            },
          ],
        }
      return { items: [] }
    }),
  }
  const click = label =>
    act(async () => {
      Simulate.click(
        Array.from(root.querySelectorAll('button')).find(
          b => b.textContent === label
        )
      )
    })
  jest.useFakeTimers()
  try {
    await act(async () => {
      render(
        <MemoryRouter>
          <AI
            section="serving"
            base="/compute/default"
            provided={{
              data: { projects: ['demo'], image: 'engine', admin: true },
            }}
            nodes={[]}
          />
        </MemoryRouter>,
        root
      )
    })
    expect(root.textContent).toContain('启动中')
    await act(async () => {
      jest.advanceTimersByTime(10000)
    })
    expect(root.querySelector('a[href*="/inference?"]')).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(10000)
    })
    expect(reads).toBe(2)
    await click('服务详情')
    expect(root.textContent).toContain('OOMKilled')
    expect(root.textContent).toContain('Pod 未就绪')
    await click('日志与事件')
    expect(root.textContent).toContain('engine log')
    await click('事件')
    expect(root.textContent).toContain('engine started')
  } finally {
    unmountComponentAtNode(root)
    jest.useRealTimers()
  }
})

test('ready model to single-card deployment submits only on explicit click', async () => {
  const root = document.createElement('div')
  const model = {
    metadata: { name: 'qwen', generation: 1 },
    status: {
      phase: 'Ready',
      observedGeneration: 1,
      weightBytes: 4 * 2 ** 30,
      heads: 32,
      kvHeads: 8,
      headDim: 128,
      layers: 32,
    },
    spec: { version: 'v1' },
  }
  const node = {
    model: '4090',
    name: 'demo',
    pool: 'lab',
    state: '就绪',
    resources: [
      {
        resource: 'nvidia.com/gpu',
        allocated: 0,
        kind: 'GPU',
        allocatable: 1,
        capacityInfo: { eligible: 1 },
      },
    ],
    cards: [
      { kind: 'GPU', memory_used_bytes: 0, memory_total_bytes: 24 * 2 ** 30 },
    ],
  }
  global.request = {
    get: jest.fn(async url => ({
      items: url.includes('/pools')
        ? [{ name: 'lab', enabled: true }]
        : url.endsWith('/aimodels')
        ? [model]
        : [],
    })),
    post: jest.fn(async () => ({})),
  }
  await act(async () => {
    render(
      <MemoryRouter>
        <AI
          provided={{ data: { projects: ['demo'], image: 'registry/vllm:1' } }}
          base="/compute/default"
          nodes={[node]}
          section="serving"
          project="demo"
          cluster="default"
          time={1}
          reload={() => {}}
        />
      </MemoryRouter>,
      root
    )
  })
  expect(request.post).not.toHaveBeenCalled()
  const button = Array.from(root.querySelectorAll('button')).find(
    el => el.textContent === '一键部署'
  )
  expect(button.disabled).toBe(false)
  expect(root.textContent).toContain('KV 缓存 0.50 GiB')
  act(() =>
    Simulate.change(root.querySelector('[aria-label="估算并发"]'), {
      target: { value: '4' },
    })
  )
  expect(root.textContent).toContain('KV 缓存 2.00 GiB')
  expect(request.post).not.toHaveBeenCalled()
  await act(async () => {
    Simulate.click(button)
  })
  expect(request.post.mock.calls[0][1]).toMatchObject({
    kind: 'InferenceService',
    metadata: { namespace: 'demo', name: 'qwen-api' },
    spec: {
      model: 'qwen',
      access: 'ClusterIP',
      gpu: '4090',
      cards: 1,
      pool: 'lab',
    },
  })
  unmountComponentAtNode(root)
})

test('linked service has chat and API access without a local engine or deployment', async () => {
  const root = document.createElement('div')
  global.request = {
    get: jest.fn(async () => ({ items: [] })),
    post: jest.fn(),
  }
  const data = {
    projects: ['demo'],
    links: [
      {
        project: 'demo',
        service: 'router',
        model: 'Qwen/Qwen3',
        port: 8080,
        uid: 'abc',
      },
    ],
  }
  await act(async () => {
    render(
      <MemoryRouter>
        <AI
          provided={{ data }}
          base="/compute/default"
          nodes={[]}
          section="playground"
          project="demo"
          cluster="default"
        />
      </MemoryRouter>,
      root
    )
  })
  expect(root.textContent).toContain(
    'http://router.demo.svc:8080/v1/chat/completions'
  )
  expect(root.textContent).toContain('Qwen/Qwen3')
  const original = global.fetch
  const fetchMock = jest.fn(async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'hello' } }] }),
  }))
  global.fetch = fetchMock
  try {
    expect(fetchMock).not.toHaveBeenCalled()
    await act(async () => {
      Simulate.click(
        Array.from(root.querySelectorAll('button')).find(
          x => x.textContent === '测试 API'
        )
      )
    })
    expect(root.textContent).toContain('调用成功')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      model: 'Qwen/Qwen3',
      stream: false,
    })
  } finally {
    global.fetch = original
  }
  expect(request.post).not.toHaveBeenCalled()
  unmountComponentAtNode(root)
})

test('export preserves Unicode and escapes quotes, lines and spreadsheet formula prefixes', () => {
  expect(
    csvReport([
      ['项目', 'a,"b'],
      [' =NOW()', 'x\ny'],
    ])
  ).toBe('\ufeff"项目","a,""b"\r\n"\' =NOW()","x\ny"')
  expect(advice({ cards: 10, observed: 0, idle: 0 })).toContain('缺少')
  expect(advice({ cards: 10, observed: 8, idle: 8 })).toContain('采集覆盖')
  expect(advice({ cards: 10, observed: 10, idle: 5 })).toContain('低利用')
  expect(advice({ cards: 10, observed: 12, idle: 6 })).toContain('重复')
})
