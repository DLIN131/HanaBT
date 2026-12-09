# HanaBT 專案脈絡

給之後接手的人（或 AI）看的技術細節與變更紀錄。改程式前先讀這份，改完補一筆變更紀錄。

## 是什麼

動漫花園資源網（share.dmhy.org）的 Windows 桌面版：分類瀏覽、新番時間表、搜尋、追番、資源詳情，內建 BT 下載。介面風格沿用 AniPlay 桌面版（側欄 + 卡片 + chips 篩選）。

## 技術選擇

- Electron 39（Node 22）+ WebTorrent 3.0.21：WebTorrent 3 要 Node ≥ 22，所以跟 GrabBox 一樣用 Electron 39。`lib/torrent.js` 直接從 GrabBox 複製（ESM 用 `await import('webtorrent')`）。
- 打包：`node pack.js [輸出資料夾]`（@electron/packager 18.4.4），`asar.unpack: **/{*.node,*.dll}`（node-datachannel、utp-native 原生模組）。輸出 `dist/HanaBT-win32-x64`，打包前會把裡面的 `data/` 搬開再放回。
- 沒有前端框架：`src/index.html` + `store.js`（紀錄）+ `site.js`（網站解析，包在 IIFE 裡，否則跟 app.js 的頂層 const 撞名）+ `app.js`（hash 路由與頁面）。`style.css` 是從 AniPlay 複製的基礎樣式，`hana.css` 是這個專案的元件。

## 網站結構（2026-12 實測，沒有 Cloudflare）

- 列表：`/topics/list/page/N`、`/topics/list/sort_id/2/page/N`、`/topics/list/team_id/816/page/N`；有關鍵字或同時指定分類 + 字幕組時用 `/topics/list/page/N?keyword=&sort_id=&team_id=&order=`（order：date-desc / date-asc / rel，只在有關鍵字時有效）。每頁 80 筆，有「下一頁」連結就還有。
- 搜尋語法：空白 = AND，`|` = OR；網站會自動對應簡繁（「葬送的芙莉莲」「葬送的芙莉蓮」結果一樣）。
- 列表表格 `#topic_list tbody tr` 九欄：日期（`<span style="display:none">2026/12/01 21:59</span>`）、分類 `a.sort-N`、標題（`.tag a` 字幕組 + `a[href*=/topics/view/]`）、磁力 `a.arrow-magnet`（base32 hash）+ `a.download-xl[data-magnet]`（hex hash）、大小、做種、下載、完成、發佈人。
- 詳情頁：`.topic-main h3` 標題、`.resource-info li`、`#a_magnet`、`#tabs-1 a[href*=dl.dmhy.org]`（.torrent，`//` 開頭）、`.file_list li`（`.bt_file_size`）、`.topic-nfo`（介紹 HTML，用 `sanitize` 白名單清過再顯示）、`.user-sidebar` 裡的發佈人 / 字幕組。
- `.torrent` 網址規則 `https://dl.dmhy.org/YYYY/MM/DD/<hex>.torrent`（日期 = 發佈日期），不用登入、不用 Referer。列表就能猜出網址；猜錯時讀詳情頁拿正確的；都不行才用磁力連結從 DHT 找（最多 2 分鐘）。
- 字幕組清單：`/topics/advanced-search?team_id=0&sort_id=0&orderby=` 的 `#AdvSearchTeam option`（快取 7 天在 data 裡）。
- 搜尋建議：`/topics/search-suggest/?q=` 回 JSON `[{search_keyword, search_count}]`。
- 網站首頁的「每週番組」（`sunarray.push(...)`）停在 2023 年沒更新，所以新番時間表改用 bangumi.tv 的 `https://api.bgm.tv/calendar`（weekday.id 1=週一…7=週日；封面 http 要換成 https）。

## 運作方式

- 網路請求都由主程序 `net.fetch` 代抓（`site:get`），只允許 share.dmhy.org / dl.dmhy.org / api.bgm.tv / nyaa.si；頁面用 DOMParser 解析。
- 作品頁（從時間表點進來）：用 `keywordCandidates` 從 bangumi 名稱猜關鍵字（完整名稱 → 去掉「第二季」之類 → 第一段 → 日文名），第一個有結果的存到 data 的 `kw`，使用者可以改。結果在本地用字幕組 / 畫質 / 字幕語言 / 單集合集篩選（`titleTags` 從標題猜）。
- 追番：`follows` 陣列（key = `bgm:<id>` 或 `kw:<關鍵字>`），`seen` = 看過的最新發佈時間，比它新的標「新」。
- 下載：`lib/manager.js` 管任務（data/tasks.json），每秒推 `dl:update`。狀態 meta / downloading / paused / done / seeding / error。完成後預設停止並刪掉沒勾選檔案被撐大的部分（`cleanupUnselected`），設定可改成繼續做種。關閉程式時存 bitfield，下次啟動接著下載。
- 資料位置：打包版在 exe 旁的 `data/`（hanabt-data.json、tasks.json、torrents/），開發時在專案的 `data/`。環境變數 `HANABT_DATA`、`HANABT_USERDATA` 可改位置，`HANABT_HIDDEN=1` 不顯示視窗（測試用）。
- 預設下載資料夾：使用者「下載」資料夾底下的 `HanaBT`。

## 作品頁依集數分組（v1.0.8 起）

- `episodeKey(title)`（src/assist.js）：先看範圍（[01-12]、01-13Fin）、合集 / 全集 / BDBOX → 'batch'；再用 `episodeInfo` 的集數；沒有集數但有 Fin / BDRip / BD → 'batch'；都沒有 → null（「其他」）。
- 整個作品都看不出集數（劇場版）就不分組，直接列表。顯示方式存在 data 的 `animeView`。
- 已知限制：有些字幕組用「總集數」（間諜家家第三季同時有 1–13 和 38–50），沒辦法自動對應，會分成兩段。

## 下載加速與安全（v1.0.7 起）

- **tracker**：`lib/trackers.js` 每天從 ngosang/trackerslist `trackers_best.txt`（jsDelivr，失敗改 GitHub Pages）更新，存 `data/trackers.json`；加上內建 8 個，最多 60 個。用同一個陣列當 WebTorrent 的 `tracker.announce`，更新時原地改內容，之後加入的種子就用新的（私有種子 WebTorrent 不會加）。
- **固定連線埠**：設定 `port` 第一次啟動隨機挑 20000–59999 存起來；DHT 用 port+1。啟動時先試 TCP+UDP 能不能綁，被佔用就退回隨機（設定頁會顯示）。改連線埠要重新啟動（`app:relaunch`）。WebTorrent 預設就有 UPnP / NAT-PMP、LSD、uTP、加密連線，maxConns 改成 100。使用者的防火牆已允許 dist 的 HanaBT.exe 連入。
- **慢速偵測**：manager 每秒記每個下載中任務的已下載量，下載中超過 60 秒、最近 30 秒平均 < 100 KB/s 就 `slow`。下載清單顯示黃色提示 +「找同一集的其他版本」，播放頁的緩衝畫面也有按鈕。
- **換版本**（`src/assist.js`）：`episodeInfo` 從標題抓作品名和集數（「- 09」「[09]」「第09話」「EP09」；作品名在括號裡的跳過第一個括號（字幕組）和畫質 / 語言標籤），搜兩頁、`sameEpisode` 過濾同一集、做種多的排前面。
- **網站的做種數不可靠**：只算它自己的 tracker。實測網站寫 0 人做種的 ANi 新集，446 MB 幾十秒就下載完。所以列表只在「放了一天以上、做種 / 下載 / 完成都是 0」時標「可能沒人做種」，選檔視窗寫「網站統計：…」。真正慢不慢看量到的速度。
- **危險檔案**：`lib/safety.js` 和 `src/assist.js` 同一份規則（改要兩邊一起改）：執行檔 / 腳本 / 捷徑（exe scr bat cmd com pif lnk msi vbs js ps1 hta jar reg dll…）、雙副檔名偽裝（.mp4.exe）、壓縮 / 映像檔（只提醒）。選檔時危險檔案標紅、預設不勾；資源頁檔案清單也標；遊戲分類的說明不同（遊戲本來就有 exe）。`dl:open` 的主要檔案優先挑影片，是危險檔案就只開所在資料夾、回 `blocked`（測試模式不開檔案總管）。
- **防毒掃描**：`lib/scan.js` 下載完成後跑 `MpCmdRun.exe -Scan -ScanType 3 -File <檔案或多檔案種子的資料夾>`（不用系統管理員）。0 = 安全、2 = 發現威脅（Defender 自己隔離）、其他 = 略過（停用 / 其他防毒）。結果存在任務的 `scan`，下載清單顯示；威脅時跳系統通知（不管通知設定）。設定可關。測試時不要用 EICAR（會跳 Defender 通知到畫面上），用 `tools/test-ui.js safety` 的假任務測畫面。
- 測試：`tools/test-ui.js <dir> safety`（標題解析、危險檔名、tracker 更新、假威脅任務、.exe 開啟被擋、遊戲資源警告、下載完成掃描）、`slow`（限速 20 KB/s 等慢速提示、開換版本）。

## 分類 → 動畫的「作品」分頁（v1.0.5 起）

- 選「動畫」（sort=2、沒選字幕組）預設顯示作品封面牆，可切回「最新資源」（`mode=list`）；子類「季度全集」和字幕組篩選只在資源列表。
- 資料：bangumi.tv `/v0/subjects?type=2&year=&month=&cat=`（cat：1 TV、2 OVA、3 劇場版、5 WEB、不帶 = 全部；month 給季度開始月 1/4/7/10，「全年」不帶）。一次 50 筆，全部抓完（上限 600、同時 3 個請求）在頁面排序：熱門 = collect+doing+wish+on_hold，評分（評分人數 < 20 的排後面），播出日期。快取 1 小時。不要用 `sort=rank`：沒排名的新番會被漏掉（10 月 TV 用 rank 只有 58 部，實際 82 部）。
- 呼叫 api.bgm.tv 時 User-Agent 用 `HanaBT/<版本> (repo 網址)`（bangumi 要求寫明程式）。
- 劇場版名稱「剧场版 XXX」搜資源前先去掉「剧场版 / 劇場版 / 电影 / 映画 / 总集篇」，不然第一段關鍵字就是「剧场版」會搜到別部。
- 網址參數：`#/browse?sort=2&y=2025&s=0&t=movie&o=score`（預設今年、本季、tv、熱門時省略）。

## 邊下邊播（v1.0.3 起）

- `lib/stream.js`：本機 HTTP 伺服器（127.0.0.1 隨機埠，網址帶隨機 token：`/<token>/<jobId>/<index>/<檔名>`），支援 Range。沒下載完的檔案用 WebTorrent `file.createReadStream({start,end})` 讀（FileIterator 會把目前位置的區塊設成 critical，拖動進度就優先下載那裡）；已完成的直接 `fs.createReadStream`。
- 任務停止（暫停、完成、刪除）時 `stream.closeJob` 把正在讀的連線斷掉；播放頁的 video `error`（不是格式錯誤時）會重新設 src 從原位置接上，所以「邊看邊下載完成」不會中斷（實測過）。
- `manager.addStream`：沒有同一個種子的任務就建一個 `stream: true` 的任務，只勾要看的影片 + 同名外掛字幕；已有任務就 `ensureSelected` 把檔案加進去（任務已完成的會改回下載中）。離開播放頁時依設定 `streamKeep`（ask / keep / delete）問要保留還是刪掉；換同任務的其他集不問。
- 播放頁 `src/player.js`（在 app.js 之前載入，用的是 app.js 的全域函式）：原生 `<video controls>`，鍵盤快捷鍵、續播（data 的 `watch`，key = infoHash:index，最多 300 筆）、首頁「繼續觀看」、合集選集、下載進度條、緩衝顯示。
- 格式：mp4/m4v/mkv/webm/mov 在程式內播；其他（avi、ts、rmvb…）只給外部播放器。HEVC 10bit MKV 在這台電腦可以硬體解碼。有畫面沒影像（videoWidth 0）或播了 12 秒都沒解出聲音（`webkitAudioDecodedByteCount`，多半是 AC3/DTS）會提示改用外部播放器。
- **MKV 內封字幕**：`matroska-subtitles` 的 SubtitleStream 接在播放伺服器的讀取上（`source.on('data')` 另外餵一份，不擋影片），從檔頭開始的連線拿字幕軌資訊（存 `subtitleTracks` / `timecodeScale`），之後拖動的連線用同樣的資訊、從第一個 cluster 開始解析（不用 `new SubtitleStream(prev)`：它會把前一個 end 掉，多條連線同時讀時會出錯）。字幕用 `stream:sub` 事件推到頁面，`video.addTextTrack` + `VTTCue`。檔案已完整時用 SubtitleParser 從硬碟一次讀完。ASS 特效（\pos、\move、\k、\p）整句略過，其餘去掉標籤只留文字。
- 外掛字幕（跟影片同名的 .ass/.ssa/.srt/.vtt）：一起勾選下載，頁面轉成 WebVTT（自動判斷 UTF-8/UTF-16/GBK/Big5），繁體優先。
- `lib/player.js` 外部播放器：設定指定的 exe，否則找 PotPlayer / mpv / VLC / MPC-BE / MPC-HC，把本機播放網址交給它（一樣能邊下邊播）。
- CSP 要允許 `media-src http://127.0.0.1:* blob:`、`connect-src http://127.0.0.1:*`。
- 測試：`TEST_COMPLETE=1 electron tools/test-ui.js <dir> "stream:<關鍵字>"` 會挑做種最多的一筆播放、拖到 60%、等下載完、從下載清單重播、刪掉。注意：Git Bash 裡中文參數後面再接參數，Electron 會直接 exit 127，所以 complete 用環境變數傳。

## 老番加速：實際做種數、nyaa.si、老番模式（v1.0.9 起）

- **實際做種數**：`lib/scrape.js` 向公開 tracker scrape（BEP 15 UDP：connect → scrape，一次最多 70 個 hash；外加 nyaa 的 HTTP tracker `/scrape`，自己寫的最小 bencode 解碼），10 個 tracker 同時查、各取最大值；一半以上回了再等 600 ms 就收工（約 1 秒，不用等最慢的 3 秒逾時）。結果快取 10 分鐘。全部 tracker 都沒回（沒網路 / UDP 被擋）不當成 0 人。IPC `net:scrape`。
- 頁面（`src/assist.js`）：`liveStats(items)` 查過的設 `it.scraped`、結果放 `it.live`；`seedsOf / leechOf / doneOf` 取網站數字和實際數字的最大值。一般列表先畫、查到再更新那幾列（`row._refresh`）；作品頁和換其他版本等查完再畫（才能依做種排序）。綠色粗體 = 實際人數。`seedHint`：查過的直接講「目前沒人做種」/「做種很少」（≤ 2）。設定 `liveSeeds` 可關。
- 實測（2026-12-03）：涼宮春日的動漫花園資源，網站寫 0～1 人做種，實際 4～13 人；分類列表 80 筆約 0.9 秒查完。
- **nyaa.si**（`src/site.js` 的 `fetchNyaa`）：讀 HTML 列表 `/?f=0&c=1_0&q=&s=seeders&o=desc&p=N`（RSS 不支援排序和分頁，固定 75 筆）。`table.torrent-list tbody tr`：標題 `a[href^="/view/"]`（排除 `.comments`）、`/download/N.torrent`、磁力、大小（GiB → GB）、`data-timestamp`、做種 / 下載 / 完成（nyaa 自己的 tracker 即時統計，可信，直接當 `live`）。下一頁看 `ul.pagination li.next` 沒有 disabled。資源是 `source: 'nyaa'`、`path: ''`（沒有資源頁：點標題直接開下載對話框，對話框有連到 nyaa 頁面的按鈕），字幕組從標題開頭的 [] 抓。主程序 ALLOWED_HOSTS 加了 nyaa.si。
- nyaa 搜尋語法：空白 = AND、`|` = OR，多個字的詞要用括號，例如 `(Suzumiya Haruhi)|涼宮ハルヒの憂鬱`（引號跟 | 混用結果會錯）。不會自動對應簡繁，中日文要完全符合。坑：Git Bash 的 curl `--data-urlencode` 會用系統編碼（Big5）送中文，測試要用 node 的 encodeURIComponent。
- 作品頁（`showResults`）：動漫花園 3 頁 + nyaa 做種多的前 75 筆，用 hash 合併（`mergeByHash`：留動漫花園那筆、數字取大）。nyaa 的搜尋詞 = 關鍵字 + 日文名 + 英文 / 羅馬拼音名（bangumi 別名，加上 `latinNames` 從動漫花園標題「中文名 / Romaji - 05」裡出現兩次以上的）。篩選多了「來源」；字幕組改用名稱分組（`teamKey`，兩個網站的同名字幕組合在一起）；「類型：合集」改用 `episodeKey === 'batch'`；顯示多了「做種多的在前」。追番的「新」只看動漫花園的資源。設定 `nyaa` 可關。
- **老番模式**：`fetchSubject(id)`（bangumi `/v0/subjects/{id}`，快取 30 天、最多 300 部，存在 data 的 `bgmSubj`）拿播出日期和別名；播出超過一年 = 老番：標題旁「老番 · 年份」、提示框、多用日文名搜一次動漫花園、nyaa 多帶英文名、合集組標「老番推薦」且只預設展開合集、看不出集數時依做種排序。
- 搜尋頁可選來源（動漫花園 / nyaa.si），nyaa 的排序有「做種多」，不顯示「追蹤這個關鍵字」（追番只看動漫花園）。換其他版本也搜 nyaa（`excludePath` 是空字串時不排除，否則 nyaa 的資源會全部被排掉）。
- 標題解析補強：`S03E09` 這種集數；沒有集數的 `S01` / `Season 2` / BDMV / DVD 算合集；「Season 3 - 08」「Part 2 - 05」先拿掉季數再找 01-12 這種範圍（以前會誤判成合集），`sameEpisode` 也一樣。
- 測試：`tools/test-ui.js <dir> old`（標題解析、涼宮春日作品頁、依做種、只看 nyaa、nyaa 資源的下載對話框、換其他版本、搜尋 nyaa、列表的實際做種數、新番不是老番、設定）。

## 看番：選集播放、自動挑版本、下一集（v1.0.10 起）

目標是像一般看番軟體：作品頁按集數就播，不用自己挑資源。全部自己寫，沒有加任何新套件。

- `src/watch.js`：
  - **選集區塊** `episodeBox(ctx)`（作品頁最上面）：集數用 bangumi `/v0/episodes?subject_id=&type=0`（`fetchEpisodes`，快取 1 小時）的本篇集數和標題，資源裡有的集數也補上；看過打勾、上次看的那集外框、沒資源的變淡；劇場版只有一個「播放」。「繼續看第 N 集 / 看下一集 / 從第 1 集開始」。網址帶 `play=N` 會自動播那集（下一集跨種子時用）。
  - **自動挑版本** `playEpisode(ctx, ep)`：候選 = 那一集的單集資源 + 所有合集，`scoreItem` 排序：做種 log2（40 人封頂，免得 200 人的英文版壓過 10 人的中文版）、繁中 +25 / 簡繁 +22 / 簡中 +15 / 沒中文 −15、1080P +8、看起來是 H.264 10bit −45、AVI/RMVB/XviD −40、只有 AC3/DTS −15、Raw 沒字幕 −25、上次看的字幕組 +15、0 人做種 −60。依序最多試 8 個：只拿 .torrent / 資源頁（不走 DHT），用 `fileForEpisode` 找那集的檔案，找不到就下一個；AVI/RMVB 先記著，都沒有能播的才用。對話框顯示每個版本的結果，可以按「手動選版本」。
  - `fileForEpisode(files, ep, single, {season})`：排除危險檔、NCOP/NCED/PV/CM/Menu/SPs/Extras；`1x12`、`S01E05`、`- 05`、`[05]`、`Episode 05`、純數字檔名都認得；同集數多個檔案（第一季 / 第二季 / ONA / 劇場版資料夾）用 `pathScore` 挑：作品名的季數（`seasonOf`：第二季、Season 2、2nd Season）對得上的加分，ONA/OVA/Movie/SPs 扣分。
  - 看番紀錄存在 data 的 `animeWatch`（最多 200 部）：上次第幾集、字幕組、看過的集數（播過 85% 算看過）。
- **格式檢查**：`lib/probe.js` 自己寫的 EBML 解析，只讀 MKV 開頭（最多 2 MB，`stream:probe` IPC）拿軌道清單（codec、語言、CodecPrivate）。`checkTracks` 用 `canPlayType` 判斷：AVC 從 avcC 讀 profile（Hi10P = 6E）、HEVC 帶 Main10、AV1 帶 bit depth。Electron 39 實測：H.264 Hi10P、HEVC Main/Main10、AV1 10bit、FLAC、Opus 都能播（真的拿 Hi10P BD 合集播過有畫面）；AC3 / E-AC3 / DTS 不能播。多音軌時用 `video.audioTracks`（要 `enable-blink-features=AudioVideoTracks`）切到日語且能播的那軌。播放頁顯示「格式：HEVC · FLAC · 2 個字幕軌」。
- **自動換版本**：從選集來的播放（`watchSession` 對得上），遇到以下情況會自動換下一個候選版本（換掉的標 `bad`、串流任務連檔案刪掉）：檔頭檢查出影像 / 聲音不支援、`MEDIA_ERR_DECODE / SRC_NOT_SUPPORTED`（檔頭確定能播的不算，那多半是讀取逾時，先重試）、播了 1.5 秒沒有畫面、20 秒連不到任何節點、40 秒還播不起來且速度 < 60 KB/s。都不行才顯示「用外部播放器 / 換其他版本」。
- **播放頁**：標題「作品 第 N 集」、檔名放下面；「下一集（第 N 集）」：同一個合集直接換檔案（同一個下載任務），不在同一個種子就回作品頁自動播；播完 8 秒倒數自動下一集。字幕軌中文優先，Signs/Songs 排後面。首頁繼續觀看顯示「作品 第 N 集」。
- 搜尋頁上方多一排「作品」（bangumi `POST /v0/search/subjects`，`bgm:search` IPC），用作品名搜老番也能點進去選集。
- 刪除邊下邊播的任務時，沒勾選的檔案也刪（合集裡播一集，邊界區塊會把前後集撐成接近原大小的空檔案）。
- 集數解析支援 4 位數（航海王 1150 集），1900～2099 當年份跳過。
- 實測（2026-12-09，隱藏靜音）：航海王最新集 13 秒開播（中文字幕、內封字幕）；涼宮春日第 3 集從合集 15 秒開播、下一集 9 秒（同一任務）；星際牛仔（1998）從搜尋頁的作品點進去，前兩個中文版本沒人做種自動換掉，90 秒內播到 BD 合集第 1 集；Hi10P 合集能播。
- 測試：`tools/test-ui.js <dir> watch`（canPlayType、`fileForEpisode` 單元、新番 / 老番合集 / 下一集 / 搜作品 / 繼續觀看，最後連檔案刪掉）、`hi10`（找 nyaa 上的 Hi10P 合集實際播）。

## 發佈與程式內更新

- Repo：github.com/DLIN131/HanaBT（PUBLIC，2026-12-01 使用者要求推上去）。推到 main → `.github/workflows/release.yml`（windows-latest、Node 22）`APP_VERSION=1.0.<run_number> node pack.js` → `HanaBT-Windows.zip` → Release `v1.0.<run_number>`，說明 = commit 訊息（繁體中文、寫給使用者看）。只改 .md 不發版。
- 固定下載網址：https://github.com/DLIN131/HanaBT/releases/latest/download/HanaBT-Windows.zip
- `updater.js`（從 AniPlay 複製）：主程序用 GitHub API `releases/latest` 比版本（`app.getVersion()` 最後一段 = 建置編號；本機打包沒給 APP_VERSION 是 1.0.0 = 0）。啟動 4 秒後檢查、之後每 6 小時；設定頁有「檢查更新」和更新紀錄；更新後第一次開啟顯示這幾版的說明（`lastVersion`）。
- 安裝：net.fetch 下載 zip → PowerShell Expand-Archive → detached `cmd /c start /min powershell -File update.ps1`（等 PID 結束 → robocopy /E 覆蓋 → 重開 exe）。robocopy 不用 /MIR，exe 旁的 `data/` 不會被刪。`app.quit()` 會先跑 `manager.shutdown()` 存好下載進度。
- 坑：用 `electron 某腳本.js` 跑時 `app.getVersion()` 是 Electron 的版本（39.8.10 → 10），檢查更新會說沒有新版；要測更新用打包版。
- 測過（2026-12-01）：打包 v1.0.0 → 檢查到 v1.0.1 → 下載 19 秒 → 安裝 → 重開後 version.txt = 1.0.1、data/ 保留。

## 測試

- `node_modules/.bin/electron tools/test-ui.js <輸出資料夾> [pages|download]`：隱藏視窗、靜音，逐頁截圖到輸出資料夾，用獨立的 data / userData / 下載資料夾。download 會真的加一個任務、跑幾秒、暫停、連檔案刪掉。
- 隱藏視窗截圖偶爾會是上一頁的殘影（只重繪變動的區域），判斷要以 log 裡的 DOM 數量為準。

## 變更紀錄

- v1.0.0（2026-12-01）：第一版。首頁（今日新番、最新資源）、分類（大類 / 子類 / 字幕組）、新番時間表、作品頁（自動找關鍵字 + 本地篩選）、搜尋（建議、紀錄、分類、排序）、追番、資源詳情（檔案清單、介紹）、內建 BT 下載（選檔、暫停 / 繼續、做種、速度限制、完成通知）、外部 BT 程式 / 複製磁力 / 下載 .torrent。
- v1.0.1（2026-12-01）：推上 GitHub，CI 自動發佈；程式內自動更新（提示列、設定頁檢查更新與更新紀錄、更新後顯示新功能）。
- v1.0.2（2026-12-01）：更新說明不再顯示 Co-Authored-By 那行。
- v1.0.3（2026-12-01）：邊下邊播（線上看）：程式內播放器、拖動優先下載、MKV 內封字幕、外掛字幕、續播 / 繼續觀看、合集選集、外部播放器、看完保留或刪除。
- v1.0.4（2026-12-01）：修正版本號：v1.0.1～v1.0.3 打包時沒改程式內 package.json，app.getVersion() 都是 1.0.0，會一直提示更新。pack.js 用 afterCopy 寫入版本，updater 以 exe 旁的 version.txt 為準。
- v1.0.5（2026-12-01）：分類 → 動畫新增「作品」分頁：依年份、季度（1/4/7/10 月）、類型（TV / 劇場版 / OVA / WEB）瀏覽，可依熱門、評分、播出日期排序。
- v1.0.6（2026-12-01）：修正作品頁「搜尋關鍵字」框打不了字。原因：`input.onkeydown = (e) => e.key === "Enter" && rerun()` 對其他按鍵回傳 false，on 事件屬性回傳 false 等於 preventDefault。事件處理屬性一律寫成區塊、不回傳值（作品卡片的 onkeydown 也有同樣問題）。tools/test-ui.js 的 typing 模式用 sendInputEvent 真的打字驗證。
- v1.0.7（2026-12-02）：下載加速（每天更新的公開 tracker、固定連線埠、慢速時建議同一集其他版本、列表標「可能沒人做種」）與安全（危險檔案警告與預設不勾、開啟檔案不執行程式、下載完成用 Windows Defender 掃描）。
- v1.0.8（2026-12-02）：作品頁的資源依集數分組（合集、每一集、看不出集數的「其他」），組內依做種排序、預設展開前兩組，有集數跳轉、最新集在前 / 第 1 集在前、可切回依時間。一次讀 3 頁（240 筆），不夠按「載入更多」。
- v1.0.9（2026-12-03）：老番加速：向公開 tracker 查實際做種人數（取代網站不準的數字，列表、作品頁、換版本都用）；加入 nyaa.si 資源（作品頁合併、搜尋頁可選來源、換版本也搜）；老番模式（播出超過一年：加搜日文 / 英文名、推薦合集、依做種排序）；修正「Season 3 - 08」被當成合集。
- v1.0.10（2026-12-09）：看番模式：作品頁選集播放（bangumi 集數與標題、看過打勾、繼續看 / 下一集）、自動挑能播的中文版本（合集裡也找得到那一集）、MKV 格式檢查與自動切日語音軌、不能播 / 沒人做種自動換版本、播完自動下一集、搜尋頁可以直接搜作品；集數支援 4 位數。
