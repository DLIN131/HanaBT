// 讀網站 HTML（主程序代抓），在頁面這邊用 DOMParser 解析
;(() => {
const SITE = 'https://share.dmhy.org'

// 分類：大類 + 子類（跟網站的 sort_id 一樣）
const SORTS = [
  { id: 0, name: '全部' },
  { id: 2, name: '動畫', color: '#ff6b9a', subs: [{ id: 31, name: '季度全集' }] },
  { id: 3, name: '漫畫', color: '#4cd18a', subs: [{ id: 41, name: '港台原版' }, { id: 42, name: '日文原版' }] },
  { id: 4, name: '音樂', color: '#b38cff', subs: [{ id: 43, name: '動漫音樂' }, { id: 44, name: '同人音樂' }, { id: 15, name: '流行音樂' }] },
  { id: 6, name: '日劇', color: '#5aa9ff' },
  { id: 7, name: 'RAW', color: '#ffa94d' },
  { id: 9, name: '遊戲', color: '#3fd0e8', subs: [{ id: 17, name: '電腦遊戲' }, { id: 18, name: '電視遊戲' }, { id: 19, name: '掌機遊戲' }, { id: 20, name: '網絡遊戲' }, { id: 21, name: '遊戲周邊' }] },
  { id: 12, name: '特攝', color: '#d4a373' },
  { id: 1, name: '其他', color: '#a6a6b8' },
]

const SORT_INFO = {}
for (const s of SORTS) {
  SORT_INFO[s.id] = { name: s.name, color: s.color, parent: s.id }
  for (const c of s.subs || []) SORT_INFO[c.id] = { name: c.name, color: s.color, parent: s.id }
}

// 常用字幕組放前面當快速選項（其餘從進階搜尋的清單讀）
const POPULAR_TEAMS = [
  [816, 'ANi'], [657, 'LoliHouse'], [669, '喵萌奶茶屋'], [117, '動漫花園'], [823, '拨雪寻春'], [619, '桜都字幕组'],
  [185, '极影字幕社'], [755, 'GMTeam'], [581, 'VCB-Studio'], [241, '幻樱字幕组'], [303, '动漫国字幕组'], [288, '诸神kamigami字幕组'],
]

const parser = new DOMParser()
const parse = (html) => parser.parseFromString(html, 'text/html')
const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '')
const num = (s) => (/^\d+$/.test(s) ? Number(s) : 0)

/** 列表網址：keyword / sort / team / order / page */
function listUrl(q = {}) {
  const page = Math.max(1, Number(q.page) || 1)
  const p = new URLSearchParams()
  if (q.keyword) p.set('keyword', q.keyword)
  if (q.sort) p.set('sort_id', q.sort)
  if (q.team) p.set('team_id', q.team)
  if (q.keyword && q.order) p.set('order', q.order)
  const base = q.user ? `/topics/list/user_id/${q.user}` : ''
  if (base) return `${SITE}${base}/page/${page}`
  // 只有分類或只有字幕組時用網站的短網址（快取比較好）
  if (!q.keyword && !(q.sort && q.team)) {
    if (q.sort) return `${SITE}/topics/list/sort_id/${q.sort}/page/${page}`
    if (q.team) return `${SITE}/topics/list/team_id/${q.team}/page/${page}`
    return `${SITE}/topics/list/page/${page}`
  }
  return `${SITE}/topics/list/page/${page}?${p}`
}

function torrentUrlFor(date, hex) {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(date || '')
  if (!m || !/^[0-9a-f]{40}$/i.test(hex || '')) return ''
  return `https://dl.dmhy.org/${m[1]}/${m[2]}/${m[3]}/${hex.toLowerCase()}.torrent`
}

function parseList(html) {
  const doc = parse(html)
  const items = []
  for (const tr of doc.querySelectorAll('#topic_list tbody tr')) {
    const td = tr.children
    if (td.length < 9) continue
    const link = td[2].querySelector('a[href*="/topics/view/"]')
    if (!link) continue
    const href = link.getAttribute('href')
    const sortA = td[1].querySelector('a')
    const teamA = td[2].querySelector('.tag a')
    const userA = td[8].querySelector('a')
    const date = text(td[0].querySelector('span'))
    const hex = (td[3].querySelector('[data-magnet]')?.getAttribute('data-magnet') || '').match(/btih:([0-9a-f]{40})/i)?.[1] || ''
    items.push({
      id: (/\/topics\/view\/(\d+)/.exec(href) || [])[1] || href,
      path: href.replace(/^https?:\/\/[^/]+/, ''),
      title: text(link),
      date,
      when: text(td[0].firstChild) || date,
      sort: Number((/sort_id\/(\d+)/.exec(sortA?.getAttribute('href') || '') || [])[1]) || 0,
      sortName: text(sortA),
      team: teamA ? { id: Number((/team_id\/(\d+)/.exec(teamA.getAttribute('href')) || [])[1]) || 0, name: text(teamA) } : null,
      magnet: td[3].querySelector('a.arrow-magnet')?.getAttribute('href') || '',
      hash: hex,
      torrentUrl: torrentUrlFor(date, hex),
      size: text(td[4]),
      seeds: num(text(td[5])),
      leech: num(text(td[6])),
      complete: num(text(td[7])),
      user: userA ? { id: Number((/user_id\/(\d+)/.exec(userA.getAttribute('href')) || [])[1]) || 0, name: text(userA) } : null,
    })
  }
  const hasNext = [...doc.querySelectorAll('.nav_title a')].some((a) => text(a) === '下一頁')
  return { items, hasNext }
}

// 介紹內容是網站的 HTML：只留安全的標籤和屬性
const ALLOWED_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SPAN', 'DIV', 'IMG', 'A', 'UL', 'OL', 'LI', 'TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'BLOCKQUOTE', 'PRE', 'CODE', 'FONT', 'CENTER', 'DETAILS', 'SUMMARY', 'SUP', 'SUB', 'SMALL', 'BIG', 'DL', 'DT', 'DD'])
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'LINK', 'META', 'NOSCRIPT', 'SVG', 'VIDEO', 'AUDIO'])

function sanitize(node) {
  for (const el of [...node.children]) {
    if (DROP_TAGS.has(el.tagName)) {
      el.remove()
      continue
    }
    sanitize(el)
    if (!ALLOWED_TAGS.has(el.tagName)) {
      el.replaceWith(...el.childNodes)
      continue
    }
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase()
      const keep = (el.tagName === 'A' && n === 'href') || (el.tagName === 'IMG' && (n === 'src' || n === 'alt')) || (el.tagName === 'FONT' && n === 'color') || n === 'open' || n === 'colspan' || n === 'rowspan'
      if (!keep) el.removeAttribute(a.name)
    }
    if (el.tagName === 'A') {
      let href = el.getAttribute('href') || ''
      if (href.startsWith('//')) href = 'https:' + href
      else if (href.startsWith('/')) href = SITE + href
      if (/^(https?:|magnet:)/i.test(href)) {
        el.setAttribute('href', href)
        el.setAttribute('target', '_blank')
      } else el.removeAttribute('href')
    }
    if (el.tagName === 'IMG') {
      let src = el.getAttribute('src') || ''
      if (src.startsWith('//')) src = 'https:' + src
      else if (src.startsWith('/')) src = SITE + src
      if (/^https?:/i.test(src)) {
        el.setAttribute('src', src)
        el.setAttribute('loading', 'lazy')
        el.setAttribute('referrerpolicy', 'no-referrer')
      } else el.remove()
    }
  }
}

function parseDetail(html) {
  const doc = parse(html)
  const main = doc.querySelector('.topic-main')
  if (!main) throw new Error('讀不到資源內容（可能已被刪除）')
  const info = {}
  for (const li of main.querySelectorAll('.resource-info li')) {
    const t = text(li)
    const m = /^([^:：]+)[:：]\s*(.*)$/.exec(t)
    if (m) info[m[1].trim()] = m[2].trim()
  }
  const sortA = main.querySelector('.resource-info a[href*="sort_id"]')
  let torrentUrl = doc.querySelector('#tabs-1 a[href*="dl.dmhy.org"]')?.getAttribute('href') || ''
  if (torrentUrl.startsWith('//')) torrentUrl = 'https:' + torrentUrl
  const files = [...doc.querySelectorAll('.file_list li')].map((li) => {
    const size = text(li.querySelector('.bt_file_size'))
    const clone = li.cloneNode(true)
    clone.querySelector('.bt_file_size')?.remove()
    const ext = li.querySelector('img')?.getAttribute('alt') || ''
    return { name: text(clone), size, ext }
  })
  const nfo = doc.querySelector('.topic-nfo')
  if (nfo) sanitize(nfo)
  // 發佈人、字幕組
  const userA = doc.querySelector('.user-sidebar a[href*="/topics/list/user_id/"]')
  const teamA = doc.querySelector('.user-sidebar a[href*="/topics/list/team_id/"]')
  return {
    title: text(main.querySelector('h3')),
    sort: Number((/sort_id\/(\d+)/.exec(sortA?.getAttribute('href') || '') || [])[1]) || 0,
    date: info['發佈時間'] || '',
    size: info['文件大小'] || '',
    magnet: doc.querySelector('#a_magnet')?.getAttribute('href') || '',
    torrentUrl,
    files,
    description: nfo ? nfo.innerHTML : '',
    user: userA ? { id: Number((/user_id\/(\d+)/.exec(userA.getAttribute('href')) || [])[1]) || 0, name: text(userA) } : null,
    team: teamA ? { id: Number((/team_id\/(\d+)/.exec(teamA.getAttribute('href')) || [])[1]) || 0, name: text(teamA).replace(/\s*RSS$/i, '') } : null,
  }
}

/** 全部字幕組（網站進階搜尋的下拉選單） */
function parseTeams(html) {
  const doc = parse(html)
  return [...doc.querySelectorAll('#AdvSearchTeam option')]
    .map((o) => [Number(o.value), text(o)])
    .filter(([id]) => id > 0)
}

async function fetchList(q) {
  return parseList(await window.hana.get(listUrl(q)))
}

async function fetchDetail(path) {
  return parseDetail(await window.hana.get(SITE + path))
}

let teamsCache = null
async function fetchTeams() {
  if (teamsCache) return teamsCache
  const saved = window.store.get('teams')
  if (saved && Date.now() - saved.at < 7 * 86400e3 && saved.list.length) {
    teamsCache = saved.list
    return teamsCache
  }
  const list = parseTeams(await window.hana.get(`${SITE}/topics/advanced-search?team_id=0&sort_id=0&orderby=`))
  if (list.length) {
    teamsCache = list
    window.store.set('teams', { at: Date.now(), list })
  }
  return list.length ? list : POPULAR_TEAMS
}

/** 新番時間表：bangumi.tv 的每日放送（網站自己的每週番組停在 2023 年沒更新） */
let calendarCache = null
async function fetchCalendar() {
  if (calendarCache && Date.now() - calendarCache.at < 3600e3) return calendarCache.data
  const data = JSON.parse(await window.hana.get('https://api.bgm.tv/calendar'))
  const days = data.map((d) => ({
    weekday: d.weekday.id, // 1 = 星期一 … 7 = 星期日
    items: d.items
      .filter((x) => x.type === 2)
      .map((x) => ({
        id: x.id,
        name: x.name_cn || x.name,
        jp: x.name,
        cover: (x.images?.large || x.images?.common || '').replace(/^http:/, 'https:'),
        score: x.rating?.score || 0,
        rank: x.rank || 0,
        watchers: x.collection?.doing || 0,
        airDate: x.air_date || '',
      }))
      .sort((a, b) => b.watchers - a.watchers),
  }))
  calendarCache = { at: Date.now(), data: days }
  return days
}

/**
 * 某年（某季）的動畫作品：bangumi.tv /v0/subjects（type 2 = 動畫；cat 1 TV、2 OVA、3 劇場版、5 WEB、0 = 全部）。
 * 一次最多 50 筆，全部抓完在頁面排序（API 只能照排名或日期排，沒有熱門度）。結果快取 1 小時。
 */
const subjectCache = new Map()
async function fetchSubjects({ year, month, cat }) {
  const key = `${year}-${month}-${cat}`
  const hit = subjectCache.get(key)
  if (hit && Date.now() - hit.at < 3600e3) return hit.list
  const base = new URLSearchParams({ type: 2, year, limit: 50 })
  if (month) base.set('month', month)
  if (cat) base.set('cat', cat)
  const page = async (offset) => JSON.parse(await window.hana.get(`https://api.bgm.tv/v0/subjects?${base}&offset=${offset}`))
  const first = await page(0)
  let rows = first.data || []
  const total = Math.min(first.total || 0, 600)
  const offsets = []
  for (let o = 50; o < total; o += 50) offsets.push(o)
  // 同時最多 3 個請求，別對 API 太兇
  for (let i = 0; i < offsets.length; i += 3) {
    const more = await Promise.all(offsets.slice(i, i + 3).map(page))
    for (const m of more) rows = rows.concat(m.data || [])
  }
  const seen = new Set()
  const PLATFORM = { TV: 'TV', 剧场版: '劇場版', OVA: 'OVA', WEB: 'WEB', 其他: '其他' }
  const list = rows
    .filter((x) => !x.nsfw && !seen.has(x.id) && seen.add(x.id))
    .map((x) => {
      const c = x.collection || {}
      return {
        id: x.id,
        name: x.name_cn || x.name,
        jp: x.name,
        cover: (x.images?.common || x.images?.large || '').replace(/^http:/, 'https:'),
        score: x.rating?.score || 0,
        votes: x.rating?.total || 0,
        hot: (c.collect || 0) + (c.doing || 0) + (c.wish || 0) + (c.on_hold || 0),
        date: x.date || '',
        sub: [x.date || '', cat ? '' : PLATFORM[x.platform] || x.platform || ''].filter(Boolean).join(' · '),
      }
    })
  subjectCache.set(key, { at: Date.now(), list })
  return list
}

/** 單一作品的資料（播出日期、別名），快取 30 天 */
async function fetchSubject(id) {
  const all = window.store.get('bgmSubj', {})
  const hit = all[id]
  if (hit && Date.now() - hit.at < 30 * 86400e3) return hit
  const x = JSON.parse(await window.hana.get(`https://api.bgm.tv/v0/subjects/${Number(id)}`))
  const aliases = []
  for (const row of x.infobox || []) {
    if (!/别名|英文名|罗马/.test(row.key)) continue
    const vals = Array.isArray(row.value) ? row.value.map((v) => v.v) : [row.value]
    aliases.push(...vals.filter((v) => typeof v === 'string'))
  }
  const out = { at: Date.now(), date: x.date || '', name: x.name || '', cn: x.name_cn || '', aliases, eps: x.eps || x.total_episodes || 0, platform: x.platform || '' }
  all[id] = out
  // 只留最近 300 部
  const keys = Object.keys(all)
  if (keys.length > 300) for (const k of keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - 300)) delete all[k]
  window.store.set('bgmSubj', all)
  return out
}

/** 作品的集數清單（正片）：[{ n, name, air }]，快取 1 小時 */
const epCache = new Map()
async function fetchEpisodes(id) {
  const hit = epCache.get(id)
  if (hit && Date.now() - hit.at < 3600e3) return hit.list
  const r = JSON.parse(await window.hana.get(`https://api.bgm.tv/v0/episodes?subject_id=${Number(id)}&type=0&limit=200`))
  const list = (r.data || [])
    .map((e) => ({ n: Number(e.ep) || Number(e.sort) || 0, sort: Number(e.sort) || 0, name: e.name_cn || e.name || '', air: e.airdate || '' }))
    .filter((e) => e.n > 0)
  epCache.set(id, { at: Date.now(), list })
  return list
}

/** 用名稱找作品（bangumi，只找動畫、不含成人內容） */
async function searchWorks(keyword) {
  const r = await window.hana.bgmSearch(keyword)
  return (r.data || []).map((x) => ({
    id: x.id,
    name: x.name_cn || x.name,
    jp: x.name,
    cover: (x.images?.common || x.images?.large || '').replace(/^http:/, 'https:'),
    score: x.rating?.score || 0,
    date: x.date || '',
    sub: [x.date ? x.date.slice(0, 4) : '', { TV: 'TV', 剧场版: '劇場版', OVA: 'OVA', WEB: 'WEB' }[x.platform] || x.platform || ''].filter(Boolean).join(' · '),
  }))
}

// ================= nyaa.si（國際最大的動畫 BT 站，老番資源多、做種數準） =================
const NYAA = 'https://nyaa.si'
// 動漫花園分類 → nyaa 分類
const NYAA_CAT = { 2: '1_0', 31: '1_0', 3: '3_0', 4: '2_0', 43: '2_0', 44: '2_0', 15: '2_0', 7: '1_4', 9: '6_2', 6: '4_0' }

/** nyaa 搜尋語法：| = 或；多個字的詞用括號包起來 */
function nyaaQuery(terms) {
  const list = [...new Set(terms.map((t) => String(t || '').trim()).filter(Boolean))]
  if (list.length === 1) return list[0]
  return list.map((t) => (/\s/.test(t) ? `(${t})` : t)).join('|')
}

function nyaaUrl({ keyword, page = 1, sort = 2, order = 'seeders' }) {
  const p = new URLSearchParams({ f: '0', c: NYAA_CAT[sort] || '0_0', q: keyword || '' })
  if (order === 'seeders') p.set('s', 'seeders'), p.set('o', 'desc')
  else if (order === 'date-asc') p.set('s', 'id'), p.set('o', 'asc')
  else p.set('s', 'id'), p.set('o', 'desc')
  if (page > 1) p.set('p', String(page))
  return `${NYAA}/?${p}`
}

const pad = (n) => String(n).padStart(2, '0')
const nyaaSize = (s) => s.replace(/\s*([KMGT])iB/i, (_, u) => u.toUpperCase() + 'B').replace(/\s*Bytes/i, 'B')

function parseNyaa(html) {
  const doc = parse(html)
  const items = []
  for (const tr of doc.querySelectorAll('table.torrent-list tbody tr')) {
    const td = tr.children
    if (td.length < 8) continue
    const link = [...td[1].querySelectorAll('a[href^="/view/"]')].find((a) => !a.classList.contains('comments'))
    const magnet = td[2].querySelector('a[href^="magnet:"]')?.getAttribute('href') || ''
    if (!link || !magnet) continue
    const num = (/\/view\/(\d+)/.exec(link.getAttribute('href')) || [])[1]
    const title = link.getAttribute('title') || text(link)
    const hash = (/btih:([0-9a-f]{40})/i.exec(magnet) || [])[1] || ''
    const ts = Number(td[4].getAttribute('data-timestamp')) * 1000
    const d = new Date(ts)
    const date = ts ? `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` : text(td[4])
    const group = (/^\s*[\[【]([^\]】]{1,40})[\]】]/.exec(title) || [])[1]
    const n = (i) => num_(text(td[i]))
    items.push({
      id: 'nyaa:' + num,
      source: 'nyaa',
      path: '',
      url: `${NYAA}/view/${num}`,
      title,
      date,
      when: date,
      sort: 2,
      sortName: 'nyaa',
      team: group ? { id: 'nyaa', name: group.replace(/❀/g, '').trim() } : null,
      magnet,
      hash: hash.toLowerCase(),
      torrentUrl: `${NYAA}/download/${num}.torrent`,
      size: nyaaSize(text(td[3])),
      seeds: n(5),
      leech: n(6),
      complete: n(7),
      // nyaa 的數字是它自己 tracker 即時統計的，可信
      live: { seeds: n(5), leech: n(6), done: n(7) },
      user: null,
    })
  }
  const next = doc.querySelector('ul.pagination li.next')
  return { items, hasNext: !!next && !next.classList.contains('disabled') }
}
const num_ = (s) => (/^\d+$/.test(s) ? Number(s) : 0)

async function fetchNyaa(q) {
  return parseNyaa(await window.hana.get(nyaaUrl(q)))
}

window.site = { SITE, NYAA, SORTS, SORT_INFO, POPULAR_TEAMS, listUrl, fetchList, fetchDetail, fetchTeams, fetchCalendar, fetchSubjects, fetchSubject, fetchEpisodes, searchWorks, fetchNyaa, nyaaQuery, nyaaUrl, parseNyaa, parseList, parseDetail, torrentUrlFor }
})()
