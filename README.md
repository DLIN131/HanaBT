# HanaBT

動漫花園資源網（share.dmhy.org）的 Windows 桌面版（也能搜 nyaa.si）：分類瀏覽、新番時間表、搜尋、追番，內建 BT 下載。

## 下載

[HanaBT-Windows.zip（最新版）](https://github.com/DLIN131/HanaBT/releases/latest/download/HanaBT-Windows.zip)

解壓縮後執行 `HanaBT.exe`。之後有新版本時程式會提示，按「立即更新」就會自動下載、安裝並重新開啟。追番、下載任務等紀錄存在程式資料夾的 `data/`，更新不會動到。

## 功能

- 首頁：今日新番、最新資源
- 分類：動畫可依年份、季度（1/4/7/10 月）、TV / 劇場版 / OVA / WEB 瀏覽作品；其他分類（漫畫、音樂、日劇、RAW、遊戲、特攝…）與子分類可選字幕組
- 新番時間表（資料來自 bangumi.tv），點作品自動搜尋資源並依集數分組，可依字幕組、畫質、字幕語言、單集 / 合集篩選
- 搜尋（關鍵字建議、搜尋紀錄、分類、排序）、追番（有新資源會標示）
- 線上看：邊下載邊播放，拖動進度會優先下載那一段；支援 MKV 內封字幕、外掛字幕、續播，也可以交給外部播放器
- 下載加速：每天更新公開 tracker、固定連線埠；向公開 tracker 查**實際做種人數**（網站的數字常常是 0）；下載很慢時建議同一集做種多的其他版本
- 老番：同時搜尋 nyaa.si（老番、BD 合集多），播出超過一年的作品自動加搜日文 / 英文名稱、推薦做種多的合集
- 安全：執行檔等危險檔案標紅、預設不勾選，「開啟檔案」不會執行程式，下載完成用 Windows Defender 掃描
- 內建 BT 下載：選擇檔案、暫停 / 繼續、做種、速度限制、完成通知；也可以交給外部 BT 程式或複製磁力連結

## 開發

```
npm install
npm start          # 開發模式
node pack.js       # 打包到 dist/HanaBT-win32-x64
```

推到 main 會由 GitHub Actions 打包並發佈 `v1.0.<執行編號>`，commit 訊息就是更新說明。技術細節見 [project.context.md](project.context.md)。
