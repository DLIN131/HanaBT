const { app, BrowserWindow, ipcMain, shell, dialog, net, Notification } = require('electron')
const path = require('path')
const fs = require('original-fs')
const manager = require('./lib/manager')
const updater = require('./updater')
const stream = require('./lib/stream')
const player = require('./lib/player')
const { isDangerous } = require('./lib/safety')
const { scrape } = require('./lib/scrape')
const { probe } = require('./lib/probe')

// 讓頁面可以切換 MKV 的音軌（雙語版預設常是英語配音，要改成日語）
app.commandLine.appendSwitch('enable-blink-features', 'AudioVideoTracks')

// 紀錄放在程式自己的資料夾（data/），方便整包備份；開發時放專案資料夾。
// HANABT_DATA 可以指定別的位置（測試用，避免碰到正式資料）。
const DATA_DIR = process.env.HANABT_DATA || (app.isPackaged ? path.join(path.dirname(process.execPath), 'data') : path.join(__dirname, 'data'))
const STORE = path.join(DATA_DIR, 'hanabt-data.json')
if (process.env.HANABT_USERDATA) app.setPath('userData', process.env.HANABT_USERDATA)

const SITE = 'https://share.dmhy.org'
const ALLOWED_HOSTS = ['share.dmhy.org', 'dl.dmhy.org', 'api.bgm.tv', 'nyaa.si']
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

let mainWin = null
let store = {}

const DEFAULT_SETTINGS = {
  downloadDir: '',
  seed: false,
  upLimit: 0,
  downLimit: 0,
  notify: true,
  player: '', // 外部播放器 exe（空白 = 自動找）
  streamKeep: 'ask', // 邊下邊播看完：ask / keep / delete
  port: 0, // BT 連線埠（第一次啟動隨機挑一個固定下來）
  scan: true, // 下載完成後用 Windows Defender 掃描
  nyaa: true, // 作品頁同時搜尋 nyaa.si
  liveSeeds: true, // 向公開 tracker 查實際做種數
}

function loadStore() {
  try {
    store = JSON.parse(fs.readFileSync(STORE, 'utf8'))
  } catch {
    store = {}
  }
  store.settings = { ...DEFAULT_SETTINGS, ...(store.settings || {}) }
  if (!store.settings.downloadDir) store.settings.downloadDir = path.join(app.getPath('downloads'), 'HanaBT')
  if (!store.settings.port) {
    // 固定一個連線埠（20000–59999，避開常見的 6881 被封鎖的情況）
    store.settings.port = 20000 + Math.floor(Math.random() * 40000)
    try {
      saveStore()
    } catch {}
  }
}

function saveStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const tmp = STORE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(store, null, 1))
  fs.renameSync(tmp, STORE)
}

function settings() {
  return store.settings
}

function checkUrl(url) {
  const u = new URL(url, SITE)
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.includes(u.hostname)) throw new Error('不允許的網址：' + u.hostname)
  return u.href
}

async function get(url, as = 'text') {
  const href = checkUrl(url)
  // bangumi.tv 的 API 要求 User-Agent 寫明是哪個程式
  const headers = href.startsWith('https://api.bgm.tv/')
    ? { 'User-Agent': `HanaBT/${app.getVersion()} (https://github.com/DLIN131/HanaBT)`, Accept: 'application/json' }
    : href.startsWith('https://nyaa.si/')
      ? { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }
      : { 'User-Agent': UA, Referer: SITE + '/', 'Accept-Language': 'zh-TW,zh;q=0.9' }
  const res = await net.fetch(href, {
    headers,
    cache: 'no-store',
  })
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`)
    err.status = res.status
    throw err
  }
  return as === 'buffer' ? Buffer.from(await res.arrayBuffer()) : res.text()
}

/** 取得種子：先試 .torrent 網址（快、不用等 DHT），失敗就用磁力連結找 */
async function resolveTorrent({ magnet, torrentUrl }) {
  if (torrentUrl) {
    try {
      const buf = await get(torrentUrl, 'buffer')
      if (buf[0] === 0x64) {
        const info = await manager.inspect(buf)
        return info
      }
    } catch (e) {
      console.warn('[torrent url]', torrentUrl, e.message)
    }
  }
  if (!magnet) throw new Error('沒有種子或磁力連結')
  return manager.inspect(magnet)
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0d0d13',
    title: 'HanaBT',
    autoHideMenuBar: true,
    show: !process.env.HANABT_HIDDEN,
    icon: path.join(__dirname, 'src', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  mainWin = win
  win.removeMenu()
  win.loadFile(path.join(__dirname, 'src', 'index.html'))
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) {
      e.preventDefault()
      if (/^https?:/i.test(url)) shell.openExternal(url)
    }
  })
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen())
      e.preventDefault()
    } else if (input.key === 'F12') {
      win.webContents.toggleDevTools()
      e.preventDefault()
    }
  })
}

function send(ch, ...args) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(ch, ...args)
}

function setupIpc() {
  ipcMain.handle('site:get', (_e, url) => get(url))
  ipcMain.handle('site:resolve', (_e, src) => resolveTorrent(src))
  // bangumi 搜尋作品（v0 是 POST，只開放這一個用途）
  ipcMain.handle('bgm:search', async (_e, keyword) => {
    const res = await net.fetch('https://api.bgm.tv/v0/search/subjects?limit=24', {
      method: 'POST',
      headers: { 'User-Agent': `HanaBT/${app.getVersion()} (https://github.com/DLIN131/HanaBT)`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ keyword: String(keyword || '').slice(0, 100), sort: 'match', filter: { type: [2], nsfw: false } }),
    })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    return res.json()
  })

  ipcMain.on('store:load', (e) => {
    e.returnValue = store
  })
  ipcMain.handle('store:set', (_e, key, value) => {
    if (key === 'settings') {
      store.settings = { ...store.settings, ...value }
      manager.applyLimits()
    } else store[key] = value
    saveStore()
    return store.settings
  })
  ipcMain.handle('dialog:dir', async (_e, current) => {
    const r = await dialog.showOpenDialog(mainWin, { defaultPath: current, properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? '' : r.filePaths[0]
  })

  ipcMain.handle('dl:add', (_e, src) => manager.add(src))
  ipcMain.handle('dl:list', () => manager.list())
  ipcMain.handle('dl:pause', (_e, id) => manager.pause(id))
  ipcMain.handle('dl:resume', (_e, id) => manager.resume(id))
  ipcMain.handle('dl:remove', (_e, id, withFiles) => manager.remove(id, withFiles))
  ipcMain.handle('dl:open', (_e, id) => {
    const f = manager.mainFile(id)
    // 執行檔、腳本、捷徑不直接開（偽裝成影片的病毒最常見的手法），改成打開所在資料夾
    if (f && isDangerous(f)) {
      if (!process.env.HANABT_HIDDEN) shell.showItemInFolder(f) // 測試時不開檔案總管（畫面不能跳出東西）
      return 'blocked'
    }
    if (f && fs.existsSync(f)) return shell.openPath(f)
    return 'not-found'
  })
  ipcMain.handle('dl:folder', (_e, id) => {
    const f = manager.mainFile(id)
    if (f && fs.existsSync(f)) return shell.showItemInFolder(f)
    const j = manager.get(id)
    return shell.openPath(j ? j.dir : settings().downloadDir)
  })
  ipcMain.handle('shell:external', (_e, url) => {
    if (/^(magnet:|https?:)/i.test(url)) return shell.openExternal(url)
  })
  ipcMain.handle('shell:dir', (_e, dir) => {
    fs.mkdirSync(dir, { recursive: true })
    return shell.openPath(dir)
  })

  // 邊下邊播
  ipcMain.handle('stream:start', async (_e, src) => {
    const id = await manager.addStream(src)
    return { id, url: stream.url(id, src.index, src.info?.files?.[src.index]?.path) }
  })
  ipcMain.handle('stream:url', (_e, id, index) => {
    const j = manager.get(id)
    return j ? stream.url(id, index, j.files?.[index]?.path) : ''
  })
  ipcMain.handle('stream:status', (_e, id, index) => manager.fileStatus(id, index))
  ipcMain.handle('stream:keep', (_e, id) => manager.keep(id))
  // 播放前看影片格式（MKV 檔頭的軌道資訊）
  ipcMain.handle('stream:probe', async (_e, id, index) => {
    const src = await manager.streamFile(id, index)
    return probe(src, src.name)
  })
  // MKV 內封字幕：已經抓到的先回傳，之後的用 stream:sub 事件推
  ipcMain.handle('stream:subs', (_e, id, index) => {
    const j = manager.get(id)
    const f = j?.files?.[index]
    if (f && /\.mkv$/i.test(f.path)) {
      const s = manager.fileStatus(id, index)
      if (s && s.length && s.done >= s.length) stream.parseFullFile(id, index, path.join(j.dir, f.path))
    }
    return stream.subtitles(id, index)
  })
  ipcMain.handle('player:detect', () => player.detect())
  ipcMain.handle('net:info', () => manager.netInfo())
  ipcMain.handle('net:refresh-trackers', () => manager.refreshTrackers())
  ipcMain.handle('net:scrape', (_e, hashes) => scrape(Array.isArray(hashes) ? hashes : []))
  ipcMain.handle('app:relaunch', () => {
    app.relaunch()
    app.quit()
  })
  ipcMain.handle('player:open', (_e, target) => {
    if (!target.startsWith('http://127.0.0.1:')) throw new Error('只能開本機播放網址')
    return player.open(target, settings().player)
  })
  ipcMain.handle('player:pick', async () => {
    const r = await dialog.showOpenDialog(mainWin, { title: '選擇播放器', filters: [{ name: '程式', extensions: ['exe'] }], properties: ['openFile'] })
    return r.canceled ? '' : r.filePaths[0]
  })
}

if (!process.env.HANABT_HIDDEN && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWin || mainWin.isDestroyed()) return
    if (mainWin.isMinimized()) mainWin.restore()
    mainWin.show()
    mainWin.focus()
  })

  app.whenReady().then(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    loadStore()
    setupIpc()
    updater.setup()
    manager.init(DATA_DIR, settings, (list, ev) => {
      send('dl:update', list)
      if (ev?.finished && settings().notify && Notification.isSupported() && !process.env.HANABT_HIDDEN) {
        new Notification({ title: '下載完成', body: ev.finished.name || ev.finished.title }).show()
      }
      // 防毒掃描發現威脅：不管通知設定都要講
      if (ev?.threat && Notification.isSupported() && !process.env.HANABT_HIDDEN) {
        new Notification({ title: '⚠ Windows Defender 發現威脅', body: `${ev.threat.name || ev.threat.title}\n已交給 Windows Defender 處理，請到「下載」看詳情` }).show()
      }
    })
    stream.onSubtitles((id, index, payload) => send('stream:sub', { id, index, ...payload }))
    stream.start((id, index) => manager.streamFile(id, index)).then(() => createWindow())
  })

  let quitting = false
  app.on('before-quit', (e) => {
    if (quitting) return
    e.preventDefault()
    quitting = true
    manager.shutdown().finally(() => app.exit(0))
  })
  app.on('window-all-closed', () => app.quit())
}
