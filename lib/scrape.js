// 向公開 tracker 查「現在」有幾個人做種 / 下載（scrape，BEP 15 UDP + HTTP）。
// 動漫花園列表的做種數只算它自己的 tracker、常常是 0，這裡查的是大家都會連的公開 tracker，
// 取各 tracker 的最大值，比較接近實際能連到的人數（還是下限：只靠 DHT 的人查不到）。
const dgram = require('dgram')
const crypto = require('crypto')

const UDP_TRACKERS = [
  ['tracker.opentrackr.org', 1337],
  ['open.stealth.si', 80],
  ['exodus.desync.com', 6969],
  ['tracker.torrent.eu.org', 451],
  ['open.demonii.com', 1337],
  ['explodie.org', 6969],
  ['tracker.dler.org', 6969],
  ['tracker.qu.ax', 6969],
  ['tracker-udp.gbitt.info', 80],
  ['open.tracker.cl', 1337],
]
const HTTP_TRACKERS = ['http://nyaa.tracker.wf:7777/scrape']
const TIMEOUT = 3000
const GRACE = 600 // 一半以上的 tracker 回了之後，最多再等這麼久
const BATCH = 70 // UDP 一次最多約 74 個
const CACHE_MS = 10 * 60e3

const cache = new Map() // hash -> { at, seeds, leech, done }

function udpScrape([host, port], hashes) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4')
    const out = new Map()
    let stage = 0
    let tx = crypto.randomBytes(4)
    const finish = () => {
      clearTimeout(timer)
      try {
        sock.close()
      } catch {}
      resolve(out)
    }
    const timer = setTimeout(finish, TIMEOUT)
    sock.on('error', finish)
    sock.on('message', (msg) => {
      if (msg.length < 8 || !msg.subarray(4, 8).equals(tx)) return
      const action = msg.readUInt32BE(0)
      if (action === 3) return finish()
      if (stage === 0 && action === 0 && msg.length >= 16) {
        const connId = msg.subarray(8, 16)
        stage = 1
        tx = crypto.randomBytes(4)
        const req = Buffer.alloc(16 + 20 * hashes.length)
        connId.copy(req, 0)
        req.writeUInt32BE(2, 8)
        tx.copy(req, 12)
        hashes.forEach((h, i) => Buffer.from(h, 'hex').copy(req, 16 + i * 20))
        sock.send(req, port, host)
      } else if (stage === 1 && action === 2) {
        hashes.forEach((h, i) => {
          const o = 8 + i * 12
          if (o + 12 > msg.length) return
          out.set(h, { seeds: msg.readUInt32BE(o), done: msg.readUInt32BE(o + 4), leech: msg.readUInt32BE(o + 8) })
        })
        finish()
      }
    })
    const req = Buffer.alloc(16)
    req.writeBigUInt64BE(0x41727101980n, 0)
    req.writeUInt32BE(0, 8)
    tx.copy(req, 12)
    sock.send(req, port, host, (err) => err && finish())
  })
}

// 最小的 bencode 解碼（只用來讀 scrape 回應）
function bdecode(buf) {
  let i = 0
  const next = () => {
    const c = buf[i]
    if (c === 0x69) {
      const e = buf.indexOf(0x65, i)
      const n = Number(buf.toString('latin1', i + 1, e))
      i = e + 1
      return n
    }
    if (c === 0x6c || c === 0x64) {
      i++
      const isDict = c === 0x64
      const arr = []
      const obj = {}
      while (buf[i] !== 0x65) {
        if (i >= buf.length) throw new Error('bad bencode')
        if (isDict) {
          const k = next()
          obj[k.toString('hex').length === 40 && k.length === 20 ? k.toString('hex') : k.toString('latin1')] = next()
        } else arr.push(next())
      }
      i++
      return isDict ? obj : arr
    }
    const colon = buf.indexOf(0x3a, i)
    const len = Number(buf.toString('latin1', i, colon))
    const s = buf.subarray(colon + 1, colon + 1 + len)
    i = colon + 1 + len
    return s
  }
  return next()
}

async function httpScrape(url, hashes) {
  const out = new Map()
  const qs = hashes.map((h) => 'info_hash=' + [...Buffer.from(h, 'hex')].map((b) => '%' + b.toString(16).padStart(2, '0')).join('')).join('&')
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), TIMEOUT)
    const res = await fetch(`${url}?${qs}`, { signal: ctl.signal })
    clearTimeout(t)
    if (!res.ok) return out
    const files = bdecode(Buffer.from(await res.arrayBuffer())).files || {}
    for (const h of hashes) {
      const f = files[h]
      if (f) out.set(h, { seeds: f.complete || 0, done: f.downloaded || 0, leech: f.incomplete || 0 })
    }
  } catch {}
  return out
}

/** hashes：40 碼 hex。回傳 { hash: { seeds, leech, done } }，查不到的不會出現 */
async function scrape(hashes) {
  const want = [...new Set((hashes || []).map((h) => String(h).toLowerCase()).filter((h) => /^[0-9a-f]{40}$/.test(h)))].slice(0, 400)
  const result = {}
  const todo = []
  for (const h of want) {
    const c = cache.get(h)
    if (c && Date.now() - c.at < CACHE_MS) result[h] = { seeds: c.seeds, leech: c.leech, done: c.done }
    else todo.push(h)
  }
  if (todo.length) {
    const jobs = []
    for (let i = 0; i < todo.length; i += BATCH) {
      const batch = todo.slice(i, i + BATCH)
      for (const t of UDP_TRACKERS) jobs.push(udpScrape(t, batch))
      for (const u of HTTP_TRACKERS) jobs.push(httpScrape(u, batch))
    }
    // 不用等最慢的：一半以上的 tracker 回了，再等一下就收工
    const maps = await new Promise((resolve) => {
      const got = []
      let left = jobs.length
      let grace = null
      for (const j of jobs) {
        j.then((m) => {
          got.push(m)
          left--
          if (!left) {
            clearTimeout(grace)
            resolve(got)
          } else if (!grace && got.filter((x) => x.size).length >= Math.ceil(jobs.length / 2)) grace = setTimeout(() => resolve(got), GRACE)
        })
      }
    })
    const merged = new Map()
    for (const m of maps) {
      for (const [h, s] of m) {
        const prev = merged.get(h) || { seeds: 0, leech: 0, done: 0 }
        merged.set(h, { seeds: Math.max(prev.seeds, s.seeds), leech: Math.max(prev.leech, s.leech), done: Math.max(prev.done, s.done) })
      }
    }
    const anyAnswer = maps.some((m) => m.size)
    for (const h of todo) {
      const s = merged.get(h) || (anyAnswer ? { seeds: 0, leech: 0, done: 0 } : null)
      if (!s) continue // 全部 tracker 都沒回（沒網路 / UDP 被擋）：不要當成 0 人
      cache.set(h, { at: Date.now(), ...s })
      result[h] = s
    }
  }
  return result
}

module.exports = { scrape, bdecode }
