import React from 'react'
import { render, unmountComponentAtNode } from 'react-dom'
import { Simulate, act } from 'react-dom/test-utils'
import Sessions from './Sessions'

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  lazy: () => () => null,
}))
jest.mock(
  'stores/terminal',
  () =>
    class Store {
      async kubeWebsocketUrl() {
        return 'terminal'
      }
    }
)
jest.mock('utils', () => ({
  getClusterUrl: x => x,
  getWebSocketProtocol: () => 'ws',
}))

test('switching live terminals restores the associated container and keeps both sessions mounted', async () => {
  const original = global.request
  const root = document.createElement('div')
  const row = {
    uid: 'id',
    name: 'demo',
    namespace: 'project',
    status: 'Running',
    containerNames: ['one', 'two'],
  }
  global.request = {
    get: jest.fn(async url =>
      url.endsWith('/log') ? 'hello' : { metadata: { uid: row.uid } }
    ),
  }
  const click = async label =>
    act(async () => {
      Simulate.click(
        Array.from(root.querySelectorAll('button')).find(
          b => b.textContent === label
        )
      )
    })
  try {
    render(
      <Sessions m={{ mode: 'enhanced', name: 'cluster' }} row={row} />,
      root
    )
    expect(global.request.get).not.toHaveBeenCalled()
    await click('查看日志与终端')
    await click('新建终端')
    const select = root.querySelector('select')
    await act(async () => {
      select.value = 'two'
      Simulate.change(select)
    })
    await click('新建终端')
    await click('one #1')
    expect(select.value).toBe('one')
    expect(root.querySelectorAll('[aria-pressed]')).toHaveLength(2)
    await click('two #2')
    expect(select.value).toBe('two')
  } finally {
    unmountComponentAtNode(root)
    global.request = original
  }
})
