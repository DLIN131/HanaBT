// 下載加速與安全的頁面部分：做種數提示、危險檔案判斷、「換其他版本」
// 在 app.js 之前載入；用到的 h / esc / ic / modal / resRow 等是 app.js 的全域函式（呼叫時才用到）

// 跟 lib/safety.js 同一份規則（改的話兩邊一起改）
const DANGER_RE = /\.(exe|scr|bat|cmd|com|pif|lnk|msi|msp|msc|vbs|vbe|js|jse|wsf|wsh|ps1|psm1|hta|cpl|jar|reg|dll|sys|scf|url|application|gadget|appx|msix|appref-ms)$/i
const DISGUISE_RE = /\.(mp4|mkv|avi|wmv|rmvb|mov|flv|ts|mp3|flac|jpg|jpeg|png|gif|pdf|txt|ass|srt|doc|docx)[\s._-]*\.(exe|scr|bat|cmd|com|pif|lnk|msi|vbs|js|hta|jar)$/i
const ARCHIVE_RE = /\.(zip|rar|7z|iso|img|vhdx?|cab|tar|gz)$/i

function isDangerousName(p) {
  return DANGER_RE.test(String(p || '').trim())
}
function isDisguisedName(p) {
  return DISGUISE_RE.test(String(p || '').trim())
}
function isArchiveName(p) {
  return ARCHIVE_RE.test(String(p || '').trim())
}

/** 檔案清單的安全檢查：回傳 { level: 'ok' | 'caution' | 'danger' | 'disguise', html } */
function safetyReport(paths, sort) {
  const names = paths.map((p) => String(p).split(/[\\/]/).pop())
  const disguised = names.filter(isDisguisedName)
  const danger = names.filter(isDangerousName)
  const archives = names.filter(isArchiveName)
  const isGame = SORT_INFO[sort]?.parent === 9
  if (disguised.length)
    return { level: 'disguise', html: `<b>⚠ 疑似偽裝成影片的病毒</b>：${disguised.slice(0, 3).map(esc).join('、')}<br>這種「影片名.mp4.exe」是最常見的中毒手法，<b>不建議下載</b>。` }
  if (danger.length)
    return {
      level: 'danger',
      html: `<b>⚠ 含有執行檔或腳本（${danger.length} 個）</b>：${danger.slice(0, 3).map(esc).join('、')}${danger.length > 3 ? '…' : ''}<br>${isGame ? '遊戲本來就有執行檔，但破解版很常夾帶病毒，只下載信得過的發佈者。' : '動畫、影片資源不應該有執行檔，已經幫你取消勾選。'}`,
    }
  if (archives.length && !isGame)
    return { level: 'caution', html: `含有壓縮檔 / 映像檔（${archives.slice(0, 2).map(esc).join('、')}）：解壓縮後如果裡面有 .exe、.scr、.bat 之類的檔案，不要執行。` }
  return { level: 'ok', html: '' }
}

/** dmhy 的日期字串（台北時間）距今幾分鐘 */
function minutesAgo(date) {
  const m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})/.exec(date || '')
  if (!m) return Infinity
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5])
  return (Date.now() - t) / 60000
}

/**
 * 列表上的做種提示。網站的數字只算它自己的 tracker，實際透過 DHT 等找到的人常常多很多
 * （實測網站寫 0 人做種的 ANi 新集，446 MB 一下就下載完），所以只在放了一天以上還是 0 時提醒「可能」很慢，
 * 真正慢不慢以下載時量到的速度為準（下載清單會提示換版本）。
 */
function seedHint(it) {
  if (it.seeds || it.leech || it.complete > 50) return ''
  if (minutesAgo(it.date) < 24 * 60) return ''
  return '<span class="seed-hint none" title="網站統計沒有人做種、也沒人在下載（網站只算自己的 tracker，實際可能有）。如果下載很慢，可以找同一集的其他版本">可能沒人做種</span>'
}

// ================= 換其他版本 =================
/** 從資源標題猜作品名和集數，例如「[ANi] Magical Explorer / 魔法★探險家 - 09 [1080P]…」→ 魔法★探險家、9 */
function episodeInfo(title) {
  const t = String(title || '')
  const pats = [
    /\s[-–]\s*(\d{1,3})(?:\.5)?(?:v\d)?(?=\s|\[|【|\(|（|$)/,
    /第\s*(\d{1,3})\s*[話话集回]/,
    /\[(\d{1,3})(?:v\d)?(?:\s*END)?\]/i,
    /【(\d{1,3})(?:v\d)?】/,
    /\bEP?\.?\s?(\d{1,3})\b/i,
  ]
  let ep = null
  let at = -1
  for (const re of pats) {
    const m = re.exec(t)
    if (m) {
      ep = Number(m[1])
      at = m.index
      break
    }
  }
  let head = at > 0 ? t.slice(0, at) : t
  // 去掉開頭的字幕組標籤和各種 [] 【】 標籤
  let rest = head.replace(/\[[^\]]*\]|【[^】]*】|\([^)]*\)|（[^）]*）|★[^★]*★/g, ' ').trim()
  // 「【喵萌奶茶屋】[葬送的芙莉蓮 / Sousou no Frieren][29]」這種作品名也在括號裡：
  // 從括號裡挑第一個不是字幕組（第一個括號）、也不是畫質／語言／分類標籤的
  if (!rest) {
    const TAG = /^(?:国漫|國漫|新番|\d+月新番|.*字幕.*|.*[组組社]$|.*Raws?|.*sub|BIG5|GB|CHT|CHS|JPTC|JPSC|MP4|MKV|AVC|HEVC|x26[45]|\d{3,4}[pP]|4K|WEB-?DL|WebRip|BDRip|合集|全集|简繁.*|簡繁.*|繁.*|简.*|\d{4}|\d+\s*-\s*\d+|\d+)$/i
    const groups = [...head.matchAll(/\[([^\]]*)\]|【([^】]*)】/g)].map((m) => (m[1] ?? m[2]).trim())
    rest = groups.slice(1).find((g) => g && !TAG.test(g)) || groups.find((g) => /[㐀-鿿]/.test(g) && !TAG.test(g)) || ''
  }
  const parts = rest.split(/\s[/|／]\s|\s*[/／]\s*/).map((s) => s.trim()).filter(Boolean)
  const cjk = parts.find((p) => /[぀-ヿ㐀-鿿]/.test(p))
  let name = cleanName(cjk || parts[0] || '')
  if (name.length > 16) name = name.split(' ').slice(0, 3).join(' ')
  return { name, ep }
}

/**
 * 作品頁依集數分組用：回傳集數（數字）、'batch'（合集，例如 [01-12]、全集、BDBOX）或 null（抓不到，例如劇場版）
 */
function episodeKey(title) {
  const t = String(title || '')
  if (/(?:\[|【|\s|第|^)\d{1,3}\s*[-~～]\s*\d{1,3}(?:\s*[話话集])?(?:\s*(?:Fin|END))?(?:\]|】|\s|$)/i.test(t)) return 'batch'
  if (/合集|全集|Batch|BD-?BOX|Complete|全\s*\d+\s*[話话集]/i.test(t)) return 'batch'
  const ep = episodeInfo(t).ep
  if (ep != null) return ep
  // 沒有集數、但標了 Fin / BD：通常是整季的 BD 合集（VCB-Studio 之類）
  if (/\[Fin\]|\bFin\b|BDRip|BD\s?Rip|Blu-?ray|\bBD\b/i.test(t)) return 'batch'
  return null
}

function sameEpisode(title, ep) {
  if (ep == null) return true
  const n = String(ep)
  const re = new RegExp(`(?:\\s[-–]\\s*|第\\s*|\\[|【|\\bEP?\\.?\\s?|\\s)0*${n}(?:v\\d)?(?:\\s|\\]|】|[話话集回]|$)`, 'i')
  return re.test(title)
}

/** 打開「換其他版本」：搜同一部作品，只留同一集，做種多的排前面 */
async function findAlternatives(title, excludePath) {
  const info = episodeInfo(title)
  const box = h(`<div class="alt-dialog">
    <h3>換其他版本</h3>
    <p class="muted">同一集、其他字幕組或畫質的版本，<b>做種多的下載比較快</b>。</p>
    <div class="kw-row"><input class="kw-input alt-kw" spellcheck="false"><span class="muted">第</span><input class="kw-input alt-ep" type="number" min="0" style="width:80px"><span class="muted">集</span><button class="small alt-go">${ic('search')}搜尋</button></div>
    <div class="alt-list"></div>
    <div class="modal-actions"><button class="cancel">關閉</button></div>
  </div>`)
  const m = modal(box, { wide: true })
  box.querySelector('.cancel').onclick = m.close
  const kw = box.querySelector('.alt-kw')
  const epIn = box.querySelector('.alt-ep')
  kw.value = info.name
  epIn.value = info.ep ?? ''
  const list = box.querySelector('.alt-list')
  const run = async () => {
    const k = kw.value.trim()
    const ep = epIn.value === '' ? null : Number(epIn.value)
    if (!k) return
    list.replaceChildren(loading('搜尋中…'))
    try {
      // 搜兩頁（160 筆）通常就夠找到同一集的各個版本
      const pages = await Promise.all([1, 2].map((page) => window.site.fetchList({ keyword: k, page }).catch(() => ({ items: [] }))))
      const items = pages
        .flatMap((p) => p.items)
        .filter((it) => it.path !== excludePath && sameEpisode(it.title, ep))
        .sort((a, b) => b.seeds - a.seeds || b.complete - a.complete)
        .slice(0, 20)
      list.replaceChildren()
      if (!items.length) {
        list.appendChild(h('<div class="center muted">找不到同一集的其他版本，試試把關鍵字改短一點，或清掉集數</div>'))
        return
      }
      for (const it of items) {
        const row = resRow(it)
        // 從這裡下載 / 線上看時先關掉這個視窗
        row.querySelectorAll('.dl-btn, .play-btn').forEach((b) => b.addEventListener('click', m.close))
        row.querySelector('.res-title').addEventListener('click', m.close)
        list.appendChild(row)
      }
    } catch (e) {
      list.replaceChildren(errorBox(errMsg(e)))
    }
  }
  box.querySelector('.alt-go').onclick = run
  kw.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') run()
  })
  epIn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') run()
  })
  run()
}
