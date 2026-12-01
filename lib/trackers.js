// 公開 tracker 清單：每天從 ngosang/trackerslist 更新（磁力連結附的 tracker 很多早就失效了）。
// 存在 data/trackers.json，啟動時先用存檔，背景再更新。私有種子不會加（WebTorrent 會檢查）。
const fs = require('original-fs')
const path = require('path')
const { net } = require('electron')

// 內建的幾個（抓不到清單時用）
const BUILTIN = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://explodie.org:6969/announce',
  'udp://tracker.qu.ax:6969/announce',
  'https://tracker.zhuqiy.com:443/announce',
]
const SOURCES = [
  'https://cdn.jsdelivr.net/gh/ngosang/trackerslist@master/trackers_best.txt',
  'https://ngosang.github.io/trackerslist/trackers_best.txt',
]
const MAX_AGE = 24 * 3600e3

let file = ''
// 給 WebTorrent 用的陣列：更新時原地改內容，之後加入的種子就會用新的
const list = [...BUILTIN]

function apply(urls) {
  const merged = [...new Set([...urls, ...BUILTIN])].filter((u) => /^(udp|https?|wss?):\/\/[^\s]+$/i.test(u)).slice(0, 60)
  list.splice(0, list.length, ...merged)
}

function load(dataDir) {
  file = path.join(dataDir, 'trackers.json')
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (Array.isArray(saved.list)) apply(saved.list)
    return saved.at || 0
  } catch {
    return 0
  }
}

async function refresh(force = false) {
  let at = 0
  try {
    at = JSON.parse(fs.readFileSync(file, 'utf8')).at || 0
  } catch {}
  if (!force && Date.now() - at < MAX_AGE) return list.length
  for (const src of SOURCES) {
    try {
      const res = await net.fetch(src, { cache: 'no-store' })
      if (!res.ok) continue
      const urls = (await res.text())
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (urls.length < 5) continue
      apply(urls)
      fs.writeFileSync(file, JSON.stringify({ at: Date.now(), source: src, list: urls }))
      return list.length
    } catch {}
  }
  return list.length
}

/** 啟動時：先讀存檔，之後在背景更新（每天一次） */
function setup(dataDir) {
  load(dataDir)
  setTimeout(() => refresh().catch(() => {}), 5000)
  setInterval(() => refresh().catch(() => {}), 6 * 3600e3)
  return list
}

function info() {
  let at = 0
  try {
    at = JSON.parse(fs.readFileSync(file, 'utf8')).at || 0
  } catch {}
  return { count: list.length, updated: at }
}

module.exports = { setup, refresh, info, list }
