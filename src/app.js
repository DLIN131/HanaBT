// HanaBT 介面：hash 路由 + 各頁面
const { SORTS, SORT_INFO, POPULAR_TEAMS } = window.site
const view = document.getElementById('view')
const scroller = document.getElementById('scroller')
const backbar = document.getElementById('backbar')

const WEEK = ['', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日']
const TABS = ['home', 'browse', 'week', 'search', 'follow', 'downloads', 'settings']

// ================= 小工具 =================
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}
function h(html) {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}
const ICONS = {
  download: '<path d="M12 3v12M7 10l5 5 5-5" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />',
  magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3" /><path d="M6 7h4M14 7h4" />',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />',
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5z" />',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />',
  open: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><path d="M15 3h6v6M10 14 21 3" />',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z" />',
  search: '<circle cx="11" cy="11" r="7.5" /><path d="m21 21-4.6-4.6" />',
  x: '<path d="M18 6 6 18M6 6l12 12" />',
  check: '<path d="M20 6 9 17l-5-5" />',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" />',
  up: '<path d="M12 19V5M5 12l7-7 7 7" />',
  down: '<path d="M12 5v14M19 12l-7 7-7-7" />',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" /><path d="M21 3v5h-5" />',
  tv: '<rect x="2" y="4" width="20" height="14" rx="2" /><path d="m10 8.5 4.5 2.5-4.5 2.5z" /><path d="M8 21h8" />',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />',
}
const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`

function fmtBytes(n) {
  if (!n) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1024 && i < u.length - 1) (n /= 1024), i++
  return `${n.toFixed(i && n < 100 ? 1 : 0)} ${u[i]}`
}
const fmtSpeed = (n) => fmtBytes(n) + '/s'
function fmtEta(sec) {
  if (!isFinite(sec) || sec <= 0) return ''
  if (sec < 60) return `${Math.ceil(sec)} 秒`
  if (sec < 3600) return `${Math.floor(sec / 60)} 分 ${Math.round(sec % 60)} 秒`
  if (sec < 86400 * 2) return `${Math.floor(sec / 3600)} 小時 ${Math.round((sec % 3600) / 60)} 分`
  return `${Math.round(sec / 86400)} 天`
}

let toastTimer = null
function toast(msg, action) {
  const el = document.getElementById('toast')
  el.innerHTML = `<span>${esc(msg)}</span>`
  if (action) {
    const b = h(`<button>${esc(action.label)}</button>`)
    b.onclick = () => {
      el.classList.remove('show')
      action.run()
    }
    el.appendChild(b)
  }
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2600)
}

async function copy(textValue, msg = '已複製') {
  try {
    await navigator.clipboard.writeText(textValue)
    toast(msg)
  } catch {
    toast('複製失敗')
  }
}

function loading(msg = '載入中…') {
  return h(`<div class="center"><div class="spinner"></div><span>${esc(msg)}</span></div>`)
}
function errorBox(msg, retry) {
  const el = h(`<div class="center error"><span>${esc(msg)}</span></div>`)
  if (retry) {
    const b = h(`<button>${ic('refresh')}重試</button>`)
    b.onclick = retry
    el.appendChild(b)
  }
  return el
}
function errMsg(e) {
  const m = String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  if (/HTTP 5\d\d/.test(m)) return '網站暫時無法連線（' + m + '），稍後再試'
  if (/ERR_|fetch failed|ENOTFOUND|ETIMEDOUT/i.test(m)) return '連不上網站，請檢查網路（' + m + '）'
  return m
}

function modal(inner, { wide = false, onClose } = {}) {
  const back = h(`<div class="modal-backdrop"><div class="modal ${wide ? 'wide' : ''}"></div></div>`)
  const box = back.firstElementChild
  if (typeof inner === 'string') box.innerHTML = inner
  else box.appendChild(inner)
  const close = () => {
    back.remove()
    document.removeEventListener('keydown', onKey)
    onClose?.()
  }
  const onKey = (e) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  back.addEventListener('mousedown', (e) => e.target === back && close())
  document.body.appendChild(back)
  return { box, close }
}

function confirmBox(title, body, okLabel = '確定', { danger = false, check } = {}) {
  return new Promise((resolve) => {
    const m = modal(`<h3>${esc(title)}</h3><p class="muted">${body}</p>${check ? `<label class="check-row"><input type="checkbox" id="cb-extra"> ${esc(check)}</label>` : ''}<div class="modal-actions"><button class="cancel">取消</button><button class="${danger ? 'danger' : 'primary'} ok">${esc(okLabel)}</button></div>`, { onClose: () => resolve(null) })
    m.box.querySelector('.cancel').onclick = () => m.close()
    m.box.querySelector('.ok').onclick = () => {
      const extra = check ? m.box.querySelector('#cb-extra').checked : false
      resolve({ extra })
      m.close()
    }
  })
}

// ================= 資源標題的標籤（畫質、字幕語言、合集） =================
function titleTags(t) {
  const tags = []
  const res = /(2160|1080|720|480)[pP]|4K/i.exec(t)
  if (res) tags.push(['res', /4K|2160/i.test(res[0]) ? '4K' : res[1] + 'P'])
  if (/繁|CHT|BIG5|TC\b|简繁|簡繁/i.test(t)) tags.push(['lang', /简繁|簡繁|CHS.?CHT|GB.?BIG5/i.test(t) ? '簡繁' : '繁中'])
  else if (/简|CHS|GB\b|SC\b/i.test(t)) tags.push(['lang', '簡中'])
  if (/合集|全集|\d{1,3}\s*[-~]\s*\d{1,3}\s*(\]|【|話|话|集|Fin)|Batch|BDRip|BDBOX|BD-?BOX/i.test(t)) tags.push(['pack', '合集'])
  if (/HEVC|x265|H\.?265/i.test(t)) tags.push(['codec', 'HEVC'])
  if (/\.mkv|MKV/.test(t)) tags.push(['fmt', 'MKV'])
  else if (/MP4/i.test(t)) tags.push(['fmt', 'MP4'])
  return tags
}

function sortBadge(sort, name) {
  if (name === 'nyaa') return '<span class="sort-badge nyaa" style="--c:#3fa9f5" title="來自 nyaa.si">nyaa</span>'
  const s = SORT_INFO[sort] || { name: name || '其他', color: '#a6a6b8' }
  return `<span class="sort-badge" style="--c:${s.color || '#a6a6b8'}">${esc(s.name)}</span>`
}

/** 做種 / 下載中 / 完成：查過公開 tracker 的用實際人數（綠色），沒查過的是網站統計 */
function statsHtml(it) {
  const src = it.live ? '實際人數（公開 tracker 統計）' : '網站統計（只算網站自己的 tracker，實際通常更多）'
  return `<span class="stat seed ${it.live ? 'live' : ''}" title="做種 · ${src}">${ic('up')}${seedsOf(it)}</span>
    <span class="stat leech" title="下載中 · ${src}">${ic('down')}${leechOf(it)}</span>
    <span class="stat done" title="已完成 · ${src}">${ic('check')}${doneOf(it)}</span>`
}

/** 列表畫好之後再查實際做種數，查到就更新那幾列 */
function refreshLive(rows) {
  const items = rows.map((r) => r._it)
  liveStats(items).then((changed) => {
    if (changed) for (const r of rows) r._refresh?.()
  })
}

// 一筆資源（列表裡的一列）
function resRow(it, opts = {}) {
  const tags = titleTags(it.title)
  const href = it.source === 'nyaa' ? '#' : `#/topic?p=${encodeURIComponent(it.path)}`
  const row = h(`<div class="res ${opts.isNew ? 'is-new' : ''}">
    ${sortBadge(it.sort, it.sortName)}
    <div class="res-main">
      <a class="res-title" href="${href}" title="${esc(it.title)}">${opts.isNew ? '<b class="new-dot">新</b>' : ''}${esc(it.title)}</a>
      <div class="res-meta">
        ${it.team ? `<span class="team" title="只看這個字幕組">${esc(it.team.name)}</span>` : it.user ? `<span class="user">${esc(it.user.name)}</span>` : ''}
        <span title="${esc(it.date)}">${esc(it.when)}</span>
        <span class="size">${esc(it.size)}</span>
        <span class="stats">${statsHtml(it)}</span>
        ${tags.map(([k, v]) => `<span class="tt tt-${k}">${v}</span>`).join('')}
        <span class="hint">${seedHint(it)}</span>
      </div>
    </div>
    <div class="res-actions">
      <button class="icon-btn copy" title="複製磁力連結">${ic('magnet')}</button>
      <button class="play-btn" title="邊下載邊播放">${ic('play')}線上看</button>
      <button class="dl-btn">${ic('download')}下載</button>
    </div>
  </div>`)
  row.querySelector('.dl-btn').onclick = () => openDownload(it)
  row.querySelector('.play-btn').onclick = () => openStream(it)
  row.querySelector('.copy').onclick = () => copy(it.magnet, '已複製磁力連結')
  // nyaa 的資源沒有動漫花園的資源頁：點標題直接看檔案清單
  if (it.source === 'nyaa')
    row.querySelector('.res-title').onclick = (e) => {
      e.preventDefault()
      openDownload(it)
    }
  const team = row.querySelector('.team')
  if (team && opts.onTeam) team.onclick = () => opts.onTeam(it)
  else if (team && it.source !== 'nyaa') team.onclick = () => go(`#/browse?team=${it.team.id}`)
  else if (team) team.classList.add('plain')
  row._it = it
  row._refresh = () => {
    row.querySelector('.stats').innerHTML = statsHtml(it)
    row.querySelector('.hint').innerHTML = seedHint(it)
  }
  return row
}

/**
 * 會一直往下載入的資源列表。q = 列表查詢；filter(item) 可以在本地過濾
 */
function feed(container, q, opts = {}) {
  const list = h('<div class="res-list"></div>')
  const foot = h('<div class="feed-foot"></div>')
  container.append(list, foot)
  let page = 0
  let busy = false
  let done = false
  let count = 0
  const all = []
  const io = new IntersectionObserver((es) => es[0].isIntersecting && more(), { root: scroller, rootMargin: '600px' })
  async function more() {
    if (busy || done || !list.isConnected) return
    busy = true
    foot.replaceChildren(loading())
    try {
      const r = await (opts.fetch || window.site.fetchList)({ ...q, page: page + 1 })
      page++
      const rows = []
      for (const it of r.items) {
        all.push(it)
        if (opts.filter && !opts.filter(it)) continue
        rows.push(resRow(it, { onTeam: opts.onTeam, isNew: opts.isNew?.(it) }))
        count++
      }
      list.append(...rows)
      refreshLive(rows)
      opts.onPage?.(r.items, all)
      done = !r.hasNext || !r.items.length || (opts.maxPages && page >= opts.maxPages)
      foot.replaceChildren()
      if (done) {
        if (!count) foot.appendChild(h(`<div class="center muted">${esc(opts.empty || '沒有資源')}</div>`))
        else foot.appendChild(h('<div class="end muted">到底了</div>'))
        io.disconnect()
      } else {
        const b = h('<button class="more-btn">載入更多</button>')
        b.onclick = more
        foot.appendChild(b)
      }
    } catch (e) {
      foot.replaceChildren(errorBox(errMsg(e), () => ((busy = false), more())))
      busy = false
      return
    }
    busy = false
    // 過濾掉太多、畫面還沒滿的時候繼續載
    if (!done && opts.filter && count < 20 && page < 8) more()
  }
  io.observe(foot)
  more()
  return {
    refilter() {
      list.replaceChildren()
      count = 0
      for (const it of all) {
        if (opts.filter && !opts.filter(it)) continue
        list.appendChild(resRow(it, { onTeam: opts.onTeam, isNew: opts.isNew?.(it) }))
        count++
      }
      if (!count && done) foot.replaceChildren(h(`<div class="center muted">${esc(opts.empty || '沒有資源')}</div>`))
    },
    more,
  }
}

function chips(label, options, selected, onSelect) {
  const el = h(`<div class="chips"><span class="label">${esc(label)}</span></div>`)
  for (const [v, name] of options) {
    const b = h(`<button class="${String(v) === String(selected) ? 'on' : ''}">${esc(name)}</button>`)
    b.onclick = () => onSelect(v)
    el.appendChild(b)
  }
  return el
}

// ================= 下載對話框 =================
// 先拿 .torrent 檔（快）；網址猜錯就讀詳情頁拿正確的；都不行才用磁力連結從 DHT 找
async function resolveInfo(it, status) {
  if (it.torrentUrl) {
    try {
      return await window.hana.resolve({ torrentUrl: it.torrentUrl })
    } catch {}
  }
  if (it.path) {
    try {
      status('讀取資源頁面…')
      const d = await window.site.fetchDetail(it.path)
      if (d.torrentUrl && d.torrentUrl !== it.torrentUrl) {
        it.torrentUrl = d.torrentUrl
        try {
          return await window.hana.resolve({ torrentUrl: d.torrentUrl })
        } catch {}
      }
      it.magnet = it.magnet || d.magnet
    } catch {}
  }
  status('從 BT 網路找種子資訊（最多 2 分鐘）…')
  return window.hana.resolve({ magnet: it.magnet })
}

function fileTree(files) {
  // 依資料夾分組顯示（大部分種子只有一層）
  const box = h('<div class="file-pick"></div>')
  files.forEach((f, i) => {
    const parts = f.path.split(/[\\/]/)
    const name = parts.pop()
    const dir = parts.slice(1).join(' / ')
    box.appendChild(
      h(`<label class="file-row ${isDangerousName(name) ? 'danger' : ''}"><input type="checkbox" data-i="${i}" ${isDangerousName(name) ? '' : 'checked'}>
        <span class="fname" title="${esc(f.path)}">${dir ? `<span class="fdir">${esc(dir)} / </span>` : ''}${esc(name)}</span>
        <span class="fsize">${fmtBytes(f.length)}</span></label>`),
    )
  })
  return box
}

async function openDownload(it) {
  const settings = window.store.settings()
  const box = h(`<div class="dl-dialog">
    <h3>下載</h3>
    <div class="dl-title">${esc(it.title)}</div>
    ${it.seeds !== undefined ? '<div class="dl-seeds muted"></div>' : ''}
    <div class="safety"></div>
    <div class="dl-body"></div>
    <div class="dl-dir"><span class="muted">存到</span><span class="dir-path"></span><button class="small change-dir">${ic('folder')}變更</button></div>
    <div class="modal-actions">
      <button class="watch" disabled>${ic('play')}線上看</button>
      <button class="ext" title="交給電腦上的 BT 軟體（qBittorrent 等）">${ic('open')}用外部 BT 程式</button>
      <button class="copy-mg">${ic('magnet')}複製磁力</button>
      ${it.url ? `<button class="icon-btn src-page" title="在 nyaa.si 開啟資源頁面">${ic('link')}</button>` : ''}
      <span class="grow"></span>
      <button class="cancel">取消</button>
      <button class="primary start" disabled>${ic('download')}開始下載</button>
    </div>
  </div>`)
  let dir = settings.downloadDir
  let alive = true
  const m = modal(box, { wide: true, onClose: () => (alive = false) })
  const body = box.querySelector('.dl-body')
  const seedsEl = box.querySelector('.dl-seeds')
  const drawSeeds = () => {
    if (!seedsEl) return
    seedsEl.innerHTML = it.live
      ? `<span class="live-n" title="向公開 tracker 查到的人數（只靠 DHT 的人查不到，實際可能更多）">實際：<b>${seedsOf(it)}</b> 人做種 · ${leechOf(it)} 人下載中 · ${doneOf(it)} 人下載完</span> ${seedHint(it)}`
      : `<span title="網站只統計自己的 tracker，實際找得到的人通常更多">網站統計：${it.seeds} 人做種 · ${it.leech} 人下載中</span> ${seedHint(it)}`
  }
  drawSeeds()
  liveStats([it]).then(() => alive && drawSeeds())
  const dirEl = box.querySelector('.dir-path')
  const startBtn = box.querySelector('.start')
  dirEl.textContent = dir
  box.querySelector('.change-dir').onclick = async () => {
    const d = await window.hana.pickDir(dir)
    if (d) dirEl.textContent = dir = d
  }
  box.querySelector('.cancel').onclick = m.close
  box.querySelector('.copy-mg').onclick = () => copy(it.magnet, '已複製磁力連結')
  box.querySelector('.src-page')?.addEventListener('click', () => window.hana.external(it.url))
  box.querySelector('.ext').onclick = () => {
    window.hana.external(it.magnet)
    m.close()
  }
  const st = h('<div class="center small-center"><div class="spinner"></div><span class="st">讀取種子資訊…</span></div>')
  body.appendChild(st)
  let info
  try {
    info = await resolveInfo(it, (s) => (st.querySelector('.st').textContent = s))
  } catch (e) {
    if (!alive) return
    body.replaceChildren(errorBox('拿不到種子資訊：' + errMsg(e) + '。可以改用外部 BT 程式。'))
    return
  }
  if (!alive) return
  const tree = fileTree(info.files)
  const summary = h('<div class="pick-summary"></div>')
  const tools = h(`<div class="pick-tools"><button class="small all">全選</button><button class="small none">全不選</button><button class="small videos">只選影片</button></div>`)
  const update = () => {
    const sel = [...tree.querySelectorAll('input:checked')].map((c) => Number(c.dataset.i))
    const size = sel.reduce((s, i) => s + info.files[i].length, 0)
    summary.innerHTML = `${info.files.length} 個檔案，已選 <b>${sel.length}</b> 個，共 <b>${fmtBytes(size)}</b>`
    startBtn.disabled = !sel.length
    return sel
  }
  tree.addEventListener('change', update)
  const setAll = (fn) => {
    tree.querySelectorAll('input').forEach((c) => (c.checked = fn(info.files[Number(c.dataset.i)])))
    update()
  }
  tools.querySelector('.all').onclick = () => setAll(() => true)
  tools.querySelector('.none').onclick = () => setAll(() => false)
  tools.querySelector('.videos').onclick = () => setAll((f) => /\.(mkv|mp4|avi|ts|m2ts|webm|mov|flv|wmv|rmvb)$/i.test(f.path))
  body.replaceChildren(summary, info.files.length > 1 ? tools : '', tree)
  const safe = safetyReport(info.files.map((f) => f.path), it.sort)
  if (safe.level !== 'ok') {
    const sf = box.querySelector('.safety')
    sf.className = 'safety ' + safe.level
    sf.innerHTML = safe.html
  }
  update()
  const watchBtn = box.querySelector('.watch')
  watchBtn.disabled = !info.files.some((f) => isVideo(f.path))
  watchBtn.onclick = () => {
    m.close()
    chooseEpisode(it, info)
  }
  startBtn.onclick = async () => {
    const selected = update()
    startBtn.disabled = true
    try {
      const r = await window.hana.dl.add({
        magnet: it.magnet,
        info,
        selected: selected.length === info.files.length ? null : selected,
        dir,
        title: it.title,
        topic: it.path || '',
      })
      m.close()
      toast(r.existed ? '這個資源已經在下載清單裡' : '已加入下載', { label: '查看', run: () => go('#/downloads') })
    } catch (e) {
      startBtn.disabled = false
      toast('加入失敗：' + errMsg(e))
    }
  }
}

// ================= 追番（訂閱關鍵字） =================
function follows() {
  return window.store.get('follows', [])
}
function isFollowed(key) {
  return follows().some((f) => f.key === key)
}
function toggleFollow(entry) {
  let list = follows()
  if (list.some((f) => f.key === entry.key)) {
    list = list.filter((f) => f.key !== entry.key)
    toast('已取消追番')
  } else {
    list = [{ ...entry, added: Date.now(), seen: '' }, ...list]
    toast('已加入追番')
  }
  window.store.set('follows', list)
  return list.some((f) => f.key === entry.key)
}
function markSeen(key, date) {
  const list = follows()
  const f = list.find((x) => x.key === key)
  if (f && date && date > (f.seen || '')) {
    f.seen = date
    window.store.set('follows', list)
  }
}

// ================= 路由 =================
let navStack = []
let pageCleanup = null // 離開頁面時要做的事（播放頁：存進度、停止讀檔）
function go(hash) {
  location.hash = hash
}
function parseHash() {
  const raw = location.hash.slice(1) || '/home'
  const [p, qs] = raw.split('?')
  return { page: p.replace(/^\//, '') || 'home', q: Object.fromEntries(new URLSearchParams(qs || '')) }
}
function goBack() {
  if (navStack.length > 1) history.back()
  else go('#/home')
}
backbar.querySelector('.back-btn').onclick = goBack
window.addEventListener('mouseup', (e) => {
  if (e.button === 3) {
    e.preventDefault()
    goBack()
  }
})
window.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)
  if ((e.altKey && e.key === 'ArrowLeft') || (e.key === 'Backspace' && !typing)) {
    if (document.querySelector('.modal-backdrop')) return
    e.preventDefault()
    goBack()
  } else if (e.ctrlKey && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    if (parseHash().page === 'search') document.querySelector('.search-box input')?.focus()
    else go('#/search')
  }
})

const scrollMemo = new Map()
let renderId = 0
function render() {
  const { page, q } = parseHash()
  const key = location.hash
  if (navStack[navStack.length - 2] === key) navStack.pop()
  else if (navStack[navStack.length - 1] !== key) navStack.push(key)
  if (navStack.length > 50) navStack = navStack.slice(-50)

  const tab = TABS.includes(page) ? page : page === 'anime' ? (q.from || 'week') : page === 'topic' || page === 'play' ? '' : 'home'
  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab))
  backbar.classList.toggle('show', !TABS.includes(page))
  renderId++
  if (pageCleanup) {
    const fn = pageCleanup
    pageCleanup = null
    fn(location.hash)
  }
  view.replaceChildren()
  scroller.scrollTop = 0
  const pages = { home: pageHome, browse: pageBrowse, week: pageWeek, search: pageSearch, follow: pageFollow, downloads: pageDownloads, settings: pageSettings, topic: pageTopic, anime: pageAnime, play: pagePlay }
  ;(pages[page] || pageHome)(q)
}
window.addEventListener('hashchange', render)

// ================= 首頁 =================
async function pageHome() {
  view.appendChild(h('<h1>首頁</h1>'))
  // 今日新番
  const today = ((new Date().getDay() + 6) % 7) + 1
  const sec = h(`<section><h2>今日新番 · ${WEEK[today]}<span class="more">完整時間表 ›</span></h2></section>`)
  sec.querySelector('.more').onclick = () => go('#/week')
  const row = h('<div class="row"></div>')
  row.appendChild(loading())
  sec.appendChild(row)
  view.appendChild(sec)
  window.site
    .fetchCalendar()
    .then((days) => {
      const d = days.find((x) => x.weekday === today)
      row.replaceChildren(...(d?.items || []).slice(0, 20).map((a) => animeCard(a)))
      if (!d?.items.length) row.replaceChildren(h('<div class="muted pad">今天沒有新番</div>'))
    })
    .catch((e) => row.replaceChildren(errorBox('新番時間表讀不到：' + errMsg(e))))

  // 繼續觀看（邊下邊播看到一半的）
  const cw = h('<section class="cw-sec" style="display:none"><h2>繼續觀看</h2><div class="cw-row"></div></section>')
  view.appendChild(cw)
  window.hana.dl.list().then((jobs) => {
    if (cw.isConnected && continueWatching(cw.querySelector('.cw-row'), jobs)) cw.style.display = ''
  })

  // 追番有更新
  const fl = follows()
  if (fl.length) {
    const fsec = h('<section><h2>追番更新<span class="more">全部追番 ›</span></h2><div class="follow-strip"></div></section>')
    fsec.querySelector('.more').onclick = () => go('#/follow')
    view.appendChild(fsec)
    followStrip(fsec.querySelector('.follow-strip'), fl.slice(0, 8))
  }

  const latest = h('<section><h2>最新資源<span class="more">依分類瀏覽 ›</span></h2></section>')
  latest.querySelector('.more').onclick = () => go('#/browse')
  const cats = h('<div class="cat-tiles"></div>')
  for (const s of SORTS.slice(1)) {
    const t = h(`<button class="cat-tile" style="--c:${s.color}">${esc(s.name)}</button>`)
    t.onclick = () => go(`#/browse?sort=${s.id}`)
    cats.appendChild(t)
  }
  latest.appendChild(cats)
  view.appendChild(latest)
  feed(latest, {}, { maxPages: 3 })
}

function animeCard(a, from = 'week') {
  const followed = isFollowed('bgm:' + a.id)
  const el = h(`<div class="card" tabindex="0">
    <div class="cover"><img loading="lazy" referrerpolicy="no-referrer" alt="">${a.score ? `<span class="score">${a.score.toFixed(1)}</span>` : ''}${followed ? `<span class="fav-mark">${ic('heart')}</span>` : ''}</div>
    <div class="name" title="${esc(a.jp)}">${esc(a.name)}</div>
    <div class="sub">${a.sub ? esc(a.sub) : a.watchers ? `${a.watchers.toLocaleString()} 人在看` : esc(a.airDate)}</div>
  </div>`)
  const img = el.querySelector('img')
  if (a.cover) img.src = a.cover
  else img.remove()
  const open = () => go(`#/anime?${new URLSearchParams({ id: a.id, name: a.name, jp: a.jp, cover: a.cover || '', date: a.date || a.airDate || '', from })}`)
  el.onclick = open
  el.onkeydown = (e) => {
    e.key === 'Enter' && open()
  }
  return el
}

// ================= 分類 =================
// 動畫的「作品」分頁：年份、季度、類型（資料來自 bangumi.tv）
const NOW = new Date()
const CUR_YEAR = NOW.getFullYear()
const CUR_SEASON = [1, 4, 7, 10][Math.floor(NOW.getMonth() / 3)]
const SEASONS = [[0, '全年'], [1, '1月・冬'], [4, '4月・春'], [7, '7月・夏'], [10, '10月・秋']]
const WORK_TYPES = [['tv', 'TV 動畫', 1], ['movie', '劇場版', 3], ['ova', 'OVA', 2], ['web', 'WEB', 5], ['all', '全部', 0]]
const WORK_ORDERS = [['hot', '熱門'], ['score', '評分'], ['date', '播出日期']]

async function pageBrowse(q) {
  const sort = Number(q.sort) || 0
  const team = Number(q.team) || 0
  const parent = SORT_INFO[sort]?.parent ?? 0
  // 動畫預設看「作品」（依年份、季度），也可以切回資源列表
  const mode = parent === 2 && sort === 2 && !team && q.mode !== 'list' ? 'works' : 'list'
  const works = {
    y: Number(q.y) || CUR_YEAR,
    s: q.s !== undefined ? Number(q.s) : CUR_SEASON,
    t: WORK_TYPES.some(([k]) => k === q.t) ? q.t : 'tv',
    o: WORK_ORDERS.some(([k]) => k === q.o) ? q.o : 'hot',
  }
  const set = (patch) => {
    const n = { sort, team, mode, ...works, ...patch }
    const p = new URLSearchParams()
    if (n.sort) p.set('sort', n.sort)
    if (n.team) p.set('team', n.team)
    if (n.sort === 2 && !n.team) {
      if (n.mode === 'list') p.set('mode', 'list')
      else {
        if (n.y !== CUR_YEAR) p.set('y', n.y)
        if (n.s !== CUR_SEASON) p.set('s', n.s)
        if (n.t !== 'tv') p.set('t', n.t)
        if (n.o !== 'hot') p.set('o', n.o)
      }
    }
    location.replace('#/browse' + (p.toString() ? '?' + p : ''))
  }
  view.appendChild(h('<h1>分類</h1>'))
  const filters = h('<div class="filters"></div>')
  view.appendChild(filters)
  filters.appendChild(chips('類別', SORTS.map((s) => [s.id, s.name]), parent, (v) => set({ sort: v, team: 0, mode: 'works' })))
  if (parent === 2) {
    const tabs = h(`<div class="mode-tabs"><button data-m="works">${ic('heart')}作品（年份・季度）</button><button data-m="list">${ic('download')}最新資源</button></div>`)
    tabs.querySelector(`[data-m="${mode}"]`).classList.add('on')
    tabs.querySelectorAll('button').forEach((b) => (b.onclick = () => set(b.dataset.m === 'works' ? { mode: 'works', sort: 2, team: 0 } : { mode: 'list' })))
    filters.appendChild(tabs)
  }
  if (mode === 'works') return browseWorks(filters, works, set)

  const subs = SORTS.find((s) => s.id === parent)?.subs
  if (subs) filters.appendChild(chips('子類', [[parent, '全部'], ...subs.map((s) => [s.id, s.name])], sort, (v) => set({ sort: v })))

  // 字幕組：常用的直接點，其他從下拉選
  const teamRow = chips('字幕組', [[0, '全部'], ...POPULAR_TEAMS], team, (v) => set({ team: v }))
  const sel = h('<select class="team-select"><option value="">更多字幕組…</option></select>')
  teamRow.appendChild(sel)
  filters.appendChild(teamRow)
  window.site
    .fetchTeams()
    .then((teams) => {
      for (const [id, name] of teams) sel.appendChild(h(`<option value="${id}">${esc(name)}</option>`))
      if (team && !POPULAR_TEAMS.some(([id]) => id === team)) {
        sel.value = String(team)
        sel.classList.add('on')
      }
    })
    .catch(() => {})
  sel.onchange = () => {
    sel.value && set({ team: Number(sel.value) })
  }

  feed(view, { sort, team }, { onTeam: (it) => set({ team: it.team.id }) })
}

async function browseWorks(filters, w, set) {
  // 年份：最近 8 年直接點，更早的從下拉選
  const years = Array.from({ length: 8 }, (_, i) => CUR_YEAR - i)
  const yearRow = chips('年份', years.map((y) => [y, String(y)]), w.y, (v) => set({ y: v }))
  const older = h('<select class="team-select"><option value="">更早…</option></select>')
  for (let y = CUR_YEAR - 8; y >= 1970; y--) older.appendChild(h(`<option value="${y}">${y}</option>`))
  if (w.y < CUR_YEAR - 7) {
    older.value = String(w.y)
    older.classList.add('on')
  }
  older.onchange = () => {
    older.value && set({ y: Number(older.value) })
  }
  yearRow.appendChild(older)
  filters.appendChild(yearRow)
  filters.appendChild(chips('季度', SEASONS, w.s, (v) => set({ s: v })))
  filters.appendChild(chips('類型', WORK_TYPES.map(([k, n]) => [k, n]), w.t, (v) => set({ t: v })))
  filters.appendChild(chips('排序', WORK_ORDERS, w.o, (v) => set({ o: v })))

  const season = SEASONS.find(([m]) => m === w.s)[1]
  const type = WORK_TYPES.find(([k]) => k === w.t)
  const head = h(`<p class="muted hint-line">${w.y} 年 ${w.s ? season.replace('・', ' ') + '番' : '全年'} · ${type[1]}（資料來自 bangumi.tv，點作品會搜尋它的資源）</p>`)
  view.appendChild(head)
  const grid = h('<div class="grid"></div>')
  const foot = h('<div class="feed-foot"></div>')
  view.append(grid, foot)
  foot.appendChild(loading('讀取作品清單…'))
  const id = renderId
  let list
  try {
    list = await window.site.fetchSubjects({ year: w.y, month: w.s, cat: type[2] })
  } catch (e) {
    if (id === renderId) foot.replaceChildren(errorBox(errMsg(e), render))
    return
  }
  if (id !== renderId) return
  const sorted = [...list].sort((a, b) =>
    w.o === 'score' ? b.score - a.score || b.hot - a.hot : w.o === 'date' ? String(b.date).localeCompare(String(a.date)) : b.hot - a.hot,
  )
  // 評分排序：太少人評的放後面，免得被兩三個人的高分洗到前面
  if (w.o === 'score') sorted.sort((a, b) => (b.votes >= 20) - (a.votes >= 20))
  head.textContent = head.textContent.replace('（', `，共 ${sorted.length} 部（`)
  foot.replaceChildren()
  if (!sorted.length) {
    foot.appendChild(h('<div class="center muted">這一季沒有資料</div>'))
    return
  }
  // 一次畫 60 張，捲到底再畫
  let shown = 0
  const more = () => {
    const next = sorted.slice(shown, shown + 60)
    grid.append(...next.map((a) => animeCard(a, 'browse')))
    shown += next.length
    if (shown >= sorted.length) {
      io.disconnect()
      foot.replaceChildren()
    }
  }
  const io = new IntersectionObserver((es) => es[0].isIntersecting && more(), { root: scroller, rootMargin: '800px' })
  foot.appendChild(h('<div class="end muted">　</div>'))
  more()
  io.observe(foot)
}

// ================= 新番時間表 =================
async function pageWeek(q) {
  const today = ((new Date().getDay() + 6) % 7) + 1
  const day = Number(q.d) || today
  view.appendChild(h('<h1>新番時間表</h1>'))
  view.appendChild(h('<p class="muted hint-line">資料來自 bangumi.tv 每日放送，點作品會在資源站搜尋這部的種子。</p>'))
  const tabs = h('<div class="week-tabs"></div>')
  for (let i = 1; i <= 7; i++) {
    const b = h(`<button class="${i === day ? 'on' : ''}">${WEEK[i].replace('星期', '週')}${i === today ? '<i>今天</i>' : ''}</button>`)
    b.onclick = () => location.replace(`#/week?d=${i}`)
    tabs.appendChild(b)
  }
  view.appendChild(tabs)
  const grid = h('<div class="grid"></div>')
  view.appendChild(loading())
  const id = renderId
  try {
    const days = await window.site.fetchCalendar()
    if (id !== renderId) return
    view.lastChild.remove()
    const d = days.find((x) => x.weekday === day)
    grid.append(...(d?.items || []).map((a) => animeCard(a)))
    view.appendChild(grid)
  } catch (e) {
    if (id !== renderId) return
    view.lastChild.replaceWith(errorBox(errMsg(e), render))
  }
}

// ================= 作品頁（從時間表 / 追番點進來） =================
function cleanName(s) {
  return String(s || '')
    .replace(/[：:！!？?。．·・‧、，,「」『』【】\[\]()（）~～\-—_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
/** 從作品名猜搜尋關鍵字：先試完整名稱，沒結果就縮短，再試日文名 */
function keywordCandidates(name, jp) {
  // 「剧场版 XXX」：「剧场版」這幾個字太常見，單獨拿來搜會搜到別部
  const c = cleanName(name).replace(/^(剧场版|劇場版|电影|電影|映画|总集篇|總集篇)\s*/g, '').trim() || cleanName(name)
  const out = [c]
  const main = c.replace(/\s*(第\s*[0-9一二三四五六七八九十]+\s*(季|期|部分|部|クール|章)|Season\s*\d+|S\d+|\d+(st|nd|rd|th)\s*Season|Part\s*\d+|2nd|3rd)\b.*$/i, '').trim()
  if (main && main !== c) out.push(main)
  const first = main.split(' ')[0]
  if (first && first.length >= 2 && !out.includes(first)) out.push(first)
  if (first && first.length > 8) out.push(first.slice(0, 8))
  const j = cleanName(jp)
  if (j && j !== c) {
    out.push(j)
    const jf = j.split(' ')[0]
    if (jf.length >= 3 && jf !== j) out.push(jf)
  }
  return [...new Set(out.filter(Boolean))]
}

async function pageAnime(q) {
  const key = 'bgm:' + q.id
  const kwCache = window.store.get('kw', {})
  const followed = follows().find((f) => f.key === key)
  const head = h(`<div class="detail-head">
    ${q.cover ? `<img class="poster" referrerpolicy="no-referrer" src="${esc(q.cover)}" alt="">` : ''}
    <div class="meta">
      <h1>${esc(q.name)}</h1>
      ${q.jp && q.jp !== q.name ? `<div class="muted">${esc(q.jp)}</div>` : ''}
      <div class="kw-row"><span class="muted">搜尋關鍵字</span><input class="kw-input" spellcheck="false"><button class="small kw-go">${ic('search')}重新搜尋</button></div>
      <div class="muted kw-tip">用空白分開的字會「全部都要有」，用 | 分開是「其中一個有就好」。</div>
      <div class="actions">
        <button class="follow-btn ${followed ? 'is-on' : ''}">${ic('heart')}<span>${followed ? '已追番' : '追番'}</span></button>
        <button class="bgm-btn">${ic('open')}bangumi 頁面</button>
      </div>
    </div>
  </div>`)
  view.appendChild(head)
  head.querySelector('.bgm-btn').onclick = () => window.hana.external(`https://bgm.tv/subject/${q.id}`)
  const input = head.querySelector('.kw-input')
  const body = h('<div></div>')
  view.appendChild(body)
  const id = renderId
  // 播出日期和別名（判斷是不是老番、nyaa 用英文名搜）
  const subjP = window.site.fetchSubject(q.id).catch(() => null)
  let extra = { jp: q.jp || '' }

  let keyword = followed?.keyword || kwCache[key] || ''
  if (!keyword) {
    body.appendChild(loading('找這部作品的資源…'))
    for (const k of keywordCandidates(q.name, q.jp)) {
      try {
        const r = await window.site.fetchList({ keyword: k })
        if (id !== renderId) return
        if (r.items.length) {
          keyword = k
          break
        }
      } catch {}
    }
    if (id !== renderId) return
    keyword = keyword || cleanName(q.name)
    kwCache[key] = keyword
    window.store.set('kw', kwCache)
  }
  input.value = keyword

  const followBtn = head.querySelector('.follow-btn')
  followBtn.onclick = () => {
    const on = toggleFollow({ key, name: q.name, jp: q.jp, cover: q.cover, keyword: input.value.trim() || keyword, bgm: q.id })
    followBtn.classList.toggle('is-on', on)
    followBtn.querySelector('span').textContent = on ? '已追番' : '追番'
  }
  const rerun = () => {
    const k = input.value.trim()
    if (!k) return
    kwCache[key] = k
    window.store.set('kw', kwCache)
    const list = follows()
    const f = list.find((x) => x.key === key)
    if (f) {
      f.keyword = k
      window.store.set('follows', list)
    }
    showResults(body, k, key, extra)
  }
  head.querySelector('.kw-go').onclick = rerun
  input.onkeydown = (e) => {
    e.key === 'Enter' && rerun()
  }
  const subj = await Promise.race([subjP, new Promise((r) => setTimeout(() => r(null), 5000))])
  if (id !== renderId) return
  extra = { jp: q.jp || subj?.name || '', aliases: subj?.aliases || [], old: isOldWork(subj?.date || q.date), bgm: q.id, name: q.name, cover: q.cover || '', play: q.play }
  if (extra.old) head.querySelector('h1').insertAdjacentHTML('beforeend', ` <span class="old-badge" title="播出超過一年">老番 · ${esc((subj?.date || q.date || '').slice(0, 4))}</span>`)
  showResults(body, keyword, key, extra)
}

/** 播出超過一年的算老番 */
function isOldWork(date) {
  const t = Date.parse(date || '')
  return Number.isFinite(t) && Date.now() - t > 365 * 86400e3
}

/** 從動漫花園的標題找英文 / 羅馬拼音名稱（「葬送的芙莉莲 / Sousou no Frieren - 29」→ Sousou no Frieren），給 nyaa 搜尋用 */
function latinNames(items) {
  const count = new Map()
  for (const it of items) {
    if (it.source === 'nyaa') continue
    for (let seg of it.title.split(/\s*[/|｜]\s*/)) {
      seg = seg
        .replace(/^(\s*(\[[^\]]*\]|【[^】]*】|★[^★]*★))+\s*/, '')
        .replace(/\s[-–]\s*\d.*$/, '')
        .replace(/\s*[[\]【】()（）].*$/, '')
        .trim()
      if (seg.length < 5 || seg.length > 60 || !/^[A-Za-z0-9 :;'!?.,&×\-]+$/.test(seg) || !/[A-Za-z]{3}/.test(seg)) continue
      if (/\b(\d{3,4}p|x26[45]|HEVC|AVC|AAC|FLAC|WEB|WebRip|BDRip|CHS|CHT|MP4|MKV|Baha|10bit)\b/i.test(seg)) continue
      const k = seg.toLowerCase()
      count.set(k, { name: seg, n: (count.get(k)?.n || 0) + 1 })
    }
  }
  return [...count.values()]
    .filter((x) => x.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map((x) => x.name)
}

const teamKey = (it) => (it.team ? 'n:' + it.team.name.toLowerCase() : 'u' + (it.user?.id || 0))

/**
 * 某個關鍵字的資源：動漫花園 + nyaa.si，查實際做種數，可以在本地用來源、字幕組、畫質、語言篩選。
 * extra：{ jp, aliases, old }（作品頁才有；old = 老番模式）
 */
function showResults(body, keyword, followKey, extra = {}) {
  body.replaceChildren()
  const old = !!extra.old
  const useNyaa = window.store.settings().nyaa !== false
  const state = { src: '', team: '', res: '', lang: '', pack: '' }
  // 選集播放（從作品頁來的才有）
  const ctx = extra.bgm ? { key: followKey, bgm: extra.bgm, name: extra.name, jp: extra.jp, cover: extra.cover, items: [], eps: [] } : null
  const epBox = ctx
    ? episodeBox(ctx, (ep) => {
        // 手動選版本：打開那一集（或合集）的版本清單
        if (viewOpt.mode !== 'group') setView({ mode: 'group' })
        openGroup(ep != null && els_has(ep) ? ep : 'batch', true)
      })
    : null
  if (epBox) {
    body.appendChild(epBox.el)
    window.site
      .fetchEpisodes(ctx.bgm)
      .then((eps) => {
        ctx.eps = eps
        epBox.update()
      })
      .catch(() => {})
  }
  let autoPlay = extra.play !== undefined && extra.play !== '' ? Number(extra.play) : null
  if (old)
    body.appendChild(
      h(`<div class="old-tip">${ic('refresh')}<div><b>老番模式</b>：這部播出超過一年，很多單集種子已經沒人做了。${useNyaa ? '已經同時搜尋 nyaa.si 和日文 / 英文名稱，' : '已經加搜日文名稱，'}做種數是向公開 tracker 查到的<b>實際人數</b>。<b>建議下載合集</b>，做種的人通常最多。</div></div>`),
    )
  const bar = h('<div class="filters local-filters"></div>')
  body.appendChild(bar)
  const teams = new Map()
  const seen = followKey ? follows().find((f) => f.key === followKey)?.seen || '' : ''
  let newest = ''
  let f = null
  const redraw = () => (drawBar(), f.refilter())
  const drawBar = () => {
    bar.replaceChildren()
    if (all.some((it) => it.source === 'nyaa')) {
      const n = all.filter((it) => it.source === 'nyaa').length
      bar.appendChild(chips('來源', [['', '全部'], ['dmhy', `動漫花園 (${all.length - n})`], ['nyaa', `nyaa.si (${n})`]], state.src, (v) => ((state.src = v), redraw())))
    }
    const teamOpts = [['', '全部'], ...[...teams.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 18).map(([k, v]) => [k, `${v.name} (${v.n})`])]
    if (teams.size > 1) bar.appendChild(chips('字幕組', teamOpts, state.team, (v) => ((state.team = v), redraw())))
    bar.appendChild(chips('畫質', [['', '全部'], ['4K', '4K'], ['1080P', '1080P'], ['720P', '720P']], state.res, (v) => ((state.res = v), redraw())))
    bar.appendChild(chips('字幕', [['', '全部'], ['繁中', '繁中'], ['簡中', '簡中'], ['簡繁', '簡繁']], state.lang, (v) => ((state.lang = v), redraw())))
    bar.appendChild(chips('類型', [['', '全部'], ['single', '單集'], ['合集', '合集']], state.pack, (v) => ((state.pack = v), redraw())))
  }
  const filter = (it) => {
    const tags = Object.fromEntries(titleTags(it.title).map(([k, v]) => [k, v]))
    if (state.src === 'nyaa' && it.source !== 'nyaa') return false
    if (state.src === 'dmhy' && it.source === 'nyaa') return false
    if (state.team && teamKey(it) !== state.team) return false
    if (state.res && tags.res !== state.res) return false
    if (state.lang && tags.lang !== state.lang) return false
    const isPack = it.epKey === 'batch' || !!tags.pack
    if (state.pack === '合集' && !isPack) return false
    if (state.pack === 'single' && isPack) return false
    return true
  }
  // 顯示方式：依集數分組（預設）、依時間、做種多的在前；集數排序新→舊或舊→新（記住上次的選擇）
  const viewOpt = window.store.get('animeView', { mode: 'group', order: 'desc' })
  const drawViewBar = () => {
    viewBar.replaceChildren(
      chips('顯示', [['group', '依集數分組'], ['time', '依時間'], ['seeds', '做種多的在前']], viewOpt.mode, (v) => setView({ mode: v })),
    )
    if (viewOpt.mode === 'group') viewBar.firstElementChild.append(...chips('', [['desc', '最新集在前'], ['asc', '第 1 集在前']], viewOpt.order, (v) => setView({ order: v })).querySelectorAll('button'))
  }
  const setView = (patch) => {
    Object.assign(viewOpt, patch)
    window.store.set('animeView', viewOpt)
    drawViewBar()
    draw()
  }
  const viewBar = h('<div class="filters view-bar"></div>')
  body.appendChild(viewBar)
  const jump = h('<div class="ep-jump"></div>')
  const listBox = h('<div class="ep-groups"></div>')
  const foot = h('<div class="feed-foot"></div>')
  body.append(jump, listBox, foot)

  // 動漫花園一次讀 3 頁（240 筆，通常涵蓋一整季）+ nyaa 做種多的前 75 筆，不夠再按「載入更多」
  let all = []
  let page = 0
  let hasNext = true
  let nyaaPage = 0
  let nyaaNext = useNyaa
  let nyaaTerms = null
  let jpDone = !old || !extra.jp
  let loading_ = false
  const isNew = followKey && seen ? (it) => it.source !== 'nyaa' && it.date > seen : () => false
  const onTeam = (it) => {
    state.team = teamKey(it)
    redraw()
  }
  f = { refilter: () => draw() }
  const row = (it) => resRow(it, { onTeam, isNew: isNew(it) })

  async function loadMore(pages = 3) {
    if (loading_ || !(hasNext || nyaaNext)) return
    loading_ = true
    foot.replaceChildren(loading(all.length ? '載入更舊的資源…' : '找資源中…'))
    try {
      const got = []
      for (let i = 0; i < pages && hasNext; i++) {
        const r = await window.site.fetchList({ keyword, page: page + 1 })
        if (!body.isConnected) return
        page++
        hasNext = r.hasNext && r.items.length > 0
        got.push(...r.items)
      }
      // 老番：標題常常只有日文名，再用日文名搜一次
      if (!jpDone) {
        jpDone = true
        const jp = cleanName(extra.jp)
        if (jp && jp !== keyword) got.push(...(await window.site.fetchList({ keyword: jp }).catch(() => ({ items: [] }))).items)
      }
      if (nyaaNext) {
        if (!nyaaTerms) {
          const terms = keyword.split('|')
          if (extra.jp) terms.push(cleanName(extra.jp))
          // 英文 / 羅馬拼音名稱：bangumi 的別名 + 動漫花園標題裡常見的
          const latin = [...(extra.aliases || []).filter((a) => /^[A-Za-z0-9 :;'!?.,&×\-]{6,}$/.test(a)), ...latinNames([...all, ...got])]
          terms.push(...latin.slice(0, old ? 3 : 1))
          nyaaTerms = [...new Set(terms.map((t) => t.trim()).filter(Boolean))].slice(0, 5)
        }
        foot.replaceChildren(loading('搜尋 nyaa.si…'))
        try {
          const r = await window.site.fetchNyaa({ keyword: window.site.nyaaQuery(nyaaTerms), page: nyaaPage + 1 })
          nyaaPage++
          nyaaNext = r.hasNext && r.items.length > 0
          got.push(...r.items)
        } catch (e) {
          // nyaa 連不上（被擋 / 維護）不影響動漫花園的結果
          console.warn('[nyaa]', e)
          nyaaNext = false
        }
        if (!body.isConnected) return
      }
      for (const it of got) {
        it.epKey = episodeKey(it.title)
        if (it.source !== 'nyaa' && it.date > newest) newest = it.date
      }
      all = mergeByHash([...all, ...got])
      teams.clear()
      for (const it of all) {
        const k = teamKey(it)
        const e = teams.get(k) || { name: it.team?.name || it.user?.name || '未知', n: 0 }
        e.n++
        teams.set(k, e)
      }
      if (followKey && newest) markSeen(followKey, newest)
      foot.replaceChildren(loading('查詢實際做種人數…'))
      await liveStats(all)
      if (!body.isConnected) return
      drawBar()
      draw()
      if (ctx) {
        ctx.items = all
        epBox.update()
        // 從播放頁的「下一集」回來：自動播那一集
        if (autoPlay != null) {
          const ep = autoPlay
          autoPlay = null
          epBox.play(ep)
        }
      }
    } catch (e) {
      foot.replaceChildren(errorBox(errMsg(e), () => loadMore(pages)))
      loading_ = false
      return
    }
    loading_ = false
    drawFoot()
  }

  function drawFoot() {
    foot.replaceChildren()
    if (!all.length) return foot.appendChild(h('<div class="center muted">找不到資源，試試改短一點的關鍵字</div>'))
    if (hasNext || nyaaNext) {
      const b = h(`<button class="more-btn">載入更多（更舊的資源）</button>`)
      b.onclick = () => loadMore(3)
      foot.appendChild(b)
    } else foot.appendChild(h(`<div class="end muted">共 ${all.length} 筆資源，已經全部載入</div>`))
  }

  const bySeeds = (a, b) => seedsOf(b) - seedsOf(a) || doneOf(b) - doneOf(a) || b.date.localeCompare(a.date)

  function draw() {
    const items = all.filter(filter)
    listBox.replaceChildren()
    jump.replaceChildren()
    if (!items.length) {
      if (all.length) listBox.appendChild(h('<div class="center muted">沒有符合篩選條件的資源</div>'))
      return
    }
    // 依時間 / 做種數；或者整個作品都看不出集數（劇場版之類），分組沒意義，直接列出來
    if (viewOpt.mode !== 'group' || !items.some((it) => typeof it.epKey === 'number')) {
      const sorted = viewOpt.mode === 'seeds' || (viewOpt.mode === 'group' && old) ? items.sort(bySeeds) : items.sort((a, b) => b.date.localeCompare(a.date))
      listBox.appendChild(h('<div class="res-list"></div>'))
      listBox.firstChild.append(...sorted.map(row))
      return
    }
    // 依集數分組：合集一組、每一集一組、抓不到集數的「其他」
    const groups = new Map()
    for (const it of items) {
      const k = it.epKey ?? 'other'
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(it)
    }
    const eps = [...groups.keys()].filter((k) => typeof k === 'number').sort((a, b) => (viewOpt.order === 'asc' ? a - b : b - a))
    const keys = [...(groups.has('batch') ? ['batch'] : []), ...eps, ...(groups.has('other') ? ['other'] : [])]
    // 跳到第幾集
    if (eps.length > 1) {
      jump.appendChild(h('<span class="label">跳到</span>'))
      for (const k of [...eps].sort((a, b) => a - b)) {
        const hasNew = groups.get(k).some(isNew)
        const b = h(`<button class="${hasNew ? 'has-new' : ''}">${k}</button>`)
        b.onclick = () => openGroup(k, true)
        jump.appendChild(b)
      }
      if (groups.has('batch')) {
        const b = h('<button>合集</button>')
        b.onclick = () => openGroup('batch', true)
        jump.appendChild(b)
      }
    }
    const els = new Map()
    keys.forEach((k, i) => {
      const list = groups.get(k).sort(bySeeds)
      const best = list[0]
      const latest = list.reduce((m, it) => (it.date > m ? it.date : m), '')
      const title = k === 'batch' ? '合集 / 全集' : k === 'other' ? '其他（看不出集數）' : `第 ${String(k).padStart(2, '0')} 集`
      const fresh = list.some(isNew)
      const top = seedsOf(best)
      const sec = h(`<section class="ep-group ${k === 'batch' && old ? 'recommend' : ''}">
        <button class="ep-head">${ic('down', 'chev')}<b>${title}</b>${fresh ? '<b class="new-dot">新</b>' : ''}${k === 'batch' && old ? '<span class="rec-badge">老番推薦</span>' : ''}
          <span class="muted">${list.length} 個版本 · 最多 <span class="${best.live ? 'live-n' : ''}">${top}</span> 人做種 · ${esc(latest.slice(0, 10))}</span>${best.live && top === 0 ? '<span class="seed-hint none">都沒人做種</span>' : ''}</button>
        <div class="ep-body"></div>
      </section>`)
      const bodyEl = sec.querySelector('.ep-body')
      const fill = (all_) => {
        const show = all_ ? list : list.slice(0, 4)
        bodyEl.replaceChildren(h('<div class="res-list"></div>'))
        bodyEl.firstChild.append(...show.map(row))
        if (list.length > show.length) {
          const more = h(`<button class="small ep-more">顯示其他 ${list.length - show.length} 個版本</button>`)
          more.onclick = () => fill(true)
          bodyEl.appendChild(more)
        }
      }
      sec.querySelector('.ep-head').onclick = () => {
        const open = sec.classList.toggle('open')
        if (open && !bodyEl.childElementCount) fill(false)
      }
      // 預設打開最前面的兩組（合集 / 最新的集數）；老番只打開合集
      if ((old && groups.has('batch') ? i < 1 : i < 2) || fresh) {
        sec.classList.add('open')
        fill(false)
      }
      els.set(k, sec)
      listBox.appendChild(sec)
    })
    function openGroupInner(k, scroll) {
      const sec = els.get(k)
      if (!sec) return
      if (!sec.classList.contains('open')) sec.querySelector('.ep-head').click()
      if (scroll) sec.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
    openGroup = openGroupInner
    els_has = (k) => els.has(k)
  }
  let openGroup = () => {}
  let els_has = () => false

  drawBar()
  drawViewBar()
  loadMore(3)
}

// ================= 搜尋 =================
function pageSearch(q) {
  view.appendChild(h('<h1>搜尋</h1>'))
  const box = h(`<form class="search-box">
    <input placeholder="作品名稱、字幕組、集數…（空白 = 而且，| = 或）" value="${esc(q.k || '')}" spellcheck="false" autocomplete="off">
    <button class="primary" type="submit">${ic('search')}搜尋</button>
  </form>`)
  const input = box.querySelector('input')
  const sugg = h('<div class="suggest"></div>')
  view.append(box, sugg)
  const sort = Number(q.sort) || 0
  const src = q.src === 'nyaa' ? 'nyaa' : 'dmhy'
  const order = q.order || 'date-desc'
  const submit = (patch = {}) => {
    const n = { k: input.value.trim(), sort, order, src, ...patch }
    if (!n.k) return input.focus()
    const p = new URLSearchParams({ k: n.k })
    if (n.src === 'nyaa') p.set('src', 'nyaa')
    if (n.sort) p.set('sort', n.sort)
    if (n.order !== 'date-desc') p.set('order', n.order)
    const hist = [n.k, ...window.store.get('searches', []).filter((x) => x !== n.k)].slice(0, 20)
    window.store.set('searches', hist)
    const target = '#/search?' + p
    if (location.hash === target) render()
    else if (q.k) location.replace(target)
    else go(target)
  }
  box.onsubmit = (e) => {
    e.preventDefault()
    submit()
  }

  // 輸入時顯示網站的熱門關鍵字建議
  let suggTimer = null
  input.oninput = () => {
    clearTimeout(suggTimer)
    const v = input.value.trim()
    if (!v) return sugg.replaceChildren()
    suggTimer = setTimeout(async () => {
      try {
        const list = JSON.parse(await window.hana.get(`${window.site.SITE}/topics/search-suggest/?q=${encodeURIComponent(v)}`))
        if (input.value.trim() !== v) return
        sugg.replaceChildren(
          ...list.slice(0, 8).map((x) => {
            const b = h(`<button class="sugg">${esc(x.search_keyword)}<i>${esc(x.search_count)}</i></button>`)
            b.onclick = () => {
              input.value = x.search_keyword
              submit()
            }
            return b
          }),
        )
      } catch {}
    }, 250)
  }

  if (!q.k) {
    const hist = window.store.get('searches', [])
    if (hist.length) {
      const sec = h('<section><h2>搜尋紀錄<span class="more">清除</span></h2><div class="tags hist"></div></section>')
      sec.querySelector('.more').onclick = () => {
        window.store.set('searches', [])
        sec.remove()
      }
      for (const k of hist) {
        const t = h(`<span>${esc(k)}</span>`)
        t.onclick = () => {
          input.value = k
          submit()
        }
        sec.querySelector('.hist').appendChild(t)
      }
      view.appendChild(sec)
    }
    input.focus()
    return
  }
  const filters = h('<div class="filters"></div>')
  filters.appendChild(chips('來源', [['dmhy', '動漫花園'], ['nyaa', 'nyaa.si（老番多）']], src, (v) => submit({ src: v, order: 'date-desc' })))
  filters.appendChild(chips('類別', SORTS.map((s) => [s.id, s.name]), sort, (v) => submit({ sort: v })))
  const orders = src === 'nyaa' ? [['date-desc', '最新'], ['date-asc', '最舊'], ['seeders', '做種多']] : [['date-desc', '最新'], ['date-asc', '最舊'], ['rel', '相關度']]
  filters.appendChild(chips('排序', orders, order, (v) => submit({ order: v })))
  if (src === 'nyaa') filters.appendChild(h('<div class="muted src-tip">nyaa.si 搜尋不會自動對應簡繁，中文名找不到時試試日文或英文名稱</div>'))
  view.appendChild(filters)
  const followKey = 'kw:' + q.k
  const fb = h(`<div class="search-actions"><button class="follow-btn ${isFollowed(followKey) ? 'is-on' : ''}">${ic('heart')}<span>${isFollowed(followKey) ? '已追蹤這個關鍵字' : '追蹤這個關鍵字'}</span></button></div>`)
  fb.firstElementChild.onclick = () => {
    const on = toggleFollow({ key: followKey, name: q.k, keyword: q.k })
    fb.firstElementChild.classList.toggle('is-on', on)
    fb.querySelector('span').textContent = on ? '已追蹤這個關鍵字' : '追蹤這個關鍵字'
  }
  if (src !== 'nyaa') view.appendChild(fb) // 追蹤只看動漫花園的新資源
  // 名稱對得上的作品（bangumi）：點進去就能選集播放
  if (!sort || sort === 2) {
    const works = h('<section class="works-hit" style="display:none"><h2>作品<span class="muted wh-note">點進去可以直接選集播放</span></h2><div class="works-row"></div></section>')
    view.appendChild(works)
    window.site
      .searchWorks(q.k)
      .then((list) => {
        if (!works.isConnected || !list.length) return
        works.querySelector('.works-row').append(...list.slice(0, 12).map((a) => animeCard(a, 'search')))
        works.style.display = ''
      })
      .catch(() => {})
  }
  feed(view, { keyword: q.k, sort, order }, { empty: '找不到符合的資源', fetch: src === 'nyaa' ? window.site.fetchNyaa : null })
}

// ================= 追番 =================
function followStrip(container, list) {
  for (const f of list) {
    const el = h(`<div class="follow-card">
      ${f.cover ? `<img referrerpolicy="no-referrer" src="${esc(f.cover)}" alt="">` : `<div class="kw-icon">${ic('search')}</div>`}
      <div class="fc-main"><b>${esc(f.name)}</b><span class="muted fc-sub">檢查中…</span></div>
    </div>`)
    el.onclick = () => openFollow(f)
    container.appendChild(el)
    window.site
      .fetchList({ keyword: f.keyword })
      .then((r) => {
        const fresh = r.items.filter((it) => !f.seen || it.date > f.seen)
        const latest = r.items[0]
        el.querySelector('.fc-sub').textContent = latest ? `最新：${latest.when}` : '還沒有資源'
        if (f.seen && fresh.length) el.appendChild(h(`<span class="fc-new">${fresh.length >= r.items.length ? fresh.length + '+' : fresh.length} 新</span>`))
      })
      .catch(() => (el.querySelector('.fc-sub').textContent = '讀取失敗'))
  }
}
function openFollow(f) {
  if (f.bgm) go(`#/anime?${new URLSearchParams({ id: f.bgm, name: f.name, jp: f.jp || '', cover: f.cover || '', from: 'follow' })}`)
  else go(`#/search?k=${encodeURIComponent(f.keyword)}`)
}

function pageFollow() {
  const list = follows()
  view.appendChild(h('<h1>追番</h1>'))
  if (!list.length) {
    view.appendChild(h(`<div class="center muted"><span>還沒有追番</span><span>在「新番時間表」點作品後按「追番」，或在搜尋結果按「追蹤這個關鍵字」。</span></div>`))
    const b = h('<button class="primary">去看新番時間表</button>')
    b.onclick = () => go('#/week')
    view.lastChild.appendChild(b)
    return
  }
  view.appendChild(h('<p class="muted hint-line">有新資源時會標「新」，點進去看過就會清掉。</p>'))
  const grid = h('<div class="follow-grid"></div>')
  view.appendChild(grid)
  followStrip(grid, list)
  grid.querySelectorAll('.follow-card').forEach((el, i) => {
    const rm = h(`<button class="icon-btn fc-remove" title="取消追番">${ic('x')}</button>`)
    rm.onclick = (e) => {
      e.stopPropagation()
      window.store.set('follows', follows().filter((x) => x.key !== list[i].key))
      el.remove()
      toast('已取消追番')
    }
    el.appendChild(rm)
  })
}

// ================= 資源詳情 =================
async function pageTopic(q) {
  const path = q.p
  view.appendChild(loading())
  const id = renderId
  let d
  try {
    d = await window.site.fetchDetail(path)
  } catch (e) {
    if (id !== renderId) return
    view.replaceChildren(errorBox(errMsg(e), render))
    return
  }
  if (id !== renderId) return
  view.replaceChildren()
  const tags = titleTags(d.title)
  const item = { title: d.title, magnet: d.magnet, torrentUrl: d.torrentUrl, path }
  const head = h(`<div class="topic-head">
    <div class="topic-badges">${sortBadge(d.sort)}${tags.map(([k, v]) => `<span class="tt tt-${k}">${v}</span>`).join('')}</div>
    <h1 class="topic-title">${esc(d.title)}</h1>
    <div class="topic-meta">
      ${d.team ? `<span class="team-link">${ic('users')}${esc(d.team.name)}</span>` : ''}
      ${d.user ? `<span class="muted">發佈人 ${esc(d.user.name)}</span>` : ''}
      <span class="muted">${esc(d.date)}</span>
      <span class="muted">${esc(d.size)}</span>
      <span class="muted">${d.files.length} 個檔案</span>
    </div>
    <div class="actions">
      <button class="primary watch">${ic('play')}線上看</button>
      <button class="dl">${ic('download')}下載</button>
      <button class="copy-mg">${ic('magnet')}複製磁力連結</button>
      <button class="ext">${ic('open')}用外部 BT 程式</button>
      ${d.torrentUrl ? `<button class="tor">${ic('file')}下載 .torrent</button>` : ''}
      <button class="web">${ic('link')}在網頁開啟</button>
    </div>
  </div>`)
  head.querySelector('.dl').onclick = () => openDownload(item)
  head.querySelector('.watch').onclick = () => openStream(item)
  if (d.files.length && !d.files.some((f) => isVideo(f.name))) head.querySelector('.watch').remove()
  head.querySelector('.copy-mg').onclick = () => copy(d.magnet, '已複製磁力連結')
  head.querySelector('.ext').onclick = () => window.hana.external(d.magnet)
  head.querySelector('.tor')?.addEventListener('click', () => window.hana.external(d.torrentUrl))
  head.querySelector('.web').onclick = () => window.hana.external(window.site.SITE + path)
  const team = head.querySelector('.team-link')
  if (team) team.onclick = () => go(`#/browse?team=${d.team.id}`)
  view.appendChild(head)

  if (d.files.length) {
    const sec = h(`<section><h2>檔案（${d.files.length}）</h2><div class="file-list"></div></section>`)
    const box = sec.querySelector('.file-list')
    const show = (n) => {
      box.replaceChildren(...d.files.slice(0, n).map((f) => h(`<div class="file-item ${isDangerousName(f.name) ? 'danger' : ''}"><span class="ext">${esc(f.ext || '')}</span><span class="fname">${esc(f.name)}</span><span class="fsize">${esc(f.size)}</span></div>`)))
      if (d.files.length > n) {
        const more = h(`<button class="more-btn">顯示全部 ${d.files.length} 個檔案</button>`)
        more.onclick = () => show(d.files.length)
        box.appendChild(more)
      }
    }
    show(30)
    const safe = safetyReport(d.files.map((f) => f.name), d.sort)
    if (safe.level !== 'ok') sec.insertBefore(h(`<div class="safety ${safe.level}">${safe.html}</div>`), box)
    view.appendChild(sec)
  }
  if (d.description) {
    const sec = h('<section><h2>介紹</h2><div class="nfo"></div></section>')
    sec.querySelector('.nfo').innerHTML = d.description
    view.appendChild(sec)
  }
}

// ================= 下載管理 =================
let dlList = []
let dlListeners = new Set()
window.hana.dl.onUpdate((list) => {
  dlList = list
  updateSidebar()
  dlListeners.forEach((fn) => fn(list))
})
window.hana.dl.list().then((list) => {
  dlList = list
  updateSidebar()
})

function updateSidebar() {
  const active = dlList.filter((j) => j.state === 'downloading' || j.state === 'meta')
  const badge = document.getElementById('dl-badge')
  badge.textContent = active.length || ''
  const down = dlList.reduce((s, j) => s + j.speed, 0)
  const up = dlList.reduce((s, j) => s + j.upSpeed, 0)
  const mini = document.getElementById('speed-mini')
  mini.innerHTML = active.length || up ? `<span>${ic('down')}${fmtSpeed(down)}</span><span>${ic('up')}${fmtSpeed(up)}</span>` : ''
}

const STATE_LABEL = { meta: '取得種子資訊', downloading: '下載中', paused: '已暫停', done: '已完成', seeding: '做種中', error: '錯誤' }

function pageDownloads(q) {
  const filter = q.f || 'all'
  const settings = window.store.settings()
  const head = h(`<div class="page-head"><h1>下載</h1><div class="head-tools">
    <button class="small open-dir">${ic('folder')}開啟下載資料夾</button>
    <button class="small pause-all">${ic('pause')}全部暫停</button>
    <button class="small resume-all">${ic('play')}全部繼續</button>
  </div></div>`)
  head.querySelector('.open-dir').onclick = () => window.hana.openDir(settings.downloadDir)
  head.querySelector('.pause-all').onclick = () => dlList.filter((j) => ['downloading', 'meta', 'seeding'].includes(j.state)).forEach((j) => window.hana.dl.pause(j.id))
  head.querySelector('.resume-all').onclick = () => dlList.filter((j) => ['paused', 'error'].includes(j.state)).forEach((j) => window.hana.dl.resume(j.id))
  view.appendChild(head)
  const tabs = chips('', [['all', '全部'], ['active', '進行中'], ['done', '已完成']], filter, (v) => location.replace('#/downloads' + (v === 'all' ? '' : '?f=' + v)))
  tabs.querySelector('.label').remove()
  view.appendChild(tabs)
  const box = h('<div class="task-list"></div>')
  view.appendChild(box)
  const rows = new Map()
  const match = (j) => filter === 'all' || (filter === 'done' ? j.state === 'done' || j.state === 'seeding' : !(j.state === 'done' || j.state === 'seeding'))

  function makeRow(j) {
    const el = h(`<div class="task">
      <div class="task-top"><span class="task-name"></span><span class="task-state"></span></div>
      <div class="bar"><i></i></div>
      <div class="task-bottom"><span class="task-info muted"></span><span class="grow"></span>
        <button class="icon-btn t-toggle"></button>
        <button class="icon-btn t-play" title="在程式裡播放（沒下載完也可以）">${ic('tv')}</button>
        <button class="icon-btn t-open" title="用預設程式開啟檔案">${ic('open')}</button>
        <button class="icon-btn t-folder" title="開啟資料夾">${ic('folder')}</button>
        <button class="icon-btn t-topic" title="資源頁面">${ic('link')}</button>
        <button class="icon-btn t-alt" title="找同一集的其他版本（做種多的比較快）">${ic('refresh')}</button>
        <button class="icon-btn t-remove" title="刪除任務">${ic('trash')}</button>
      </div>
    </div>`)
    el.querySelector('.t-play').onclick = () => playTask(j.id)
    el.querySelector('.t-alt').onclick = () => findAlternatives(j.title || j.name, j.topic)
    el.querySelector('.t-open').onclick = async () => {
      const r = await window.hana.dl.open(j.id)
      if (r === 'not-found') toast('檔案還沒下載下來')
      else if (r === 'blocked') toast('這是執行檔／腳本，為了安全不直接開啟，已打開所在資料夾')
      else if (r) toast('開不了：' + r)
    }
    el.querySelector('.t-folder').onclick = () => window.hana.dl.folder(j.id)
    el.querySelector('.t-topic').onclick = () => {
    j.topic && go(`#/topic?p=${encodeURIComponent(j.topic)}`)
  }
    el.querySelector('.t-remove').onclick = async () => {
      const r = await confirmBox('刪除下載任務', esc(j.name || j.title), '刪除', { danger: true, check: '一併刪除已下載的檔案' })
      if (r) window.hana.dl.remove(j.id, r.extra)
    }
    return el
  }
  function update(el, j) {
    el.querySelector('.task-name').textContent = j.name || j.title
    el.querySelector('.task-name').title = j.title || j.name
    const st = el.querySelector('.task-state')
    st.textContent = (STATE_LABEL[j.state] || j.state) + (j.stream ? '・邊下邊播' : '')
    st.className = 'task-state st-' + j.state
    el.className = 'task s-' + j.state
    const pct = j.total ? Math.min(100, (j.done / j.total) * 100) : 0
    el.querySelector('.bar i').style.width = pct.toFixed(1) + '%'
    const parts = []
    if (j.total) parts.push(`${fmtBytes(j.done)} / ${fmtBytes(j.total)}（${pct.toFixed(1)}%）`)
    if (j.fileCount > 1) parts.push(`${j.files}/${j.fileCount} 個檔案`)
    if (j.state === 'downloading') {
      parts.push(`↓ ${fmtSpeed(j.speed)}`, `↑ ${fmtSpeed(j.upSpeed)}`, `${j.peers} 個節點`)
      const eta = j.speed ? fmtEta((j.total - j.done) / j.speed) : ''
      if (eta) parts.push('剩 ' + eta)
    } else if (j.state === 'seeding') parts.push(`↑ ${fmtSpeed(j.upSpeed)}`, `已上傳 ${fmtBytes(j.uploaded)}`, `${j.peers} 個節點`)
    else if (j.state === 'meta') parts.push(`${j.peers} 個節點`)
    else if (j.state === 'error') parts.push(j.error)
    else if (j.state === 'done' && j.finished) parts.push('完成於 ' + new Date(j.finished).toLocaleString())
    if (j.scan?.state === 'scanning') parts.push('防毒掃描中…')
    else if (j.scan?.state === 'clean') parts.push('✓ 防毒掃描：安全')
    else if (j.scan?.state === 'skipped') parts.push('防毒掃描略過')
    el.querySelector('.task-info').textContent = parts.join(' · ')
    // 下載很慢：建議換版本；防毒發現威脅：紅色警告
    let warn = el.querySelector('.task-warn')
    const threat = j.scan?.state === 'threat'
    const msg = threat
      ? `<b>⚠ Windows Defender 發現威脅</b>，已交給 Defender 處理（隔離或刪除）。不要開啟這個任務的檔案。${j.scan.detail ? '<br><small>' + esc(j.scan.detail) + '</small>' : ''}`
      : j.slow
        ? '下載很慢（最近 30 秒平均不到 100 KB/s），做種的人可能很少。<button class="small alt-now">找同一集的其他版本</button>'
        : ''
    if (msg && !warn) {
      warn = h('<div class="task-warn"></div>')
      el.appendChild(warn)
    }
    if (warn) {
      if (!msg) warn.remove()
      else if (warn.dataset.msg !== msg) {
        warn.dataset.msg = msg
        warn.className = 'task-warn ' + (threat ? 'threat' : 'slow')
        warn.innerHTML = msg
        warn.querySelector('.alt-now')?.addEventListener('click', () => findAlternatives(j.title || j.name, j.topic))
      }
    }
    const tg = el.querySelector('.t-toggle')
    const running = ['downloading', 'meta', 'seeding'].includes(j.state)
    tg.innerHTML = running ? ic('pause') : ic('play')
    tg.title = running ? (j.state === 'seeding' ? '停止做種' : '暫停') : j.state === 'done' ? '做種' : '繼續'
    tg.onclick = () => (running ? window.hana.dl.pause(j.id) : window.hana.dl.resume(j.id))
    el.querySelector('.t-topic').style.display = j.topic ? '' : 'none'
  }
  function draw(list) {
    if (!box.isConnected) return dlListeners.delete(draw)
    const shown = list.filter(match)
    const ids = new Set(shown.map((j) => j.id))
    for (const [id, el] of rows) if (!ids.has(id)) (el.remove(), rows.delete(id))
    shown.forEach((j, i) => {
      let el = rows.get(j.id)
      if (!el) {
        el = makeRow(j)
        rows.set(j.id, el)
      }
      if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null)
      update(el, j)
    })
    const empty = box.querySelector('.center')
    if (!shown.length && !empty) box.appendChild(h(`<div class="center muted">${filter === 'done' ? '還沒有完成的下載' : '沒有下載任務，在資源上按「下載」就會出現在這裡'}</div>`))
    else if (shown.length && empty) empty.remove()
  }
  dlListeners.add(draw)
  draw(dlList)
}

// ================= 設定 =================
function pageSettings() {
  const s = window.store.settings()
  view.appendChild(h('<h1>設定</h1>'))
  const card = h(`<div class="settings">
    <div class="set-row"><div><b>下載資料夾</b><div class="muted set-dir"></div></div><div class="set-ctl"><button class="small pick">${ic('folder')}變更</button><button class="small open">開啟</button></div></div>
    <label class="set-row"><div><b>下載完繼續做種</b><div class="muted">讓其他人也能從你這裡下載（會持續上傳）</div></div><input type="checkbox" class="toggle seed"></label>
    <div class="set-row"><div><b>下載速度上限</b><div class="muted">KB/s，0 = 不限制</div></div><input type="number" min="0" step="100" class="num down"></div>
    <div class="set-row"><div><b>上傳速度上限</b><div class="muted">KB/s，0 = 不限制</div></div><input type="number" min="0" step="50" class="num up"></div>
    <label class="set-row"><div><b>下載完成通知</b><div class="muted">右下角跳出系統通知</div></div><input type="checkbox" class="toggle notify"></label>
  </div>`)
  const dirEl = card.querySelector('.set-dir')
  dirEl.textContent = s.downloadDir
  card.querySelector('.pick').onclick = async () => {
    const d = await window.hana.pickDir(window.store.settings().downloadDir)
    if (d) {
      await window.store.setSettings({ downloadDir: d })
      dirEl.textContent = d
      toast('已變更下載資料夾（之後新增的任務才會存到這裡）')
    }
  }
  card.querySelector('.open').onclick = () => window.hana.openDir(window.store.settings().downloadDir)
  const seed = card.querySelector('.seed')
  seed.checked = !!s.seed
  seed.onchange = () => window.store.setSettings({ seed: seed.checked })
  const notify = card.querySelector('.notify')
  notify.checked = s.notify !== false
  notify.onchange = () => window.store.setSettings({ notify: notify.checked })
  for (const [cls, key] of [['down', 'downLimit'], ['up', 'upLimit']]) {
    const inp = card.querySelector('.' + cls)
    inp.value = s[key] || 0
    inp.onchange = () => window.store.setSettings({ [key]: Math.max(0, Number(inp.value) || 0) })
  }
  view.appendChild(card)

  // 連線（下載速度）與安全
  const nets = h(`<section><h2>連線與安全</h2><div class="settings">
    <div class="set-row"><div><b>BT 連線埠</b><div class="muted net-port">讀取中…</div></div><input type="number" min="1024" max="65000" class="num port-in"><button class="small port-apply">重新啟動套用</button></div>
    <div class="set-row"><div><b>公開 tracker 清單</b><div class="muted trk-info">讀取中…</div></div><div class="set-ctl"><button class="small trk-refresh">${ic('refresh')}立即更新</button></div></div>
    <label class="set-row"><div><b>查詢實際做種人數</b><div class="muted">網站的做種數只算它自己的 tracker，常常是 0。開啟後向公開 tracker 查現在實際有幾個人（綠色數字），挑做種多的版本下載比較快</div></div><input type="checkbox" class="toggle live-tg"></label>
    <label class="set-row"><div><b>作品頁同時搜尋 nyaa.si</b><div class="muted">國際最大的動畫 BT 站，老番、BD 合集比動漫花園多很多；同一個種子不管從哪個網站拿，連到的都是同一群人</div></div><input type="checkbox" class="toggle nyaa-tg"></label>
    <label class="set-row"><div><b>下載完成後用 Windows Defender 掃描</b><div class="muted">發現病毒時 Defender 會自動隔離，並在下載清單顯示紅色警告</div></div><input type="checkbox" class="toggle scan-tg"></label>
    <div class="set-row"><div><b>關於安全</b><div class="muted">選檔時執行檔（.exe、.scr、.bat…）預設不勾選並標紅色；「開啟檔案」不會直接執行程式。BT 下載時，同一個種子裡的人看得到你的 IP。</div></div></div>
  </div></section>`)
  const portIn = nets.querySelector('.port-in')
  portIn.value = s.port || ''
  const showNet = async () => {
    const n = await window.hana.net.info()
    nets.querySelector('.net-port').textContent = n.port
      ? `目前使用 ${n.port}${n.fallback ? `（設定的 ${n.configured} 被佔用，暫時改用隨機的）` : ''}。固定的連線埠讓路由器自動開埠，別人比較容易連到你`
      : `設定為 ${n.configured || '隨機'}（開始下載時才會開始監聽）`
    nets.querySelector('.trk-info').textContent = `${n.trackers.count} 個，${n.trackers.updated ? '更新於 ' + new Date(n.trackers.updated).toLocaleString() : '還沒從網路更新（先用內建的）'}；每天自動更新，讓下載找到更多人`
  }
  showNet()
  nets.querySelector('.port-apply').onclick = async () => {
    const v = Math.round(Number(portIn.value))
    if (!(v >= 1024 && v <= 65000)) return toast('連線埠要在 1024～65000 之間')
    await window.store.setSettings({ port: v })
    if (await confirmBox('重新啟動', '連線埠要重新啟動程式才會生效，進行中的下載重新開啟後會自動繼續。', '重新啟動')) window.hana.relaunch()
  }
  nets.querySelector('.trk-refresh').onclick = async (e) => {
    const b = e.currentTarget
    b.disabled = true
    const n = await window.hana.net.refreshTrackers().catch(() => 0)
    b.disabled = false
    toast(n ? `已更新，共 ${n} 個 tracker` : '更新失敗')
    showNet()
  }
  const scanTg = nets.querySelector('.scan-tg')
  scanTg.checked = s.scan !== false
  scanTg.onchange = () => window.store.setSettings({ scan: scanTg.checked })
  for (const [cls, key] of [['live-tg', 'liveSeeds'], ['nyaa-tg', 'nyaa']]) {
    const tg = nets.querySelector('.' + cls)
    tg.checked = s[key] !== false
    tg.onchange = () => window.store.setSettings({ [key]: tg.checked })
  }
  view.appendChild(nets)

  // 播放
  const pl = h(`<section><h2>線上看</h2><div class="settings">
    <div class="set-row"><div><b>外部播放器</b><div class="muted pl-path"></div></div><div class="set-ctl"><button class="small pl-pick">${ic('folder')}指定</button><button class="small pl-auto">自動</button></div></div>
    <div class="set-row"><div><b>邊下邊播看完的影片</b><div class="muted">離開播放頁時怎麼處理沒有按「保留」的影片</div></div>
      <select class="team-select keep-sel"><option value="ask">每次詢問</option><option value="keep">保留並下載完</option><option value="delete">刪除</option></select></div>
  </div></section>`)
  const plPath = pl.querySelector('.pl-path')
  const showPlayer = async () => {
    const custom = window.store.settings().player
    if (custom) return (plPath.textContent = custom)
    const found = await window.hana.player.detect()
    plPath.textContent = found.length ? `自動：${found[0].name}（${found[0].path}）` : '自動：沒找到 PotPlayer / mpv / VLC / MPC，可以按「指定」選擇播放器'
  }
  showPlayer()
  pl.querySelector('.pl-pick').onclick = async () => {
    const p = await window.hana.player.pick()
    if (p) {
      await window.store.setSettings({ player: p })
      showPlayer()
    }
  }
  pl.querySelector('.pl-auto').onclick = async () => {
    await window.store.setSettings({ player: '' })
    showPlayer()
  }
  const keepSel = pl.querySelector('.keep-sel')
  keepSel.value = s.streamKeep || 'ask'
  keepSel.onchange = () => window.store.setSettings({ streamKeep: keepSel.value })
  view.appendChild(pl)

  // 版本與更新
  const upd = h(`<section><h2>版本與更新</h2><div class="settings">
    <div class="set-row"><div><b>目前版本 <span class="cur-ver"></span></b><div class="muted upd-status">每次開啟程式都會自動檢查新版本</div></div><div class="set-ctl"><button class="small chk">${ic('refresh')}檢查更新</button></div></div>
  </div><h2>更新紀錄</h2><div class="changelog"><div class="muted">讀取中…</div></div></section>`)
  view.appendChild(upd)
  window.hana.update.version().then((v) => (upd.querySelector('.cur-ver').textContent = v.packaged ? 'v' + v.version : `v${v.version}（開發版）`))
  const status = upd.querySelector('.upd-status')
  upd.querySelector('.chk').onclick = async () => {
    status.textContent = '檢查中…'
    try {
      const r = await window.hana.update.check()
      if (r) {
        status.textContent = `有新版本 ${r.version}`
        showUpdateBar(r)
      } else status.textContent = '已經是最新版本'
    } catch (e) {
      status.textContent = '檢查失敗：' + errMsg(e)
    }
  }
  window.hana.update
    .changelog()
    .then((list) => {
      const box = upd.querySelector('.changelog')
      box.replaceChildren()
      if (!list.length) return box.appendChild(h('<div class="muted">還沒有發佈過版本</div>'))
      window.hana.update.version().then((v) => {
        for (const n of list) {
          box.appendChild(h(`<div class="note-card"><div class="note-head"><b>${esc(n.version)}</b>${n.code === v.code ? '<span class="note-current">目前版本</span>' : ''}<span class="muted">${esc(n.date)}</span></div><div class="note-body">${esc(n.notes)}</div></div>`))
        }
      })
    })
    .catch((e) => upd.querySelector('.changelog').replaceChildren(h(`<div class="muted">讀不到更新紀錄：${esc(errMsg(e))}</div>`)))

  view.appendChild(h(`<section><h2>關於</h2><div class="muted about">
    資源來自動漫花園資源網（share.dmhy.org），新番時間表來自 bangumi.tv。<br>
    下載使用內建 BT 引擎，也可以把磁力連結交給 qBittorrent 等外部程式。<br>
    快捷鍵：Ctrl+F 搜尋、Alt+← / Backspace / 滑鼠側鍵 返回、F11 全螢幕。
  </div></section>`))
}

// ================= 程式內更新 =================
let updateBar = null
async function showUpdateBar(r) {
  if (updateBar?.isConnected) return
  const current = await window.hana.update.version()
  const bar = h(`<div class="update-bar">
    <div><b>發現新版本 ${esc(r.version)}</b>（目前 v${esc(current.version)}）<div class="notes"></div><div class="status"></div></div>
    <button class="primary">立即更新</button><button class="skip">略過這個版本</button><button class="later">稍後</button>
  </div>`)
  updateBar = bar
  bar.querySelector('.notes').textContent = r.notes
  const status = bar.querySelector('.status')
  const primary = bar.querySelector('.primary')
  const others = bar.querySelectorAll('.skip, .later')
  const inApp = await window.hana.update.supported().catch(() => false)
  let busy = false
  primary.onclick = async () => {
    // 開發版不能覆蓋自己，改用瀏覽器下載
    if (!inApp) {
      window.hana.external(r.url)
      bar.remove()
      return
    }
    if (busy) return
    const active = dlList.filter((j) => ['downloading', 'meta', 'seeding'].includes(j.state)).length
    if (active && !(await confirmBox('更新程式', `有 ${active} 個下載任務正在進行，更新時會暫時中斷，重新開啟後會自動接著下載。`, '繼續更新'))) return
    busy = true
    primary.textContent = '下載中…'
    others.forEach((b) => (b.disabled = true))
    try {
      await window.hana.update.download(r.url, (p) => {
        status.textContent = p >= 0 ? `下載中 ${p}%` : '下載中…'
        if (p >= 100) status.textContent = '解壓縮中…'
      })
      status.textContent = '下載完成，程式會關閉並自動重新開啟'
      primary.textContent = '安裝中…'
      await window.hana.update.install()
    } catch (err) {
      busy = false
      primary.textContent = '重試'
      others.forEach((b) => (b.disabled = false))
      status.textContent = '更新失敗：' + errMsg(err)
    }
  }
  bar.querySelector('.skip').onclick = () => {
    window.store.set('skippedUpdate', r.code)
    bar.remove()
  }
  bar.querySelector('.later').onclick = () => bar.remove()
  document.body.appendChild(bar)
}

async function autoCheckUpdate() {
  try {
    const r = await window.hana.update.check()
    if (r && window.store.get('skippedUpdate') !== r.code) showUpdateBar(r)
  } catch {}
}

// 更新完第一次開啟：顯示這版改了什麼
async function showWhatsNew() {
  try {
    const v = await window.hana.update.version()
    if (!v.packaged || !v.code) return
    const last = window.store.get('lastVersion', 0)
    window.store.set('lastVersion', v.code)
    if (!last || last >= v.code) return
    const list = await window.hana.update.changelog()
    const notes = list.filter((n) => n.code > last && n.code <= v.code)
    if (!notes.length) return
    const m = modal(`<h3>已更新到 v${esc(v.version)}</h3>${notes.map((n) => `<div class="note-card"><div class="note-head"><b>${esc(n.version)}</b><span class="muted">${esc(n.date)}</span></div><div class="note-body">${esc(n.notes)}</div></div>`).join('')}<div class="modal-actions"><button class="primary ok">好</button></div>`)
    m.box.querySelector('.ok').onclick = m.close
  } catch {}
}

render()
showWhatsNew()
setTimeout(autoCheckUpdate, 4000)
setInterval(autoCheckUpdate, 6 * 3600e3)
