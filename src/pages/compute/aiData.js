import { useEffect, useState } from 'react'
import { newest, byName } from './refresh'
import { call } from './schedule'

export const fail = e =>
  e?.status === 403
    ? '权限不足，请检查当前项目授权'
    : e?.message || '请求失败，请检查组件版本与权限'

export function useData(url, time, follow) {
  const [state, set] = useState({})
  useEffect(() => {
    if (!url) return undefined
    let live = true
    let timer
    function load() {
      if (document.hidden && timer) {
        timer = setTimeout(load, 10000)
        return
      }
      call('get', url)
        .then(data => {
          if (live) {
            const order =
              url.includes('developmentinstances') ||
              url.includes('inferenceservices')
                ? newest
                : byName
            set({
              url,
              data: Array.isArray(data?.items)
                ? { ...data, items: [...data.items].sort(order) }
                : data,
            })
            if (follow && follow(data)) timer = setTimeout(load, 10000)
          }
        })
        .catch(e => {
          if (live)
            set({
              url,
              error: fail(e),
              denied: e?.status === 403 || e?.code === 403,
            })
        })
    }
    load()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [url, time, follow])
  return state.url === url ? state : {}
}
