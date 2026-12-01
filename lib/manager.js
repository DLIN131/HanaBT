// 下載任務管理：任務清單存在 data/tasks.json，每秒把進度推給視窗。
// 真正的 BT 下載在 torrent.js（WebTorrent）。
const fs = require('original-fs')
const path = require('path')
const torrent = require('./torrent')
const stream = require('./stream')
const trackers = require('./trackers')
const scanner = require('./scan')
const { isDangerous } = require('./safety')

let jobs = []
let file = ''
let settings = null
let notify = () => {}
let timer = null
let saveTimer = null
const live = new Map() // id → 最近一次的速度資訊（不存檔）
const history = new Map() // id → { since, samples: [[時間, 已下載]] }：判斷「下載很慢」用

function init(dataDir, getSettings, onChange) {
  file = path.join(dataDir, 'tasks.json')
  settings = getSettings
  notify = onChange
  trackers.setup(dataDir)
  torrent.init(path.join(dataDir, 'torrents'), { ...limits(), port: settings().port || 0 })
  try {
    jobs = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    jobs = []
  }
  // 上次關掉時還在跑的任務接著跑
  for (const j of jobs) {
    if (j.state === 'downloading' || j.state === 'meta' || j.state === 'seeding') run(j)
  }
  timer = setInterval(tick, 1000)
}

function limits() {
  const s = settings()
  return { upLimit: s.upLimit || 0, downLimit: s.downLimit || 0 }
}

function applyLimits() {
  torrent.setLimits(limits())
}

function save(now) {
  clearTimeout(saveTimer)
  const write = () => {
    for (const j of jobs) torrent.snapshot(j)
    const tmp = file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(jobs))
    fs.renameSync(tmp, file)
  }
  if (now) write()
  else saveTimer = setTimeout(write, 1500)
}

function view(j) {
  const l = live.get(j.id) || {}
  return {
    id: j.id, name: j.name, title: j.title, state: j.state, error: j.error || '',
    total: j.total || 0, done: j.state === 'done' ? j.total || 0 : j.done || 0,
    speed: l.speed || 0, upSpeed: l.upSpeed || 0, peers: l.peers || 0, uploaded: j.uploaded || 0,
    dir: j.dir, added: j.added, finished: j.finished || 0, topic: j.topic || '', infoHash: j.infoHash || '', stream: !!j.stream,
    files: (j.files || []).filter((f) => f.sel).length, fileCount: (j.files || []).length,
    slow: !!l.slow, scan: j.scan || null,
  }
}

function list() {
  return jobs.map(view)
}

function tick() {
  let changed = false
  for (const j of jobs) {
    if (!torrent.isActive(j)) {
      live.delete(j.id)
      continue
    }
    const s = torrent.stats(j)
    if (!s) continue
    s.slow = isSlow(j, s)
    live.set(j.id, s)
    j.done = s.done
    j.uploaded = s.uploaded
    changed = true
  }
  if (changed) save()
  notify(list())
}

/**
 * 「下載很慢」：下載中超過 60 秒，最近 30 秒平均不到 100 KB/s。
 * 播放頁、下載清單看到它就建議換別的版本（同一集做種多的）。
 */
function isSlow(j, s) {
  if (j.state !== 'downloading') {
    history.delete(j.id)
    return false
  }
  const now = Date.now()
  let h = history.get(j.id)
  if (!h) history.set(j.id, (h = { since: now, samples: [] }))
  h.samples.push([now, s.done])
  while (h.samples.length && now - h.samples[0][0] > 30000) h.samples.shift()
  if (now - h.since < 60000 || h.samples.length < 2) return false
  const [t0, d0] = h.samples[0]
  const avg = ((s.done - d0) * 1000) / Math.max(1, now - t0)
  return avg < 100 * 1024
}

async function run(j) {
  j.error = ''
  j.state = j.infoHash && j.files ? 'downloading' : 'meta'
  try {
    await torrent.start(j, {
      onMeta: () => {
        j.state = 'downloading'
        save()
      },
      onDone: () => finish(j),
      onError: (e) => {
        j.state = 'error'
        j.error = e.message
        live.delete(j.id)
        save()
      },
    })
  } catch (e) {
    j.state = 'error'
    j.error = e.message
  }
  save()
}

async function finish(j) {
  if (j.state === 'done' || j.state === 'seeding') return
  j.done = j.total
  j.finished = Date.now()
  if (settings().seed) {
    j.state = 'seeding'
  } else {
    j.state = 'done'
    await torrent.stop(j)
    stream.closeJob(j.id)
    torrent.cleanupUnselected(j)
    live.delete(j.id)
  }
  save()
  notify(list(), { finished: view(j) })
  if (settings().scan !== false) scanJob(j)
}

/** 下載完成：用 Windows Defender 掃描下載的檔案（多檔案種子掃它的資料夾） */
async function scanJob(j) {
  const files = (j.files || []).filter((f) => f.sel)
  if (!files.length) return
  const roots = new Set(files.map((f) => f.path.split(/[\\/]/)[0]))
  const targets = files.length > 1 && roots.size === 1 && /[\\/]/.test(files[0].path) ?[path.join(j.dir, [...roots][0])] : files.map((f) => path.join(j.dir, f.path))
  j.scan = { state: 'scanning' }
  notify(list())
  let result = { state: 'clean', detail: '' }
  for (const t of targets) {
    const r = await scanner.scan(t)
    if (r.state === 'threat') {
      result = r
      break
    }
    if (r.state === 'skipped') result = r
  }
  if (!get(j.id)) return
  j.scan = { ...result, at: Date.now() }
  save()
  notify(list(), result.state === 'threat' ? { threat: view(j) } : null)
}

/**
 * 新增任務。src = { magnet, torrent(Buffer|undefined), title, topic, selected(陣列|null), dir }
 */
async function add(src) {
  const info = src.info
  const same = info && jobs.find((j) => j.infoHash === info.infoHash)
  if (same) {
    if (same.state === 'paused' || same.state === 'error') await resume(same.id)
    return { id: same.id, existed: true }
  }
  const j = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: src.title || '',
    topic: src.topic || '',
    magnet: src.magnet || '',
    infoHash: info?.infoHash || '',
    name: info?.name || src.title || '',
    dir: src.dir || settings().downloadDir,
    selected: src.selected && info && src.selected.length < info.files.length ? src.selected : null,
    files: info ? info.files.map((f, i) => ({ path: f.path, length: f.length, sel: !src.selected || src.selected.includes(i) })) : null,
    total: info ? info.files.reduce((s, f, i) => s + (!src.selected || src.selected.includes(i) ? f.length : 0), 0) : 0,
    done: 0,
    uploaded: 0,
    added: Date.now(),
    state: 'meta',
    stream: !!src.stream,
  }
  fs.mkdirSync(j.dir, { recursive: true })
  jobs.unshift(j)
  run(j)
  save()
  return { id: j.id }
}

async function pause(id) {
  const j = jobs.find((x) => x.id === id)
  if (!j) return
  await torrent.stop(j)
  stream.closeJob(j.id)
  live.delete(j.id)
  if (j.state === 'seeding') {
    j.state = 'done'
    torrent.cleanupUnselected(j)
  } else if (j.state !== 'done') j.state = 'paused'
  save()
  notify(list())
}

async function resume(id) {
  const j = jobs.find((x) => x.id === id)
  if (!j || torrent.isActive(j)) return
  if (j.state === 'done') {
    j.state = 'seeding'
  }
  await run(j)
  notify(list())
}

async function remove(id, withFiles) {
  const i = jobs.findIndex((x) => x.id === id)
  if (i < 0) return
  const j = jobs[i]
  await torrent.stop(j)
  stream.closeJob(j.id)
  live.delete(j.id)
  if (withFiles) torrent.deleteFiles(j)
  torrent.forget(j)
  jobs.splice(i, 1)
  save()
  notify(list())
}

function get(id) {
  return jobs.find((x) => x.id === id)
}

/** 任務裡最大的那個檔案（給「開啟」用） */
function mainFile(id) {
  const j = get(id)
  if (!j || !j.files) return ''
  // 優先挑影片；執行檔之類的不當成「主要檔案」
  const sel = j.files.filter((x) => x.sel).sort((a, b) => b.length - a.length)
  const f = sel.find((x) => /.(mp4|mkv|avi|webm|mov|m4v|ts|m2ts|flv|wmv|rmvb)$/i.test(x.path)) || sel.find((x) => !isDangerous(x.path)) || sel[0]
  return f ? path.join(j.dir, f.path) : ''
}

// ================= 邊下邊播 =================
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 把某個檔案加進要下載的清單（任務原本沒勾選它時） */
function ensureSelected(j, index) {
  if (!j.selected || j.selected.includes(index)) return false
  j.selected.push(index)
  j.files[index].sel = true
  j.total = j.files.reduce((s, f) => s + (f.sel ? f.length : 0), 0)
  const t = torrent.getTorrent(j)
  if (t && t.files[index]) t.files[index].select()
  if (j.state === 'done' || j.state === 'seeding') j.state = torrent.isActive(j) ? 'downloading' : 'paused'
  save()
  return true
}

async function waitReady(j, ms = 120000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const t = torrent.getTorrent(j)
    if (t && t.ready && !t.destroyed) return t
    if (j.state === 'error') throw new Error(j.error || '任務發生錯誤')
    if (!torrent.isActive(j) && j.state === 'paused') throw new Error('任務已暫停')
    await sleep(200)
  }
  throw new Error('等太久還拿不到種子資訊（沒有節點）')
}

/** 給本機播放伺服器用：回傳可以從任意位置讀的檔案 */
async function streamFile(id, index) {
  const j = get(id)
  if (!j) throw new Error('任務不存在')
  if (!j.files) {
    if (!torrent.isActive(j)) await resume(id)
    await waitReady(j)
  }
  const f = j.files?.[index]
  if (!f) throw new Error('沒有這個檔案')
  ensureSelected(j, index)
  const full = path.join(j.dir, f.path)
  if (!torrent.isActive(j)) {
    if ((j.state === 'done' || j.state === 'seeding') && f.sel) return stream.diskFile(full, f.length, f.path)
    await resume(id)
  }
  const t = await waitReady(j)
  const tf = t.files[index]
  if (tf.done) return stream.diskFile(full, f.length, f.path)
  return { length: tf.length, name: tf.path, open: (s, e) => tf.createReadStream({ start: s, end: e }) }
}

/**
 * 開始邊下邊播：沒有任務就建一個（只勾要看的檔案 + 字幕），已經有同一個種子的任務就沿用。
 * src = { magnet, info, index, extra: [字幕檔 index], title, topic, dir }
 */
async function addStream(src) {
  const pick = [src.index, ...(src.extra || [])]
  let j = src.info && jobs.find((x) => x.infoHash === src.info.infoHash)
  if (!j) {
    const r = await add({ ...src, selected: pick, stream: true })
    j = get(r.id)
  }
  let changed = false
  for (const i of pick) if (j.files && ensureSelected(j, i)) changed = true
  if (!torrent.isActive(j) && (j.state !== 'done' || changed)) await resume(j.id)
  return j.id
}

/** 播放頁的狀態：這個檔案下載了多少、速度、節點 */
function fileStatus(id, index) {
  const j = get(id)
  if (!j) return null
  const l = live.get(id) || {}
  const f = j.files?.[index]
  const done = j.state === 'done' && f?.sel ? f.length : f?.done || 0
  return { slow: !!l.slow, state: j.state, error: j.error || '', name: f?.path || j.name, length: f?.length || 0, done, speed: l.speed || 0, peers: l.peers || 0, stream: !!j.stream, files: j.files || [], infoHash: j.infoHash, title: j.title, topic: j.topic }
}

/** 邊下邊播建立的任務：保留下來變成一般下載 */
function keep(id) {
  const j = get(id)
  if (!j) return
  j.stream = false
  save()
  notify(list())
}

async function shutdown() {
  clearInterval(timer)
  save(true)
  await torrent.destroyAll(jobs)
  save(true)
}

function netInfo() {
  return torrent.netInfo()
}

module.exports = { netInfo, refreshTrackers: () => trackers.refresh(true), init, add, pause, resume, remove, list, get, mainFile, shutdown, streamFile, addStream, fileStatus, keep, applyLimits, inspect: torrent.inspect, parseTorrent: torrent.parseTorrent }
