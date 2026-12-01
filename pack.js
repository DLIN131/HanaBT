// 打包 Windows 版：node pack.js [輸出資料夾]
// 輸出資料夾裡的 data/（使用者的追番、下載任務）打包前先搬開，打包完放回去
const { packager } = require('@electron/packager')
const path = require('path')
const fs = require('fs')

const out = process.argv[2] || 'dist'
const version = process.env.APP_VERSION || require('./package.json').version
const appDir = path.join(out, 'HanaBT-win32-x64')
const keep = path.join(out, '.HanaBT-data-keep')

// 使用者可能正開著這份（dist 裡的 HanaBT.exe）：覆蓋會失敗，還可能刪掉一半，直接停止
if (process.platform === 'win32' && fs.existsSync(path.join(appDir, 'HanaBT.exe'))) {
  const exe = path.resolve(appDir, 'HanaBT.exe').replace(/'/g, "''")
  let running = ''
  try {
    running = require('child_process')
      .execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process HanaBT -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${exe}' } | Measure-Object).Count`], { encoding: 'utf8', windowsHide: true })
      .trim()
  } catch {}
  if (Number(running) > 0) {
    console.error(`${appDir} 裡的 HanaBT 正在執行，先關掉再打包（或指定別的輸出資料夾）`)
    process.exit(1)
  }
}
if (fs.existsSync(path.join(appDir, 'data'))) {
  fs.rmSync(keep, { recursive: true, force: true })
  fs.renameSync(path.join(appDir, 'data'), keep)
}

packager({
  dir: __dirname,
  name: 'HanaBT',
  platform: 'win32',
  arch: 'x64',
  out,
  overwrite: true,
  // 原生模組（.node / .dll）不能放在 asar 裡
  asar: { unpack: '**/{*.node,*.dll}' },
  icon: path.join(__dirname, 'src', 'icon.ico'),
  appVersion: version,
  // app.getVersion() 讀的是程式裡 package.json 的 version，appVersion 只改 exe 的檔案資訊；
  // 不改的話每個版本都自稱 1.0.0，程式內更新會一直提示同一版
  afterCopy: [
    (buildPath, _electronVersion, _platform, _arch, done) => {
      try {
        const p = path.join(buildPath, 'package.json')
        const pkg = JSON.parse(fs.readFileSync(p, 'utf8'))
        pkg.version = version
        fs.writeFileSync(p, JSON.stringify(pkg, null, 2))
        done()
      } catch (e) {
        done(e)
      }
    },
  ],
  win32metadata: { CompanyName: 'HanaBT', FileDescription: 'HanaBT 動畫 BT 下載', ProductName: 'HanaBT' },
  ignore: [/^\/\.github($|\/)/, /^\/out($|\/)/, /^\/dist($|\/)/,/^\/data($|\/)/, /^\/tools($|\/)/, /^\/pack\.js$/, /^\/\.gitignore$/, /^\/README\.md$/, /^\/project\.context\.md$/],
})
  .then(([appPath]) => {
    fs.writeFileSync(path.join(appPath, 'version.txt'), version)
    console.log(`打包完成：${appPath}（v${version}）`)
  })
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => {
    if (fs.existsSync(keep)) {
      fs.mkdirSync(appDir, { recursive: true })
      fs.renameSync(keep, path.join(appDir, 'data'))
    }
  })
