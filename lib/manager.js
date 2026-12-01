// 下載任務管理：任務清單存在 data/tasks.json，每秒把進度推給視窗。
// 真正的 BT 下載在 torrent.js（WebTorrent）。
const fs = require('original-fs')
const path = require('path')
const torrent = require('./torrent')

let jobs = []
let file = ''
let settings = null
let notify = () => {}
let timer = null
let saveTimer = null
const live = new Map() // id → 最近一次的速度資訊（不存檔）

function init(dataDir, getSettings, onChange) {
  file = path.join(dataDir, 'tasks.json')
  settings = getSettings
  notify = onChange
  torrent.init(path.join(dataDir, 'torrents'), limits())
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
    dir: j.dir, added: j.added, finished: j.finished || 0, topic: j.topic || '',
    files: (j.files || []).filter((f) => f.sel).length, fileCount: (j.files || []).length,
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
    live.set(j.id, s)
    j.done = s.done
    j.uploaded = s.uploaded
    changed = true
  }
  if (changed) save()
  notify(list())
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
    torrent.cleanupUnselected(j)
    live.delete(j.id)
  }
  save()
  notify(list(), { finished: view(j) })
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
  const f = j.files.filter((x) => x.sel).sort((a, b) => b.length - a.length)[0]
  return f ? path.join(j.dir, f.path) : ''
}

async function shutdown() {
  clearInterval(timer)
  save(true)
  await torrent.destroyAll(jobs)
  save(true)
}

module.exports = { init, add, pause, resume, remove, list, get, mainFile, shutdown, applyLimits, inspect: torrent.inspect, parseTorrent: torrent.parseTorrent }
