import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import Watch from './Watch'
import { fleetPages, platformNavs } from '../../../../utils/fleetPages'

test('monitor and alert pages render independent controls', () => {
  const render = alertsOnly =>
    renderToStaticMarkup(
      <MemoryRouter>
        <Watch members={[]} alertsOnly={alertsOnly} />
      </MemoryRouter>
    )
  expect(render(false)).toContain('只看需关注')
  expect(render(false)).not.toContain('告警来源集群')
  expect(render(true)).toContain('告警来源集群')
  expect(render(true)).not.toContain('只看需关注')
})
test('one admin entry opens monitoring and retains all five tab routes', () => {
  const navs = [{ name: 'clusters' }]
  expect(platformNavs(navs, false)).toBe(navs)
  expect(platformNavs(navs, true)).toEqual([
    ...navs,
    expect.objectContaining({ name: 'monitor-board', title: '多集群中心' }),
  ])
  expect(fleetPages.map(p => p.path)).toEqual([
    '/monitor-board',
    '/alert-center',
    '/permission-center',
    '/fleet-resources',
    '/cluster-checks',
  ])
})
