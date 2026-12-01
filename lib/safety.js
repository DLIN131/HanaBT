// 危險檔案判斷（頁面那邊 src/player.js 有同一份規則，改的話兩邊一起改）
// 執行檔、腳本、捷徑：動畫資源本來就不該有，最常見的中毒方式就是把這些偽裝成影片
const DANGER_RE = /\.(exe|scr|bat|cmd|com|pif|lnk|msi|msp|msc|vbs|vbe|js|jse|wsf|wsh|ps1|psm1|hta|cpl|jar|reg|dll|sys|scf|url|application|gadget|appx|msix|appref-ms)$/i
// 「影片.mp4.exe」「影片.mp4    .scr」這種雙副檔名偽裝
const DISGUISE_RE = /\.(mp4|mkv|avi|wmv|rmvb|mov|flv|ts|mp3|flac|jpg|jpeg|png|gif|pdf|txt|ass|srt|doc|docx)[\s._-]*\.(exe|scr|bat|cmd|com|pif|lnk|msi|vbs|js|hta|jar)$/i

function isDangerous(name) {
  return DANGER_RE.test(String(name || '').trim())
}
function isDisguised(name) {
  return DISGUISE_RE.test(String(name || '').trim())
}

module.exports = { isDangerous, isDisguised }
