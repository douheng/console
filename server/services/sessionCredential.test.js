// Copyright 2026 PanShu contributors. SPDX-License-Identifier: AGPL-3.0-or-later
jest.mock('../libs/request', () => ({ send_gateway_request: jest.fn() }))
jest.mock('../libs/utils', () => ({
  getServerConfig: jest.fn(() => ({ server: { apiServer: {} } })),
}))
jest.mock('jwt-decode', () => () => ({ username: 'test' }))

const { send_gateway_request: send } = require('../libs/request')
const { getServerConfig } = require('../libs/utils')
const { login, getNewToken } = require('./session')

const api = getServerConfig.mock.results[0].value.server.apiServer
const original = process.env.DOUHENG_CONSOLE_OAUTH_SECRET
afterEach(() => {
  if (original === undefined) delete process.env.DOUHENG_CONSOLE_OAUTH_SECRET
  else process.env.DOUHENG_CONSOLE_OAUTH_SECRET = original
  send.mockClear()
})

test.each([
  ['', '', 'kubesphere'],
  ['paired', '', 'paired'],
  ['paired', 'custom', 'custom'],
])(
  'server credential selection %s / %s',
  async (managed, configured, expected) => {
    process.env.DOUHENG_CONSOLE_OAUTH_SECRET = managed
    api.clientSecret = configured
    send.mockResolvedValue({ access_token: 'fixture', expires_in: 60 })
    const data = { username: 'test' }
    await login(data, {})
    await getNewToken({ cookies: { get: () => 'refresh' } })
    expect(data).not.toHaveProperty('client_secret')
    expect(send.mock.calls.map(([req]) => req.params.client_secret)).toEqual([
      expected,
      expected,
    ])
  }
)
