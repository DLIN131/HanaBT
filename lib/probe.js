// 讀 MKV 檔頭的軌道資訊（影像 / 聲音 / 字幕的格式、語言），自己解析 EBML，不用額外套件。
// 播放前用來判斷內建播放器能不能播（例如舊番常見的 H.264 10bit、AC3 / DTS 音軌），能播的音軌裡優先選日語。
const MAX_READ = 2 * 1024 * 1024 // Tracks 通常在前幾 KB；讀到 2 MB 還沒有就放棄

const ID = {
  EBML: 0x1a45dfa3,
  Segment: 0x18538067,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackType: 0x83,
  CodecID: 0x86,
  CodecPrivate: 0x63a2,
  Language: 0x22b59c,
  LanguageIETF: 0x22b59d,
  Name: 0x536e,
  FlagDefault: 0x88,
  FlagForced: 0x55aa,
  Video: 0xe0,
  PixelWidth: 0xb0,
  PixelHeight: 0xba,
  Audio: 0xe1,
  Channels: 0x9f,
  Cluster: 0x1f43b675,
}

/** EBML 變長整數：回傳 { value, len }；keepMarker = ID（保留開頭的標記位元） */
function vint(buf, pos, keepMarker) {
  const first = buf[pos]
  if (first === undefined) return null
  let len = 1
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++
  if (len > 8 || pos + len > buf.length) return null
  let value = keepMarker ? first : first & (0xff >> len)
  let allOnes = value === (0xff >> len)
  for (let i = 1; i < len; i++) {
    value = value * 256 + buf[pos + i]
    if (buf[pos + i] !== 0xff) allOnes = false
  }
  return { value, len, unknown: !keepMarker && allOnes }
}

function readUInt(buf, s, e) {
  let v = 0
  for (let i = s; i < e; i++) v = v * 256 + buf[i]
  return v
}

/** 解析一段裡的子元素：回傳 [{ id, start, end }]；資料不夠就回傳 null */
function children(buf, start, end) {
  const out = []
  let p = start
  while (p < end) {
    const id = vint(buf, p, true)
    if (!id) return null
    const size = vint(buf, p + id.len, false)
    if (!size) return null
    const s = p + id.len + size.len
    const e = size.unknown ? end : s + size.value
    out.push({ id: id.value, start: s, end: e, unknown: size.unknown })
    if (e > buf.length && !size.unknown) return out.concat([{ incomplete: true }])
    p = e
  }
  return out
}

function parseTrack(buf, s, e) {
  const t = { number: 0, type: 0, codec: '', lang: 'eng', name: '', default: true, forced: false, priv: null }
  for (const c of children(buf, s, e) || []) {
    if (c.incomplete) break
    const str = () => buf.toString('utf8', c.start, c.end).replace(/\0+$/, '')
    if (c.id === ID.TrackNumber) t.number = readUInt(buf, c.start, c.end)
    else if (c.id === ID.TrackType) t.type = readUInt(buf, c.start, c.end)
    else if (c.id === ID.CodecID) t.codec = str()
    else if (c.id === ID.CodecPrivate) t.priv = buf.subarray(c.start, Math.min(c.end, c.start + 16)).toString('hex')
    else if (c.id === ID.Language) t.lang = str()
    else if (c.id === ID.LanguageIETF) t.langIETF = str()
    else if (c.id === ID.Name) t.name = str()
    else if (c.id === ID.FlagDefault) t.default = readUInt(buf, c.start, c.end) === 1
    else if (c.id === ID.FlagForced) t.forced = readUInt(buf, c.start, c.end) === 1
    else if (c.id === ID.Video) {
      for (const v of children(buf, c.start, c.end) || []) {
        if (v.id === ID.PixelWidth) t.width = readUInt(buf, v.start, v.end)
        if (v.id === ID.PixelHeight) t.height = readUInt(buf, v.start, v.end)
      }
    } else if (c.id === ID.Audio) {
      for (const a of children(buf, c.start, c.end) || []) if (a.id === ID.Channels) t.channels = readUInt(buf, a.start, a.end)
    }
  }
  return t
}

/** 從檔頭的 buffer 找 Tracks。回傳軌道陣列；資料還不夠回傳 null；不是 MKV / 找不到回傳 [] */
function parseTracks(buf) {
  const top = children(buf, 0, buf.length)
  if (!top || !top.length || top[0].id !== ID.EBML) return []
  const seg = top.find((x) => x.id === ID.Segment)
  if (!seg) return null
  const segEnd = Math.min(seg.unknown ? buf.length : seg.end, buf.length)
  let p = seg.start
  while (p < segEnd) {
    const id = vint(buf, p, true)
    if (!id) return null
    const size = vint(buf, p + id.len, false)
    if (!size) return null
    const s = p + id.len + size.len
    if (id.value === ID.Cluster) return [] // 影片資料開始了還沒看到 Tracks
    if (id.value === ID.Tracks) {
      if (s + size.value > buf.length) return null
      const list = []
      for (const c of children(buf, s, s + size.value) || []) if (c.id === ID.TrackEntry) list.push(parseTrack(buf, c.start, c.end))
      return list
    }
    if (size.unknown) return []
    p = s + size.value
  }
  return null
}

const TYPE = { 1: 'video', 2: 'audio', 17: 'subtitle' }

/**
 * 讀檔頭。src = manager.streamFile 的結果（{ length, open(start, end) }）。
 * 回傳 { tracks: [{ number, kind, codec, lang, name, default, priv, width, height, channels }] }，不是 MKV 回傳 { tracks: [] }
 */
function probe(src, name = '') {
  if (!/\.mkv$/i.test(name || src.name || '')) return Promise.resolve({ tracks: [] })
  return new Promise((resolve) => {
    const end = Math.min(src.length, MAX_READ) - 1
    const stream = src.open(0, end)
    const parts = []
    let got = 0
    let done = false
    const finish = (tracks) => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        stream.destroy()
      } catch {}
      resolve({ tracks: (tracks || []).map((t) => ({ ...t, kind: TYPE[t.type] || 'other' })) })
    }
    const timer = setTimeout(() => finish([]), 90e3)
    stream.on('data', (chunk) => {
      parts.push(chunk)
      got += chunk.length
      const r = parseTracks(Buffer.concat(parts, got))
      if (r) finish(r)
    })
    stream.on('end', () => finish(parseTracks(Buffer.concat(parts, got)) || []))
    stream.on('error', () => finish([]))
  })
}

module.exports = { probe, parseTracks }
