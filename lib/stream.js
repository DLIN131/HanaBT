// 邊下邊播：本機 HTTP 伺服器（只聽 127.0.0.1），影片播放器用 Range 讀檔。
// 沒下載完的部分由 WebTorrent 的 file.createReadStream 讀（會把需要的區塊排到最優先）；
// 已經下載完、或任務停止了但檔案完整的，直接從硬碟讀。
const http = require('http')
const crypto = require('crypto')
const fs = require('original-fs')
const path = require('path')

const token = crypto.randomBytes(12).toString('hex')
let server = null
let port = 0
let resolveFile = null // (jobId, index) => Promise<{ length, name, open(start, end) => Readable }>
const live = new Map() // jobId → Set<res>

const TYPES = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', mkv: 'video/webm', webm: 'video/webm',
  ts: 'video/mp2t', avi: 'video/x-msvideo', flv: 'video/x-flv', wmv: 'video/x-ms-wmv', rmvb: 'application/vnd.rn-realmedia-vbr',
  ass: 'text/plain; charset=utf-8', ssa: 'text/plain; charset=utf-8', srt: 'text/plain; charset=utf-8', vtt: 'text/vtt; charset=utf-8',
  mp3: 'audio/mpeg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', mka: 'audio/webm',
}

function contentType(name) {
  return TYPES[(path.extname(name).slice(1) || '').toLowerCase()] || 'application/octet-stream'
}

function track(jobId, res) {
  if (!live.has(jobId)) live.set(jobId, new Set())
  live.get(jobId).add(res)
  res.on('close', () => live.get(jobId)?.delete(res))
}

/** 任務停止時把正在讀的連線斷掉：播放器會重新要一次，改從硬碟或重新開始的任務讀 */
function closeJob(jobId) {
  for (const res of live.get(jobId) || []) res.destroy()
  live.delete(jobId)
}

function isStreaming(jobId) {
  return (live.get(jobId)?.size || 0) > 0
}

async function handle(req, res) {
  const m = /^\/([0-9a-f]+)\/([^/]+)\/(\d+)(?:\/|$)/.exec(req.url)
  if (!m || m[1] !== token) {
    res.writeHead(404).end()
    return
  }
  const jobId = decodeURIComponent(m[2])
  const index = Number(m[3])
  let file
  try {
    file = await resolveFile(jobId, index)
  } catch (e) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }).end(e.message)
    return
  }
  const total = file.length
  const headers = {
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType(file.name),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  }
  let start = 0
  let end = total - 1
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '')
  if (range) {
    if (range[1] === '' && range[2] !== '') {
      start = Math.max(0, total - Number(range[2]))
    } else {
      start = Number(range[1]) || 0
      if (range[2] !== '') end = Math.min(total - 1, Number(range[2]))
    }
    if (start >= total || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end()
      return
    }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': end - start + 1 })
  } else {
    res.writeHead(200, { ...headers, 'Content-Length': total })
  }
  if (req.method === 'HEAD') return res.end()
  track(jobId, res)
  let stream
  try {
    stream = file.open(start, end)
  } catch (e) {
    res.destroy(e)
    return
  }
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  if (/\.mkv$/i.test(file.name)) tapSubtitles(jobId, index, start, stream)
  stream.pipe(res)
}

// ================= MKV 內封字幕 =================
// 播放器讀影片的同時，把同一份資料餵給字幕解析器（matroska-subtitles），抽出的字幕即時送給播放頁。
// 從檔頭開始讀的那條連線會拿到字幕軌資訊；之後拖動進度產生的新連線沿用它，從遇到的第一個 cluster 開始解析。
let SubtitleStream = null
let SubtitleParser = null
let onSubtitle = () => {}
const subs = new Map() // `${jobId}:${index}` → { meta, tracks, cues: Map(key → cue), full }

function subState(jobId, index) {
  const k = `${jobId}:${index}`
  if (!subs.has(k)) subs.set(k, { meta: null, tracks: null, cues: new Map(), full: false })
  return subs.get(k)
}

function cleanAss(text) {
  // 特效、定位、卡拉 OK、繪圖：內建播放器畫不出來，拿掉
  if (/\\p[1-9]|\\k[fo]?\d|\\move\(|\\pos\(/i.test(text)) return ''
  return text.replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').replace(/\\h/g, ' ').trim()
}

function attachParser(jobId, index, parser) {
  const st = subState(jobId, index)
  parser.on('error', () => {})
  parser.once('tracks', (tracks) => {
    st.meta = { subtitleTracks: parser.subtitleTracks, timecodeScale: parser.timecodeScale }
    st.tracks = tracks.map((t) => ({ number: t.number, language: t.language || '', name: t.name || '', type: t.type }))
    onSubtitle(jobId, index, { tracks: st.tracks })
  })
  parser.on('subtitle', (sub, track) => {
    const text = cleanAss(String(sub.text || ''))
    if (!text) return
    const key = `${track}:${sub.time}:${text}`
    if (st.cues.has(key)) return
    const cue = { track, start: sub.time / 1000, end: (sub.time + (sub.duration || 2000)) / 1000, text }
    st.cues.set(key, cue)
    onSubtitle(jobId, index, { cue })
  })
}

function tapSubtitles(jobId, index, start, source) {
  try {
    if (!SubtitleStream) ({ SubtitleStream, SubtitleParser } = require('matroska-subtitles'))
    const st = subState(jobId, index)
    if (st.full) return
    let parser
    if (start === 0) parser = new SubtitleStream()
    else if (st.meta) {
      parser = new SubtitleStream()
      parser.subtitleTracks = st.meta.subtitleTracks
      parser.timecodeScale = st.meta.timecodeScale
      parser.unstable = true
    } else return
    attachParser(jobId, index, parser)
    parser.resume() // 只要它解析，輸出的資料丟掉
    let broken = false
    source.on('data', (chunk) => {
      if (broken) return
      try {
        parser.write(chunk)
      } catch {
        broken = true
      }
    })
    source.on('close', () => {
      try {
        parser.end()
      } catch {}
    })
  } catch {}
}

/** 已經完整的 MKV：直接從硬碟把整個檔案的字幕一次讀完 */
function parseFullFile(jobId, index, full) {
  const st = subState(jobId, index)
  if (st.full || st.parsing) return
  st.parsing = true
  try {
    if (!SubtitleParser) ({ SubtitleStream, SubtitleParser } = require('matroska-subtitles'))
    const parser = new SubtitleParser()
    attachParser(jobId, index, parser)
    parser.on('finish', () => {
      st.full = true
      onSubtitle(jobId, index, { complete: true })
    })
    fs.createReadStream(full).on('error', () => {}).pipe(parser)
  } catch {}
}

/** 播放頁打開時：目前已經抓到的字幕軌和字幕 */
function subtitles(jobId, index) {
  const st = subs.get(`${jobId}:${index}`)
  if (!st) return { tracks: null, cues: [] }
  return { tracks: st.tracks, cues: [...st.cues.values()], complete: st.full }
}

function onSubtitles(fn) {
  onSubtitle = fn
}

function start(fileResolver) {
  resolveFile = fileResolver
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      handle(req, res).catch(() => res.destroy())
    })
    server.keepAliveTimeout = 5000
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port
      resolve(port)
    })
  })
}

function url(jobId, index, name = '') {
  // 結尾帶檔名：外部播放器（PotPlayer、mpv）會用它當標題、猜格式
  return `http://127.0.0.1:${port}/${token}/${encodeURIComponent(jobId)}/${index}/${encodeURIComponent(name.split(/[\\/]/).pop() || 'video')}`
}

/** 從硬碟讀已經完整的檔案 */
function diskFile(full, length, name) {
  return { length, name, open: (s, e) => fs.createReadStream(full, { start: s, end: e }) }
}

function stop() {
  if (server) server.close()
  for (const id of [...live.keys()]) closeJob(id)
}

module.exports = { start, url, closeJob, isStreaming, diskFile, stop, subtitles, onSubtitles, parseFullFile }
