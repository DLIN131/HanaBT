// 邊下邊播：選集、播放頁、字幕（外掛 .ass / .srt 轉成 WebVTT）、續播進度
// 這個檔案在 app.js 之前載入；裡面用到的 h / esc / ic / modal 等是 app.js 的全域函式（呼叫時才用到）

const VIDEO_RE = /\.(mp4|m4v|mkv|webm|mov|avi|ts|m2ts|flv|wmv|rmvb)$/i
const PLAYABLE_RE = /\.(mp4|m4v|mkv|webm|mov)$/i
const SUB_RE = /\.(ass|ssa|srt|vtt)$/i

function isVideo(p) {
  return VIDEO_RE.test(p || '')
}

// 檔名自然排序（第 2 集排在第 10 集前面）
const collator = new Intl.Collator('zh-Hant', { numeric: true, sensitivity: 'base' })

function baseName(p) {
  return String(p || '').split(/[\\/]/).pop()
}

/** 跟影片同名的外掛字幕（「影片名.tc.ass」「影片名.ass」） */
function subtitleFiles(files, index) {
  const v = files[index].path.replace(/\.[^.\\/]+$/, '').toLowerCase()
  return files.map((f, i) => ({ ...f, i })).filter((f) => SUB_RE.test(f.path) && f.path.toLowerCase().startsWith(v))
}

function watchKey(infoHash, index) {
  return `${infoHash}:${index}`
}
function watchOf(infoHash, index) {
  return window.store.get('watch', {})[watchKey(infoHash, index)]
}

/** 資源列表 / 詳情頁的「線上看」：先拿種子資訊，再選集 */
async function openStream(it) {
  const box = h(`<div><h3>線上看</h3><div class="dl-title">${esc(it.title)}</div><div class="center small-center"><div class="spinner"></div><span class="st">讀取種子資訊…</span></div><div class="modal-actions"><button class="cancel">取消</button></div></div>`)
  let alive = true
  const m = modal(box, { onClose: () => (alive = false) })
  box.querySelector('.cancel').onclick = m.close
  let info
  try {
    info = await resolveInfo(it, (s) => (box.querySelector('.st').textContent = s))
  } catch (e) {
    if (alive) box.querySelector('.center').replaceWith(errorBox('拿不到種子資訊：' + errMsg(e)))
    return
  }
  if (!alive) return
  m.close()
  chooseEpisode(it, info)
}

/** 只有一個影片就直接播；合集讓使用者選集 */
function chooseEpisode(it, info) {
  const vids = info.files.map((f, i) => ({ ...f, i })).filter((f) => isVideo(f.path))
  if (!vids.length) return toast('這個資源裡沒有影片檔')
  if (vids.length === 1) return startStream(it, info, vids[0].i)
  vids.sort((a, b) => collator.compare(a.path, b.path))
  const box = h(`<div><h3>選擇要看的影片</h3><div class="dl-title">${esc(it.title)}</div><div class="ep-pick"></div><div class="modal-actions"><button class="cancel">取消</button></div></div>`)
  const m = modal(box, { wide: true })
  box.querySelector('.cancel').onclick = m.close
  const list = box.querySelector('.ep-pick')
  for (const v of vids) {
    const w = watchOf(info.infoHash, v.i)
    const pct = w && w.d ? Math.min(100, (w.t / w.d) * 100) : 0
    const row = h(`<button class="ep-row"><span class="ep-name">${esc(baseName(v.path))}</span><span class="fsize">${fmtBytes(v.length)}</span>${pct ? `<i class="ep-prog"><b style="width:${pct.toFixed(0)}%"></b></i>` : ''}</button>`)
    row.onclick = () => {
      m.close()
      startStream(it, info, v.i)
    }
    list.appendChild(row)
  }
}

/** 播放頁網址；anime / ep 是從作品頁選集來的（下一集、看到哪要用） */
function playHash(id, index, ctx) {
  const p = new URLSearchParams({ id, f: index })
  if (ctx?.anime) {
    p.set('a', ctx.anime)
    p.set('ep', ctx.ep == null ? '' : String(ctx.ep))
  }
  return '#/play?' + p
}

async function startStream(it, info, index, ctx) {
  // 從下載任務叫出來的選集：任務已經在了，直接播
  if (info._job) return go(`#/play?id=${encodeURIComponent(info._job)}&f=${index}`)
  try {
    const r = await window.hana.stream.start({
      magnet: it.magnet,
      info,
      index,
      extra: subtitleFiles(info.files, index).map((f) => f.i),
      title: it.title,
      topic: it.path || '',
      dir: window.store.settings().downloadDir,
    })
    go(playHash(r.id, index, ctx))
  } catch (e) {
    toast('沒辦法開始播放：' + errMsg(e))
  }
}

/** 下載清單裡的任務：播最大的（或看到一半的）影片 */
function playTask(id) {
  const j = dlList.find((x) => x.id === id)
  window.hana.stream.status(id, 0).then((st) => {
    if (!st || !st.files.length) return toast('還在取得種子資訊，稍等一下')
    const vids = st.files.map((f, i) => ({ ...f, i })).filter((f) => isVideo(f.path))
    if (!vids.length) return toast('這個任務沒有影片檔')
    if (vids.length === 1) return go(`#/play?id=${encodeURIComponent(id)}&f=${vids[0].i}`)
    chooseEpisode({ title: j?.title || j?.name || '', magnet: '', path: j?.topic || '' }, { infoHash: st.infoHash, files: st.files, _job: id })
  })
}

// ================= 字幕 =================
function decodeText(buf) {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {}
  // 舊字幕常是 GBK / Big5：哪個解出來的替代字元少用哪個
  const tries = ['gbk', 'big5'].map((enc) => new TextDecoder(enc).decode(buf))
  return tries.sort((a, b) => (a.match(/�/g) || []).length - (b.match(/�/g) || []).length)[0]
}

function assTime(s) {
  const m = /(\d+):(\d+):(\d+)[.:](\d+)/.exec(s)
  if (!m) return 0
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0').slice(0, 3)) / 1000
}
function vttTime(t) {
  const hh = Math.floor(t / 3600)
  const mm = Math.floor((t % 3600) / 60)
  const ss = (t % 60).toFixed(3).padStart(6, '0')
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${ss}`
}

/** ASS → WebVTT：只留對白文字（特效、定位、卡拉 OK 歌詞拿掉） */
function assToVtt(text) {
  const cues = []
  let fmt = null
  let inEvents = false
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) {
      inEvents = /^\s*\[events\]/i.test(line)
      continue
    }
    if (!inEvents) continue
    if (/^format\s*:/i.test(line)) {
      fmt = line.replace(/^format\s*:/i, '').split(',').map((x) => x.trim().toLowerCase())
      continue
    }
    if (!fmt || !/^dialogue\s*:/i.test(line)) continue
    const parts = line.replace(/^dialogue\s*:/i, '').split(',')
    const fields = parts.slice(0, fmt.length - 1)
    const raw = parts.slice(fmt.length - 1).join(',')
    const get = (k) => (fields[fmt.indexOf(k)] || '').trim()
    if (/\\p[1-9]|\\k[fo]?\d|\\move\(|\\pos\(/i.test(raw)) continue
    const txt = raw.replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').replace(/\\h/g, ' ').trim()
    if (!txt) continue
    cues.push({ s: assTime(get('start')), e: assTime(get('end')), t: txt })
  }
  cues.sort((a, b) => a.s - b.s)
  const esc2 = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return 'WEBVTT\n\n' + cues.map((c) => `${vttTime(c.s)} --> ${vttTime(c.e)}\n${esc2(c.t)}`).join('\n\n') + '\n'
}

function srtToVtt(text) {
  return 'WEBVTT\n\n' + text.replace(/\r/g, '').replace(/(\d+:\d+:\d+),(\d+)/g, '$1.$2').replace(/^\d+\n(?=\d+:\d+)/gm, '')
}

function subLabel(p) {
  const n = baseName(p).toLowerCase()
  if (/[._\-\[](tc|cht|big5|zh-?tw|zh-?hant|繁)/.test(n)) return ['繁體中文', 'zh-Hant', 3]
  if (/[._\-\[](sc|chs|gb|zh-?cn|zh-?hans|简)/.test(n)) return ['簡體中文', 'zh-Hans', 2]
  if (/[._\-\[](jp|jpn|ja)/.test(n)) return ['日文', 'ja', 0]
  if (/[._\-\[](en|eng)/.test(n)) return ['英文', 'en', 0]
  return ['字幕', 'und', 1]
}

async function loadSubtitles(video, jobId, files, index, onLoaded) {
  const subs = subtitleFiles(files, index)
  const tracks = []
  for (const s of subs) {
    try {
      const url = await window.hana.stream.url(jobId, s.i)
      const res = await fetch(url)
      if (!res.ok) continue
      const text = decodeText(await res.arrayBuffer())
      const vtt = /\.srt$/i.test(s.path) ? srtToVtt(text) : /\.vtt$/i.test(s.path) ? text : assToVtt(text)
      const [label, lang, rank] = subLabel(s.path)
      tracks.push({ url: URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })), label, lang, rank })
    } catch {}
  }
  if (!video.isConnected) return
  tracks.sort((a, b) => b.rank - a.rank)
  tracks.forEach((t, i) => {
    const el = document.createElement('track')
    el.kind = 'subtitles'
    el.label = t.label
    el.srclang = t.lang
    el.src = t.url
    if (i === 0) el.default = true
    video.appendChild(el)
  })
  if (tracks.length) {
    video.textTracks[0].mode = 'showing'
    onLoaded?.(tracks.length)
  }
}

/**
 * MKV 內封字幕：主程序邊讀影片邊抽字幕，這裡把字幕軌做成 TextTrack、字幕一句句加進去。
 * 回傳取消訂閱的函式。
 */
function embeddedSubs(video, jobId, index, onTracks) {
  const tracks = new Map() // 軌道編號 → TextTrack
  const pending = []
  const seen = new Set()
  const label = (t) => {
    const n = `${t.name} ${t.language}`.toLowerCase()
    if (/繁|cht|tc\b|big5|hant|zh-?tw/.test(n)) return ['繁體中文', 'zh-Hant', 3]
    if (/简|簡|chs|sc\b|gb\b|hans|zh-?cn/.test(n)) return ['簡體中文', 'zh-Hans', 2]
    if (/chi|zho|中/.test(n)) return [t.name || '中文', 'zh', 1]
    if (/jpn|ja\b|日/.test(n)) return [t.name || '日文', 'ja', 0]
    if (/eng|en\b/.test(n)) return [t.name || '英文', 'en', 0]
    return [t.name || t.language || `字幕 ${t.number}`, 'und', 0]
  }
  const addCue = (c) => {
    const tt = tracks.get(c.track)
    if (!tt) return pending.push(c)
    const key = `${c.track}:${c.start}:${c.text}`
    if (seen.has(key)) return
    seen.add(key)
    try {
      tt.addCue(new VTTCue(c.start, c.end, c.text.replace(/</g, '&lt;')))
    } catch {}
  }
  const setup = (list) => {
    if (tracks.size || !list || !list.length || !video.isConnected) return
    // 中文優先；「Signs」「Songs」這種只有招牌 / 歌詞的字幕軌排後面
    const rank = (t, l) => l[2] - (/sign|song|forced|karaoke|歌詞|歌词|招牌/i.test(t.name || '') ? 3 : 0)
    const ranked = list.map((t) => ({ t, l: label(t) })).sort((a, b) => rank(b.t, b.l) - rank(a.t, a.l))
    ranked.forEach(({ t, l }, i) => {
      const tt = video.addTextTrack('subtitles', l[0], l[1])
      tt.mode = i === 0 ? 'showing' : 'hidden'
      tracks.set(t.number, tt)
    })
    // 第一軌以外先隱藏，但字幕還是會加進去，切換時就有
    onTracks?.(list.length)
    pending.splice(0).forEach(addCue)
  }
  const unsub = window.hana.stream.onSub((p) => {
    if (p.id !== jobId || p.index !== index) return
    if (p.tracks) setup(p.tracks)
    if (p.cue) addCue(p.cue)
  })
  window.hana.stream.subs(jobId, index).then((r) => {
    if (r.tracks) setup(r.tracks)
    r.cues.forEach(addCue)
  })
  return unsub
}

// ================= 播放頁 =================
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0))
  const hh = Math.floor(sec / 3600)
  const mm = Math.floor((sec % 3600) / 60)
  const ss = String(sec % 60).padStart(2, '0')
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`
}

async function pagePlay(q) {
  const id = q.id
  const index = Number(q.f) || 0
  const rid = renderId
  let st = await window.hana.stream.status(id, index)
  if (rid !== renderId) return
  if (!st) {
    view.appendChild(errorBox('找不到這個任務（可能已經刪除）'))
    return
  }
  const name = baseName(st.name)
  const playable = PLAYABLE_RE.test(st.name)
  // 從作品頁選集來的：知道是哪部作品第幾集
  const animeKey = q.a || ''
  const epNum = animeKey && q.ep !== undefined && q.ep !== '' ? Number(q.ep) : null
  const aw = animeKey ? animeWatch(animeKey) : null
  const heading = aw ? `${aw.name}${epNum != null ? ` 第 ${epNum} 集` : ''}` : name
  const page = h(`<div class="player-page">
    <div class="player-main">
      <div class="video-wrap">
        <video controls autoplay preload="auto"></video>
        <div class="buffering"><div class="spinner"></div><span class="buf-text">準備中…</span><button class="small buf-alt" style="display:none">太慢了？找同一集的其他版本</button></div>
        <div class="unsupported"></div>
        <div class="next-overlay"></div>
      </div>
      <div class="dlbar" title="已下載的部分"><i></i></div>
      <div class="player-title"><h1 title="${esc(name)}">${esc(heading)}</h1>${aw ? `<div class="muted file-name">${esc(name)}</div>` : ''}</div>
      <div class="play-info muted"></div>
      <div class="play-fmt muted"></div>
      <div class="play-hint muted"></div>
      <div class="actions">
        <button class="primary p-next" style="display:none">${ic('play')}下一集</button>
        ${aw?.bgm ? `<button class="p-anime">${ic('tv')}選集</button>` : ''}
        <button class="ext-player">${ic('open')}用外部播放器</button>
        <button class="p-folder">${ic('folder')}開啟資料夾</button>
        ${st.topic ? `<button class="p-topic">${ic('link')}資源頁面</button>` : ''}
        <button class="p-keep" style="display:none">${ic('download')}保留並下載完</button>
      </div>
      <div class="keys">空白鍵 播放 / 暫停 · ← → 倒退 / 快轉 5 秒 · ↑ ↓ 音量 · F 全螢幕 · Esc 離開全螢幕</div>
    </div>
    <div class="player-side"><b>集數</b><div class="side-eps"></div></div>
  </div>`)
  view.appendChild(page)
  const video = page.querySelector('video')
  const wrap = page.querySelector('.video-wrap')
  const buf = page.querySelector('.buffering')
  const bufText = page.querySelector('.buf-text')
  const unsup = page.querySelector('.unsupported')
  const info = page.querySelector('.play-info')
  const hint = page.querySelector('.play-hint')
  const dlbar = page.querySelector('.dlbar i')
  const keepBtn = page.querySelector('.p-keep')
  const openedAt = Date.now()
  const stuckFor = () => (video.currentTime ? 0 : (Date.now() - openedAt) / 1000)
  const inEpisode = () => !!animeKey && watchSession?.ctx.key === animeKey && watchSession.ep === epNum
  page.querySelector('.buf-alt').onclick = () => (inEpisode() ? incompatible('換一個版本') : findAlternatives(st.title || st.name, st.topic))
  video.volume = window.store.get('volume', 1)

  // 集數清單（同一個種子裡的其他影片）
  const eps = st.files.map((f, i) => ({ ...f, i })).filter((f) => isVideo(f.path)).sort((a, b) => collator.compare(a.path, b.path))
  const side = page.querySelector('.player-side')
  if (eps.length < 2) side.remove()
  else {
    const box = side.querySelector('.side-eps')
    for (const e of eps) {
      const w = watchOf(st.infoHash, e.i)
      const b = h(`<button class="ep-row ${e.i === index ? 'on' : ''}" title="${esc(e.path)}"><span class="ep-name">${esc(baseName(e.path))}</span>${w && w.d ? `<i class="ep-prog"><b style="width:${Math.min(100, (w.t / w.d) * 100).toFixed(0)}%"></b></i>` : ''}</button>`)
      b.onclick = () => {
        if (e.i !== index) location.replace(playHash(id, e.i, animeKey ? { anime: animeKey, ep: fileEp(e.path) ?? epNum } : null))
      }
      box.appendChild(b)
    }
    setTimeout(() => box.querySelector('.on')?.scrollIntoView({ block: 'center' }), 50)
  }

  const url = await window.hana.stream.url(id, index)
  page.querySelector('.ext-player').onclick = async () => {
    video.pause()
    const used = await window.hana.player.open(url).catch(() => null)
    if (used) toast(`已用 ${used} 開啟`)
    else
      toast('找不到外部播放器（PotPlayer、mpv、VLC、MPC），可以在設定裡指定', { label: '去設定', run: () => go('#/settings') })
  }
  page.querySelector('.p-folder').onclick = () => window.hana.dl.folder(id)
  page.querySelector('.p-topic')?.addEventListener('click', () => go(`#/topic?p=${encodeURIComponent(st.topic)}`))
  keepBtn.onclick = () => {
    window.hana.stream.keep(id)
    st.stream = false
    keepBtn.style.display = 'none'
    toast('會繼續在背景下載完，可以在「下載」看進度')
  }

  // 內建播放器播不了：從作品頁選集來的就自動換一個版本，不然顯示說明（外部播放器 / 換版本）
  let discard = false // 這個任務沒用了：離開時直接刪掉，不問要不要保留
  let switching = false
  const showUnsupported = (title, detail) => {
    unsup.innerHTML = `<div><b>${esc(title)}</b><p>${esc(detail || '可以用外部播放器（PotPlayer、mpv、VLC）邊下邊看，或換一個版本。')}</p><div class="unsup-actions"></div></div>`
    const acts = unsup.querySelector('.unsup-actions')
    const b = h(`<button class="primary">${ic('open')}用外部播放器</button>`)
    b.onclick = () => page.querySelector('.ext-player').click()
    const alt = h(`<button>${ic('refresh')}換其他版本</button>`)
    alt.onclick = () => (watchSession?.ctx.key === animeKey && epNum === watchSession.ep ? ((discard = true), switchVersion('換版本')) : findAlternatives(st.title || st.name, st.topic))
    acts.append(b, alt)
    unsup.classList.add('show')
    buf.classList.remove('show')
  }
  let probeOk = null // MKV 檔頭檢查的結果：true 能播 / false 不能播 / null 還不知道
  const incompatible = (title) => {
    if (switching || !page.isConnected) return
    console.warn('[incompatible]', title, video.error?.code, video.videoWidth, video.currentTime)
    if (animeKey && watchSession?.ctx.key === animeKey && watchSession.ep === epNum) {
      switching = true
      discard = true
      video.pause()
      bufText.textContent = title + '，換一個版本…'
      buf.classList.add('show')
      switchVersion(title).then((ok) => {
        switching = false
        if (!ok && page.isConnected) {
          discard = false
          showUnsupported(title)
        }
      })
      return
    }
    showUnsupported(title)
  }

  if (!playable) {
    showUnsupported(`內建播放器不支援 ${name.split('.').pop().toUpperCase()} 格式`)
  } else {
    video.src = url
    buf.classList.add('show')
  }

  // MKV：先看檔頭的影像 / 聲音格式，播不了就早點處理；多音軌選日語
  const fmtEl = page.querySelector('.play-fmt')
  const selectAudio = (i) => {
    const apply = () => {
      const at = video.audioTracks
      if (!at || at.length <= i) return false
      for (let k = 0; k < at.length; k++) at[k].enabled = k === i
      return true
    }
    if (!apply()) video.addEventListener('loadedmetadata', apply, { once: true })
  }
  if (playable && /\.mkv$/i.test(st.name)) {
    window.hana.stream
      .probe(id, index)
      .then(({ tracks }) => {
        if (!tracks.length || !page.isConnected) return
        const c = checkTracks(tracks)
        const subs = tracks.filter((t) => t.kind === 'subtitle').length
        fmtEl.textContent = `格式：${c.videoName}${c.audioNames ? ' · ' + c.audioNames : ''}${c.audioCount > 1 ? `（${c.audioCount} 個音軌）` : ''}${subs ? ` · ${subs} 個字幕軌` : ''}`
        probeOk = c.videoOk && c.audioOk
        if (!c.videoOk) return incompatible(`這個版本的影像是 ${c.videoName}，內建播放器不支援`)
        if (!c.audioOk) return incompatible(`這個版本的聲音是 ${c.audioNames}，內建播放器不支援`)
        if (c.audioCount > 1 || !c.defaultAudioOk) {
          selectAudio(c.audioIndex)
          const t = tracks.filter((x) => x.kind === 'audio')[c.audioIndex]
          if (c.audioCount > 1) fmtEl.textContent += ` · 使用${/^(jpn|ja)/i.test(t.langIETF || t.lang) ? '日語' : t.name || t.lang}音軌`
        }
      })
      .catch(() => {})
  }
  const unsubEmbedded = playable && /\.mkv$/i.test(st.name) ? embeddedSubs(video, id, index, (n) => (hint.textContent = `已讀到 ${n} 個內封字幕軌（影片右下角 ⋮ →「字幕」可以切換）。特效字幕只顯示文字。`)) : null

  // 續播
  const key = watchKey(st.infoHash, index)
  const saved = watchOf(st.infoHash, index)
  let lastTime = 0
  let resumed = false
  video.addEventListener('loadedmetadata', () => {
    if (!resumed && saved && saved.t > 15 && saved.t < (video.duration || saved.d) - 30) {
      video.currentTime = saved.t
      toast(`從 ${fmtTime(saved.t)} 繼續播放`)
    } else if (lastTime) video.currentTime = lastTime
    resumed = true
  })
  let saveTimer = 0
  const saveProgress = () => {
    if (!video.duration || !isFinite(video.duration)) return
    const all = window.store.get('watch', {})
    all[key] = { t: video.currentTime, d: video.duration, at: Date.now(), id, f: index, name, title: st.title, anime: animeKey, animeName: aw?.name || '', ep: epNum }
    if (animeKey && video.currentTime / video.duration > 0.85) markEpisodeSeen(animeKey, epNum)
    // 只留最近 300 筆
    const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at)
    for (const k of keys.slice(300)) delete all[k]
    window.store.set('watch', all)
  }
  video.addEventListener('timeupdate', () => {
    if (video.currentTime > 0) lastTime = video.currentTime
    // 播了一秒多還是沒有畫面：影像格式解不了（有聲音沒畫面）
    if (video.currentTime > 1.5 && !video.videoWidth && probeOk !== true) incompatible('這個版本的影像格式內建播放器解不了（只有聲音沒有畫面）')
    if (Date.now() - saveTimer > 5000) {
      saveTimer = Date.now()
      saveProgress()
    }
  })
  video.addEventListener('volumechange', () => window.store.set('volume', video.volume))

  // 下一集：同一個種子裡有就直接切；不然用作品的資源清單自動挑版本；都沒有就回作品頁自動播
  const today = new Date().toISOString().slice(0, 10)
  const nextTarget = () => {
    if (!animeKey || epNum == null) return null
    const n = epNum + 1
    const same = fileForEpisode(st.files, n, false, { season: seasonOf(aw?.name) })
    if (same != null && same !== index) return { n, same }
    const s = watchSession
    if (s && s.ctx.key === animeKey) {
      const aired = (s.ctx.eps || []).some((e) => e.n === n && (!e.air || e.air <= today))
      const has = s.ctx.items.some((it) => it.epKey === n) || (aired && s.ctx.items.some((it) => it.epKey === 'batch'))
      return has ? { n, ctx: s.ctx } : null
    }
    return aw?.bgm ? { n, bgm: aw.bgm } : null
  }
  const goNext = (t) => {
    if (!t) return
    if (t.same != null) {
      if (watchSession?.ctx.key === animeKey) watchSession.ep = t.n
      saveAnimeWatch(animeKey, { ep: t.n })
      return location.replace(playHash(id, t.same, { anime: animeKey, ep: t.n }))
    }
    if (t.ctx) return playEpisode(t.ctx, t.n)
    go(`#/anime?${new URLSearchParams({ id: aw.bgm, name: aw.name, jp: aw.jp || '', cover: aw.cover || '', play: t.n })}`)
  }
  const nextBtn = page.querySelector('.p-next')
  const nt = nextTarget()
  if (nt) {
    nextBtn.style.display = ''
    nextBtn.innerHTML = `${ic('play')}下一集（第 ${nt.n} 集）`
    nextBtn.onclick = () => goNext(nextTarget())
  }
  page.querySelector('.p-anime')?.addEventListener('click', () => go(`#/anime?${new URLSearchParams({ id: aw.bgm, name: aw.name, jp: aw.jp || '', cover: aw.cover || '' })}`))
  // 播完：倒數 8 秒自動播下一集
  const overlay = page.querySelector('.next-overlay')
  let countdown = 0
  video.addEventListener('ended', () => {
    markEpisodeSeen(animeKey, epNum)
    const t = nextTarget()
    if (!t) return
    let left = 8
    overlay.innerHTML = `<div><b>下一集：第 ${t.n} 集</b><span class="nx-left">${left} 秒後自動播放</span><div class="nx-actions"><button class="primary nx-go">${ic('play')}立即播放</button><button class="nx-cancel">取消</button></div></div>`
    overlay.classList.add('show')
    overlay.querySelector('.nx-go').onclick = () => (clearInterval(countdown), goNext(t))
    overlay.querySelector('.nx-cancel').onclick = () => (clearInterval(countdown), overlay.classList.remove('show'))
    countdown = setInterval(() => {
      left--
      const el = overlay.querySelector('.nx-left')
      if (el) el.textContent = `${left} 秒後自動播放`
      if (left <= 0) {
        clearInterval(countdown)
        if (page.isConnected) goNext(t)
      }
    }, 1000)
  })
  video.addEventListener('play', () => {
    clearInterval(countdown)
    overlay.classList.remove('show')
  })
  const showBuf = () => buf.classList.add('show')
  const hideBuf = () => buf.classList.remove('show')
  video.addEventListener('waiting', showBuf)
  video.addEventListener('seeking', showBuf)
  video.addEventListener('playing', hideBuf)
  video.addEventListener('canplay', hideBuf)
  video.addEventListener('seeked', () => video.readyState >= 3 && hideBuf())

  // 讀取中斷（任務停止、改從硬碟讀）就重新接上，從原本的位置繼續
  let retries = 0
  video.addEventListener('error', () => {
    const code = video.error?.code
    // 還沒開始播就說格式不支援：檔頭檢查確定能播的（多半只是太慢、讀取逾時）就重試，試幾次都不行才算不支援
    if ((code === 3 || code === 4) && !video.currentTime && probeOk !== true && (probeOk === false || retries >= 3)) return incompatible('內建播放器無法播放這個版本的格式')
    if (retries++ > 20 || !video.isConnected) return
    const t = lastTime
    setTimeout(() => {
      if (!video.isConnected) return
      video.src = `${url}?r=${retries}`
      lastTime = t
      video.play().catch(() => {})
    }, 800)
  })
  // 播了一陣子都沒解出聲音：多半是 AC3 / DTS 音軌
  setTimeout(() => {
    if (video.isConnected && video.currentTime > 3 && video.webkitAudioDecodedByteCount === 0 && !hint.textContent)
      hint.textContent = '沒有聲音？這個影片的音軌格式（可能是 AC3 / DTS）內建播放器不支援，請改用外部播放器。'
  }, 12000)

  if (playable && st.files.length) loadSubtitles(video, id, st.files, index, (n) => (hint.textContent = `已載入 ${n} 個外掛字幕（右下角 ⋮ 可以切換）`))

  // 下載狀態
  const STATE = { meta: '取得種子資訊中', downloading: '下載中', paused: '已暫停', done: '已下載完成', seeding: '已下載完成（做種中）', error: '錯誤' }
  const tick = async () => {
    const s = await window.hana.stream.status(id, index).catch(() => null)
    if (!s || !page.isConnected) return
    st = { ...st, ...s }
    const pct = s.length ? Math.min(100, (s.done / s.length) * 100) : 0
    dlbar.style.width = pct.toFixed(1) + '%'
    const parts = [STATE[s.state] || s.state]
    if (s.length) parts.push(`${fmtBytes(s.done)} / ${fmtBytes(s.length)}（${pct.toFixed(1)}%）`)
    if (s.state === 'downloading' || s.state === 'meta') parts.push(`↓ ${fmtSpeed(s.speed)}`, `${s.peers} 個節點`)
    if (s.state === 'error') parts.push(s.error)
    info.textContent = parts.join(' · ')
    bufText.textContent = s.state === 'meta' ? '取得種子資訊…' : pct >= 100 ? '載入中…' : `緩衝中… ↓ ${fmtSpeed(s.speed)} · ${s.peers} 個節點`
    keepBtn.style.display = s.stream && pct < 100 ? '' : 'none'
    page.querySelector('.buf-alt').style.display = s.slow || stuckFor() > 20 ? '' : 'none'
    // 從選集來的：開了 40 秒還播不起來、速度又很慢，自動換下一個版本
    // 一個節點都連不到的 20 秒就換
    const dead = stuckFor() > 20 && !s.peers
    if (inEpisode() && !switching && !video.currentTime && (dead || stuckFor() > 40) && (s.speed || 0) < 60 * 1024 && s.state !== 'done') incompatible(dead ? '這個版本連不到任何做種的人' : '這個版本太慢了（幾乎沒人做種）')
  }
  tick()
  const timer = setInterval(tick, 1000)

  // 鍵盤
  const onKey = (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector('.modal-backdrop')) return
    const k = e.key
    if (k === ' ' || k === 'k') video.paused ? video.play() : video.pause()
    else if (k === 'ArrowLeft') video.currentTime = Math.max(0, video.currentTime - 5)
    else if (k === 'ArrowRight') video.currentTime = Math.min(video.duration || 1e9, video.currentTime + 5)
    else if (k === 'ArrowUp') video.volume = Math.min(1, video.volume + 0.1)
    else if (k === 'ArrowDown') video.volume = Math.max(0, video.volume - 0.1)
    else if (k === 'f' || k === 'F') document.fullscreenElement ? document.exitFullscreen() : wrap.requestFullscreen()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  document.addEventListener('keydown', onKey, true)
  video.addEventListener('dblclick', () => (document.fullscreenElement ? document.exitFullscreen() : wrap.requestFullscreen()))

  pageCleanup = (nextHash) => {
    clearInterval(timer)
    clearInterval(countdown)
    unsubEmbedded?.()
    document.removeEventListener('keydown', onKey, true)
    saveProgress()
    video.pause()
    video.removeAttribute('src')
    video.load()
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    // 換同一個任務的其他集：不問
    if (nextHash.startsWith('#/play?') && new URLSearchParams(nextHash.split('?')[1]).get('id') === id) return
    // 格式不支援而換掉的版本：沒用了，直接刪
    if (discard && st.stream) return window.hana.dl.remove(id, true)
    if (st.stream) afterStream(id, st)
  }
}

/** 邊下邊播建立的任務，看完要保留還是刪掉 */
async function afterStream(id, st) {
  const pref = window.store.settings().streamKeep || 'ask'
  if (pref === 'keep') return window.hana.stream.keep(id)
  if (pref === 'delete') return window.hana.dl.remove(id, true)
  const pct = st.length ? Math.min(100, (st.done / st.length) * 100) : 0
  const box = h(`<div><h3>要保留剛剛看的影片嗎？</h3>
    <p class="muted">${esc(baseName(st.name))}<br>已下載 ${pct.toFixed(0)}%</p>
    <label class="check-row"><input type="checkbox" class="remember"> 記住我的選擇（可以在設定改）</label>
    <div class="modal-actions"><button class="del danger">刪除</button><button class="primary keep">保留並下載完</button></div></div>`)
  const m = modal(box)
  const done = (choice) => {
    if (box.querySelector('.remember').checked) window.store.setSettings({ streamKeep: choice })
    if (choice === 'keep') window.hana.stream.keep(id)
    else window.hana.dl.remove(id, true)
    m.close()
  }
  box.querySelector('.keep').onclick = () => done('keep')
  box.querySelector('.del').onclick = () => done('delete')
}

/** 首頁的「繼續觀看」 */
function continueWatching(container, jobs) {
  const all = window.store.get('watch', {})
  const ids = new Set(jobs.map((j) => j.id))
  const items = Object.values(all)
    .filter((w) => ids.has(w.id) && w.d && w.t < w.d - 30)
    .sort((a, b) => b.at - a.at)
    .slice(0, 12)
  if (!items.length) return false
  for (const w of items) {
    const label = w.animeName ? `${w.animeName}${w.ep != null ? ` 第 ${w.ep} 集` : ''}` : w.name
    const el = h(`<button class="cw-card"><span class="cw-name" title="${esc(w.name)}">${esc(label)}</span><span class="muted cw-sub">${fmtTime(w.t)} / ${fmtTime(w.d)}</span><i class="ep-prog"><b style="width:${Math.min(100, (w.t / w.d) * 100).toFixed(0)}%"></b></i></button>`)
    el.onclick = () => go(playHash(w.id, w.f, w.anime ? { anime: w.anime, ep: w.ep } : null))
    container.appendChild(el)
  }
  return true
}
