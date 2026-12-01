// 下載完成後用 Windows Defender 掃描（MpCmdRun，Windows 內建，不用系統管理員）。
// 結束代碼：0 = 沒有威脅；2 = 發現威脅（Defender 會照它的設定隔離 / 刪除）；其他 = 掃不了（停用、裝了別的防毒…）
const fs = require('original-fs')
const path = require('path')
const { execFile } = require('child_process')

function mpCmdRun() {
  const candidates = [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe')]
  // 新版 Defender 的平台資料夾（ProgramData\Microsoft\Windows Defender\Platform\<版本>）
  try {
    const base = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform')
    const vers = fs.readdirSync(base).sort().reverse()
    for (const v of vers) candidates.push(path.join(base, v, 'MpCmdRun.exe'))
  } catch {}
  return candidates.find((p) => fs.existsSync(p)) || ''
}

/** 掃描一個檔案或資料夾；回傳 { state: 'clean' | 'threat' | 'skipped', detail } */
function scan(target) {
  const exe = process.env.HANABT_SCAN_CMD || mpCmdRun()
  if (!exe) return Promise.resolve({ state: 'skipped', detail: '找不到 Windows Defender' })
  if (!fs.existsSync(target)) return Promise.resolve({ state: 'skipped', detail: '檔案不存在' })
  return new Promise((resolve) => {
    execFile(exe, ['-Scan', '-ScanType', '3', '-File', target], { windowsHide: true, timeout: 30 * 60e3, encoding: 'utf8' }, (err, stdout) => {
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0
      const out = String(stdout || '').trim()
      if (code === 0) resolve({ state: 'clean', detail: '' })
      else if (code === 2) {
        const threats = out
          .split(/\r?\n/)
          .filter((l) => /threat|威脅/i.test(l))
          .slice(0, 5)
          .join('\n')
        resolve({ state: 'threat', detail: threats || out.slice(-400) })
      } else resolve({ state: 'skipped', detail: `Windows Defender 沒辦法掃描（代碼 ${code}，可能停用了或裝了其他防毒軟體）` })
    })
  })
}

module.exports = { scan, mpCmdRun }
