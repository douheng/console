const fs = require('fs')
const crypto = require('crypto')
const fetch = require('node-fetch').default
const { getServerConfig } = require('../libs/utils')

const dir = '/var/lib/douheng/log-archive'
const day = 86400000
const pattern = /^[a-f0-9]{64}-[0-9]{13}-[a-f0-9]{8}$/
function entries() {
  return fs
    .readdirSync(dir)
    .filter(n => pattern.test(n))
    .map(n => ({ n, time: Number(n.split('-')[1]) }))
}
function clean() {
  if (!fs.existsSync(dir)) return
  for (const f of entries()) {
    if (Date.now() - f.time > 30 * day)
      fs.rmSync(`${dir}/${f.n}`, { force: true })
  }
}
setInterval(() => {
  try {
    clean()
  } catch (e) {
    console.warn('Log archive cleanup failed')
  }
}, 3600000).unref()

// Never accept a client-provided log body or arbitrary upstream URL.
module.exports = async ctx => {
  ctx.set('Cache-Control', 'no-store')
  const token = ctx.cookies.get('token')
  if (
    !token ||
    ctx.get('Sec-Fetch-Site') === 'cross-site' ||
    ctx.get('X-Log-Archive') !== '1' ||
    !ctx.is('application/json')
  )
    ctx.throw(403)
  const {
    mode,
    cluster,
    name,
    namespace,
    container,
    uid,
    action,
    id,
  } = ctx.request.body
  const fields = [mode, cluster, namespace, name, uid, container]
  if (
    !['native', 'enhanced'].includes(mode) ||
    !['capture', 'list', 'read'].includes(action) ||
    !fields.every(
      v => typeof v === 'string' && /^[a-z0-9][a-z0-9.-]{0,252}$/.test(v)
    )
  )
    ctx.throw(400)
  if (!fs.existsSync(dir)) ctx.throw(503, '未配置日志归档卷')
  const key = crypto
    .createHash('sha256')
    .update(JSON.stringify(fields))
    .digest('hex')
  const native = mode === 'native'
  const pod = `/api/clusters/${cluster}/v1/namespaces/${namespace}/pods/${name}`
  const path = native
    ? `/kapis/native.douheng.cn/v1alpha1/nativeclusters/${cluster}/logs?${new URLSearchParams(
        { namespace, name, container, uid, lines: 1000 }
      )}`
    : `${pod}/log?${new URLSearchParams({
        container,
        tailLines: 1000,
        timestamps: true,
        limitBytes: 262144,
      })}`
  async function get(url) {
    const res = await fetch(getServerConfig().server.apiServer.url + url, {
      redirect: 'error',
      headers: { Authorization: `Bearer ${token}` },
      timeout: 12000,
      size: 2097152,
    })
    if (!res.ok) ctx.throw(res.status)
    return res
  }
  async function check() {
    if (!native && (await (await get(pod)).json()).metadata.uid !== uid)
      ctx.throw(409)
  }
  await check()
  const res = await get(path)
  const text = native ? (await res.json()).text : await res.text()
  if (typeof text !== 'string') ctx.throw(502)
  await check()
  clean()
  const all = entries()
  const own = all
    .filter(f => f.n.startsWith(`${key}-`))
    .sort((a, b) => b.time - a.time)
  if (action === 'capture') {
    if (!text) ctx.throw(422)
    if (own.length >= 60 || all.length >= 1800) ctx.throw(429)
    const n = `${key}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
    fs.writeFileSync(`${dir}/${n}`, text, { mode: 0o600, flag: 'wx' })
    ctx.body = { id: n }
  } else if (action === 'list') {
    ctx.body = { items: own.map(f => ({ id: f.n, time: f.time })) }
  } else {
    if (!own.some(f => f.n === id)) ctx.throw(404)
    if (action === 'read')
      ctx.body = { text: fs.readFileSync(`${dir}/${id}`, 'utf8') }
  }
}
