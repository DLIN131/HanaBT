// 看番：作品頁的選集、自動挑最好的版本、合集裡找出那一集、下一集、每部作品看到哪
// 在 app.js 之前載入；h / esc / ic / modal / toast / go 等是 app.js 的全域函式（呼叫時才用到）

// ================= 這台電腦的內建播放器能播什麼 =================
const probeVideo = document.createElement('video')
const canPlay = (mime) => !!mime && probeVideo.canPlayType(mime) !== ''
/** 舊番常見的 H.264 10bit（Hi10P）：Chromium 不能解 */
const AVC10_OK = canPlay('video/mp4; codecs="avc1.6E0028"')

/** MKV 軌道（lib/probe.js）→ MIME，用 canPlayType 判斷能不能播 */
function trackMime(t) {
  const c = t.codec || ''
  const b = (i) => (t.priv ? parseInt(t.priv.slice(i * 2, i * 2 + 2), 16) : NaN)
  const hx = (n) => n.toString(16).padStart(2, '0').toUpperCase()
  if (c === 'V_MPEG4/ISO/AVC') {
    const p = b(1)
    return Number.isFinite(p) ? `video/mp4; codecs="avc1.${hx(p)}${hx(b(2) || 0)}${hx(b(3) || 40)}"` : 'video/mp4; codecs="avc1.640028"'
  }
  if (c === 'V_MPEGH/ISO/HEVC') {
    const p = b(1) & 31 || 1
    return `video/mp4; codecs="hvc1.${p}.4.L120.B0"`
  }
  if (c === 'V_AV1') {
    const x = b(2)
    const depth = Number.isFinite(x) && x & 0x40 ? (x & 0x20 ? 12 : 10) : 8
    return `video/mp4; codecs="av01.0.08M.${String(depth).padStart(2, '0')}"`
  }
  if (c === 'V_VP9') return 'video/webm; codecs="vp9"'
  if (c === 'V_VP8') return 'video/webm; codecs="vp8"'
  if (/^A_AAC/.test(c)) return 'audio/mp4; codecs="mp4a.40.2"'
  if (c === 'A_OPUS') return 'audio/webm; codecs="opus"'
  if (c === 'A_VORBIS') return 'audio/webm; codecs="vorbis"'
  if (c === 'A_FLAC') return 'audio/flac'
  if (c === 'A_MPEG/L3') return 'audio/mpeg'
  if (c === 'A_AC3') return 'audio/mp4; codecs="ac-3"'
  if (c === 'A_EAC3') return 'audio/mp4; codecs="ec-3"'
  if (/^A_DTS/.test(c)) return 'audio/mp4; codecs="dtsc"'
  if (c === 'A_TRUEHD') return 'audio/mp4; codecs="mlpa"'
  return '' // MPEG-4 ASP（XviD）、RealVideo、MPEG-2 之類：不支援
}
const CODEC_NAME = { 'V_MPEG4/ISO/AVC': 'H.264', 'V_MPEGH/ISO/HEVC': 'HEVC', V_AV1: 'AV1', V_VP9: 'VP9', A_AC3: 'AC3', A_EAC3: 'E-AC3', A_DTS: 'DTS', A_TRUEHD: 'TrueHD', A_FLAC: 'FLAC', A_OPUS: 'Opus', A_AAC: 'AAC' }
function codecName(t) {
  const n = CODEC_NAME[t.codec] || (/^A_DTS/.test(t.codec) ? 'DTS' : /^A_AAC/.test(t.codec) ? 'AAC' : t.codec.replace(/^[VA]_/, ''))
  if (t.codec === 'V_MPEG4/ISO/AVC' && t.priv && parseInt(t.priv.slice(2, 4), 16) === 110) return 'H.264 10bit'
  return n
}

/** 檔頭的軌道 → 能不能播、要選哪個音軌（能播的裡面日語優先） */
function checkTracks(tracks) {
  const video = tracks.filter((t) => t.kind === 'video')
  const audio = tracks.filter((t) => t.kind === 'audio')
  const v = video[0]
  const videoOk = !v || canPlay(trackMime(v))
  const aud = audio.map((t, i) => ({ t, i, ok: canPlay(trackMime(t)), jp: /^(jpn|ja)\b/i.test(t.langIETF || t.lang) || /日[語语]|japanese/i.test(t.name) }))
  const playable = aud.filter((a) => a.ok)
  const best = playable.find((a) => a.jp) || playable.find((a) => a.t.default) || playable[0] || null
  return {
    videoOk,
    videoName: v ? codecName(v) : '',
    audioOk: !audio.length || !!best,
    audioNames: [...new Set(audio.map((a) => codecName(a)))].join(' / '),
    audioIndex: best ? best.i : -1,
    audioCount: audio.length,
    defaultAudioOk: !audio.length || (aud.find((a) => a.t.default) || aud[0]).ok,
  }
}

// ================= 挑版本 =================
/** 標題看起來是 H.264 10bit（舊番的 Hi10P）：內建播放器不能播 */
function looksAvc10(t) {
  return !AVC10_OK && /Hi10P?|Ma10p|10-?bits?/i.test(t) && !/HEVC|x\.?265|H\.?265|AV1|Ma10p_\d+p\]?\[x265/i.test(t)
}
function hasChinese(it) {
  return it.source !== 'nyaa' || /[一-鿿]{2}/.test(it.title.replace(/\[[^\]]*\]/g, '')) || /简|繁|CHS|CHT|GB|BIG5/i.test(it.title)
}

/**
 * 版本的分數：做種數最重要（下載得動才看得到），再來是中文字幕（繁中 > 簡繁 > 簡中）、1080P、內建播放器能播。
 * prefTeam：這部作品上次看的字幕組加分（換集不會換來換去）
 */
function scoreItem(it, prefTeam) {
  const s = seedsOf(it)
  const tags = Object.fromEntries(titleTags(it.title).map(([k, v]) => [k, v]))
  // 做種超過 40 人就差不多都夠快了，不要讓 200 人做種的英文字幕版本壓過 10 人做種的中文版本
  let score = s ? Math.log2(Math.min(s, 40) + 1) * 10 : -60
  if (tags.lang === '繁中') score += 25
  else if (tags.lang === '簡繁') score += 22
  else if (tags.lang === '簡中') score += 15
  else if (hasChinese(it)) score += 12
  else score -= 15 // 多半是英文字幕
  if (tags.res === '1080P') score += 8
  else if (tags.res === '720P') score += 2
  else if (tags.res === '4K') score -= 6
  if (looksAvc10(it.title)) score -= 45
  // 內建播放器不能播的：DVD 時代的 AVI / RMVB / XviD；AC3 / DTS 音軌（有 AAC / FLAC / Opus 另一軌就還好）
  if (/\b(avi|rmvb|wmv)\b|XviD|DivX/i.test(it.title)) score -= 40
  if (/\b(AC-?3|E-?AC-?3|DTS|TrueHD|DDP?\s?[257]\.[01]|DD\+)\b/i.test(it.title) && !/AAC|FLAC|Opus/i.test(it.title)) score -= 15
  if (/Raws?\b/i.test(it.title) &&!/Lilith|Baha|CHT|繁|字幕|SRT|内封|內封|内嵌|內嵌/i.test(it.title)) score -= 25
  if (tags.fmt === 'MP4') score += 3
  if (it.epKey === 'batch') score -= 3
  if (prefTeam && it.team && it.team.name.toLowerCase() === prefTeam) score += 15
  if (it.bad) score -= 200
  return score
}

/** 某一集的候選版本（單集 + 合集），分數高的在前。ep = null：劇場版之類，全部都算 */
function rankCandidates(items, ep, prefTeam) {
  const list = items.filter((it) => (ep == null ? true : it.epKey === ep || it.epKey === 'batch'))
  return list.map((it) => ({ it, score: scoreItem(it, prefTeam) })).sort((a, b) => b.score - a.score)
}

// ================= 合集裡找出某一集 =================
const EXTRA_RE = /(^|[\\/[\]\s_.()-])(NC ?OP|NC ?ED|OP|ED|PV|CM|SPOT|Menu|Preview|Trailer|Teaser|SPs?|Specials?|Extras?|Bonus|Making|Interview|特典|映像特典|Scans?|CDs?)(\d{0,2})(?=[\\/[\]\s_.()-]|$)/i

/** 檔名的集數 */
function fileEp(name) {
  const n = baseName(name).replace(/\.[^.]+$/, '')
  // 「Show - 1x12 - Title」：第 1 季第 12 集
  const sx = /(?:^|[\s._-])\d{1,2}x(\d{2,3})(?=[\s._-]|$)/i.exec(n)
  if (sx) return Number(sx[1])
  const e = episodeInfo(n).ep
  if (e != null) return e
  // 「01.mkv」「Haruhi 05 BD」：找一個不是畫質、編碼、年份的數字
  for (const m of n.matchAll(/(?:^|[^\dA-Za-z.])(\d{1,3})(?:v\d)?(?=$|[^\dA-Za-z])/g)) {
    const after = n.slice(m.index + m[0].length, m.index + m[0].length + 4)
    const before = n.slice(Math.max(0, m.index - 2), m.index + 1)
    if (/^(p|bit|fps|i\b)/i.test(after) || /[xX]$|H\.?$|\.$/.test(before.trim())) continue
    return Number(m[1])
  }
  return null
}

const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
/** 作品名稱是第幾季（沒寫 = 1） */
function seasonOf(name) {
  const m = /第\s*([一二三四五六七八九十\d]+)\s*[季期]|Season\s*(\d+)|\bS(\d{1,2})\b|(\d+)(?:nd|rd|th)\s*Season/i.exec(name || '')
  if (!m) return 1
  const v = m[1] || m[2] || m[3] || m[4]
  return CN_NUM[v] || Number(v) || 1
}
/** 合集裡同一個集數有好幾個檔案（第一季 / 第二季 / ONA…）：挑最像的 */
function pathScore(p, hint) {
  const P = p.replace(/\\/g, '/')
  let s = 0
  if (/(^|\/|[\s[(_.-])(ONA|OVA|OAD|Movie|Film|Gekijouban|劇場版|剧场版|Specials?|SPs?)(?=[\s\])_./-]|$)/i.test(P)) s -= 10
  const m = /(?:\bS|Season\s*|第)(\d{1,2})(?:E\d|\b|季)/i.exec(P)
  if (m) s += Number(m[1]) === (hint?.season || 1) ? 6 : -6
  return s
}

/**
 * 種子的檔案清單裡，第 ep 集是哪個檔案（回傳 index；找不到 null）。
 * ep = null（劇場版）或單集的資源（single）：最大的影片。hint = { season }
 */
function fileForEpisode(files, ep, single = false, hint = null) {
  const vids = files.map((f, i) => ({ ...f, i })).filter((f) => isVideo(f.path) && !isDangerousName(f.path))
  if (!vids.length) return null
  const main = vids.filter((f) => !EXTRA_RE.test(f.path))
  const pool = main.length ? main : vids
  const largest = () => pool.reduce((a, b) => (b.length > a.length ? b : a)).i
  if (ep == null) return largest()
  const hits = pool.filter((f) => fileEp(f.path) === ep).sort((a, b) => pathScore(b.path, hint) - pathScore(a.path, hint) || collator.compare(a.path, b.path))
  if (hits.length) return hits[0].i
  if (single) return largest()
  // 檔名看不出集數，但數量對得上：照順序
  const sorted = [...pool].sort((a, b) => collator.compare(a.path, b.path))
  const nums = sorted.map((f) => fileEp(f.path))
  if (nums.every((x) => x == null) && ep >= 1 && ep <= sorted.length) return sorted[ep - 1].i
  return null
}

/** 只用 .torrent 拿種子資訊（快）；自動挑版本時不等 DHT（可能要 2 分鐘） */
async function resolveQuick(it) {
  if (it.torrentUrl) {
    try {
      return await window.hana.resolve({ torrentUrl: it.torrentUrl })
    } catch {}
  }
  if (it.path) {
    try {
      const d = await window.site.fetchDetail(it.path)
      if (d.torrentUrl) {
        it.torrentUrl = d.torrentUrl
        return await window.hana.resolve({ torrentUrl: d.torrentUrl })
      }
    } catch {}
  }
  return null
}

// ================= 看到哪 =================
// animeWatch：{ [key]: { key, bgm, name, cover, ep, at, seen: [看完的集數], team } }
function animeWatch(key) {
  return window.store.get('animeWatch', {})[key] || null
}
function saveAnimeWatch(key, patch) {
  const all = window.store.get('animeWatch', {})
  const cur = all[key] || { key, seen: [] }
  all[key] = { ...cur, ...patch, at: Date.now() }
  const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at)
  for (const k of keys.slice(200)) delete all[k]
  window.store.set('animeWatch', all)
  return all[key]
}
function markEpisodeSeen(key, ep) {
  const w = animeWatch(key)
  if (!w || ep == null || w.seen?.includes(ep)) return
  saveAnimeWatch(key, { seen: [...(w.seen || []), ep] })
}

// 目前在看的作品（記在記憶體，播放頁的「下一集」、「換版本」用）
let watchSession = null

/**
 * 播放某一集：依分數一個個試（拿種子資訊 → 找那一集的檔案），找到就開始邊下邊播。
 * ctx = { key, bgm, name, jp, cover, items, eps }，ep = 集數（null = 劇場版）
 */
async function playEpisode(ctx, ep, opts = {}) {
  const w = animeWatch(ctx.key)
  const prefTeam = opts.prefTeam ?? w?.team ?? ''
  const exclude = opts.exclude || new Set()
  await liveStats(ctx.items)
  const cands = rankCandidates(ctx.items, ep, prefTeam).filter((c) => !exclude.has(c.it.id))
  const label = ep == null ? '' : `第 ${ep} 集`
  if (!cands.length) return toast(ep == null ? '找不到可以播放的資源' : `還沒有${label}的資源`), false
  const box = h(`<div class="auto-pick"><h3>${ic('play')}準備播放 ${esc(ctx.name)} ${label}</h3>
    <p class="muted">自動挑做種多、有中文字幕、內建播放器能播的版本</p>
    <div class="pick-log"></div>
    <div class="modal-actions"><button class="manual">手動選版本</button><span class="grow"></span><button class="cancel">取消</button></div></div>`)
  let alive = true
  const m = modal(box, { onClose: () => (alive = false) })
  box.querySelector('.cancel').onclick = m.close
  box.querySelector('.manual').onclick = () => {
    m.close()
    opts.onManual?.()
  }
  const logEl = box.querySelector('.pick-log')
  const line = (html, cls = '') => {
    const el = h(`<div class="pick-line ${cls}">${html}</div>`)
    logEl.appendChild(el)
    return el
  }
  let fallback = null
  const go_ = async (it, info, idx, el) => {
    el.classList.remove('skip')
    el.classList.add('ok')
    el.firstElementChild.replaceWith(h(`<span class="pl-mark ok">${ic('check')}</span>`))
    watchSession = { ctx, ep, itemId: it.id, tried: new Set([...exclude, it.id]) }
    saveAnimeWatch(ctx.key, { bgm: ctx.bgm, name: ctx.name, jp: ctx.jp, cover: ctx.cover, ep, team: it.team?.name?.toLowerCase() || '' })
    m.close()
    await startStream(it, info, idx, { anime: ctx.key, ep })
    return true
  }
  for (const c of cands.slice(0, 8)) {
    if (!alive) return false
    const it = c.it
    const who = it.team?.name || it.user?.name || (it.source === 'nyaa' ? 'nyaa' : '')
    const el = line(`<div class="spinner sm"></div><span><b>${esc(who)}</b> · ${seedsOf(it)} 人做種 · <span class="muted">${esc(it.title.slice(0, 70))}</span></span>`)
    if (!seedsOf(it) && cands.some((x) => seedsOf(x.it) > 0)) {
      el.classList.add('skip')
      el.firstElementChild.replaceWith(h(`<span class="pl-mark">略過</span>`))
      continue
    }
    const info = await resolveQuick(it)
    if (!alive) return false
    const idx = info ? fileForEpisode(info.files, ep, it.epKey === ep, { season: seasonOf(ctx.name) }) : null
    if (idx == null) {
      el.classList.add('skip')
      el.firstElementChild.replaceWith(h(`<span class="pl-mark">${info ? '找不到這一集' : '拿不到種子'}</span>`))
      continue
    }
    // AVI / RMVB 這種內建播放器不能播：先記著，後面都沒有能播的才用（會提示外部播放器）
    if (!PLAYABLE_RE.test(info.files[idx].path)) {
      el.classList.add('skip')
      el.firstElementChild.replaceWith(h(`<span class="pl-mark">${esc(info.files[idx].path.split('.').pop().toUpperCase())}</span>`))
      fallback = fallback || { it, info, idx, el }
      continue
    }
    return go_(it, info, idx, el)
  }
  if (!alive) return false
  if (fallback) return go_(fallback.it, fallback.info, fallback.idx, fallback.el)
  line(`<b>${label || '這部作品'}目前找不到能自動播放的版本</b>：可能都沒人做種，或者都是合集但看不出哪個檔案是這一集。可以按「手動選版本」自己挑。`, 'fail')
  return false
}

/** 播放頁：目前這個版本不能播（格式不支援等），自動換下一個版本 */
async function switchVersion(reason) {
  const s = watchSession
  if (!s) return false
  const it = s.ctx.items.find((x) => x.id === s.itemId)
  if (it) it.bad = true
  toast(`${reason}，自動換一個版本…`)
  return playEpisode(s.ctx, s.ep, { exclude: s.tried, prefTeam: '' })
}

// ================= 作品頁的選集 =================
/**
 * 選集區塊。ctx.items 會隨「載入更多」更新；回傳 { el, update() }
 */
function episodeBox(ctx, onManual) {
  const el = h(`<section class="watch-box">
    <div class="watch-head"><h2>${ic('play')}選集播放</h2><span class="muted wb-tip">自動挑做種多、中文字幕、內建播放器能播的版本，按了就開始邊下邊看</span><span class="grow"></span><button class="primary wb-continue" style="display:none"></button></div>
    <div class="ep-grid"></div>
  </section>`)
  const grid = el.querySelector('.ep-grid')
  const cont = el.querySelector('.wb-continue')
  const play = (ep) => playEpisode(ctx, ep, { onManual: () => onManual(ep) })
  function update() {
    const items = ctx.items || []
    const nums = new Set()
    const singles = new Map()
    for (const it of items) {
      if (typeof it.epKey === 'number' && it.epKey > 0 && it.epKey < 2000) {
        nums.add(it.epKey)
        singles.set(it.epKey, (singles.get(it.epKey) || 0) + 1)
      }
    }
    const hasBatch = items.some((it) => it.epKey === 'batch')
    const today = new Date().toISOString().slice(0, 10)
    const meta = new Map((ctx.eps || []).map((e) => [e.n, e]))
    // 播出了的集數（bangumi）都列出來：只有合集也能播
    for (const e of ctx.eps || []) if (!e.air || e.air <= today) nums.add(e.n)
    const w = animeWatch(ctx.key)
    grid.replaceChildren()
    if (!items.length) return (el.style.display = 'none')
    el.style.display = ''
    // 劇場版之類沒有集數：一個播放鍵
    if (!nums.size) {
      const b = h(`<button class="ep-btn movie">${ic('play')}<b>播放</b></button>`)
      b.onclick = () => play(null)
      grid.appendChild(b)
      cont.style.display = 'none'
      return
    }
    const list = [...nums].sort((a, b) => a - b)
    for (const n of list) {
      const m = meta.get(n)
      const avail = singles.get(n) || (hasBatch ? 0 : -1)
      const seen = w?.seen?.includes(n)
      const cur = w?.ep === n
      const tip = [m?.name, m?.air, singles.get(n) ? `${singles.get(n)} 個單集版本` : hasBatch ? '從合集播放' : '還沒有資源'].filter(Boolean).join(' · ')
      const b = h(`<button class="ep-btn ${seen ? 'seen' : ''} ${cur ? 'cur' : ''} ${avail < 0 ? 'none' : ''}" title="${esc(tip)}"><b>${String(n).padStart(2, '0')}</b>${m?.name ? `<span>${esc(m.name)}</span>` : ''}</button>`)
      b.onclick = () => play(n)
      grid.appendChild(b)
    }
    // 繼續看：上次看的那集沒看完就接著看，看完了就下一集
    let next = list[0]
    let text = `從第 ${list[0]} 集開始看`
    if (w && w.ep != null && list.includes(w.ep)) {
      const done = w.seen?.includes(w.ep)
      const after = list.find((n) => n > w.ep)
      if (!done) (next = w.ep), (text = `繼續看第 ${w.ep} 集`)
      else if (after != null) (next = after), (text = `看下一集（第 ${after} 集）`)
      else (next = w.ep), (text = `重看第 ${w.ep} 集`)
    }
    cont.innerHTML = `${ic('play')}${text}`
    cont.style.display = ''
    cont.onclick = () => play(next)
  }
  update()
  return { el, update, play }
}
