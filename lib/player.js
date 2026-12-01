// 外部播放器：設定裡指定的優先，沒有就找電腦上常見的（PotPlayer、mpv、VLC、MPC-HC/BE）
const fs = require('original-fs')
const path = require('path')
const { spawn, execFileSync } = require('child_process')

const PF = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean)
const CANDIDATES = [
  ['PotPlayer', 'DAUM\\PotPlayer\\PotPlayerMini64.exe'],
  ['PotPlayer', 'DAUM\\PotPlayer\\PotPlayerMini.exe'],
  ['PotPlayer', 'PotPlayer\\PotPlayerMini64.exe'],
  ['mpv', 'mpv\\mpv.exe'],
  ['VLC', 'VideoLAN\\VLC\\vlc.exe'],
  ['MPC-BE', 'MPC-BE x64\\mpc-be64.exe'],
  ['MPC-HC', 'MPC-HC\\mpc-hc64.exe'],
  ['MPC-HC', 'K-Lite Codec Pack\\MPC-HC64\\mpc-hc64.exe'],
]

let cache = null
function detect() {
  if (cache) return cache
  const found = []
  for (const [name, rel] of CANDIDATES) {
    for (const base of PF) {
      const p = path.join(base, rel)
      if (fs.existsSync(p) && !found.some((f) => f.path === p)) found.push({ name, path: p })
    }
  }
  // PATH 裡的 mpv（scoop 等裝法）
  try {
    const p = execFileSync('where.exe', ['mpv'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim()
    if (p && !found.some((f) => f.path === p)) found.push({ name: 'mpv', path: p })
  } catch {}
  cache = found
  return found
}

/** 用外部播放器開網址（本機播放伺服器）或檔案；回傳用了哪個播放器 */
function open(target, custom) {
  const exe = custom && fs.existsSync(custom) ? { name: path.basename(custom, '.exe'), path: custom } : detect()[0]
  if (!exe) return null
  spawn(exe.path, [target], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
  return exe.name
}

module.exports = { detect, open }
