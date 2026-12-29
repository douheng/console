import React from 'react'
import { render, unmountComponentAtNode } from 'react-dom'
import { act } from 'react-dom/test-utils'
import Nodes from './index'

const mockAllNodes = jest.fn()
jest.mock(
  'stores/node',
  () =>
    class {
      fetchList(params) {
        return mockAllNodes(params)
      }
    }
)
jest.mock(
  'stores/monitoring/node',
  () =>
    class {
      async fetchMetrics() {
        return {}
      }
    }
)
jest.mock('components/Base', () => ({ Panel: () => null, Text: () => null }))
jest.mock('components/Modals/KubeCtl', () => () => null)
jest.mock('components/Cards/Banner', () => () => null)
jest.mock('components/HOCs/withList', () => ({
  withClusterList: () => C => C,
  ListPage: ({ children }) => children,
}))
jest.mock('components/Tables/List', () => ({ columns }) =>
  columns.map(column => column.key).join(' ')
)

test('the three device columns follow the cluster even on a CPU-only page', async () => {
  const root = document.createElement('div')
  const cpu = { name: 'master' }
  const npu = { name: 'worker', labels: { NPU: '910C' } }
  const list = { total: 1, data: [cpu] }
  const store = {
    list,
    fetchCount: jest.fn(),
    fetchList: async () => list.data,
  }
  const view = render(
    <Nodes
      match={{ params: { cluster: 'west' } }}
      store={store}
      clusterStore={{ detail: {} }}
      tableProps={{}}
      getSortOrder={() => null}
      getFilteredValue={() => null}
    />,
    root
  )
  try {
    await act(async () => {
      await view.getData()
    })
    expect(root.textContent).not.toContain('accelerator_')
    expect(root.textContent).toContain('allocated_resources_cpu')
    expect(mockAllNodes).not.toHaveBeenCalled()

    mockAllNodes.mockResolvedValueOnce([cpu, npu])
    await act(async () => {
      await view.getData({ name: 'master' })
    })
    expect(mockAllNodes).toHaveBeenCalledWith({ cluster: 'west', limit: -1 })
    expect(root.textContent).toContain(
      'accelerator_labels accelerator_allocation accelerator_memory'
    )
    await act(async () => {
      await view.getData()
    })
    expect(root.textContent).not.toContain('accelerator_')
  } finally {
    unmountComponentAtNode(root)
  }
})
