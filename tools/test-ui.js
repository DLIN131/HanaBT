// 隱藏視窗的介面測試：不顯示在螢幕上、靜音，截圖存到 argv 指定的資料夾
// 用法：electron tools/test-ui.js <輸出資料夾>
const path = require('path')
const fs = require('fs')
const out = path.resolve(process.argv[2] || 'test-out')
fs.mkdirSync(out, { recursive: true })
process.env.HANABT_HIDDEN = '1'
process.env.HANABT_DATA = path.join(out, 'data')
process.env.HANABT_USERDATA = path.join(out, 'userdata')
fs.mkdirSync(process.env.HANABT_DATA, { recursive: true })
fs.writeFileSync(path.join(process.env.HANABT_DATA, 'hanabt-data.json'), JSON.stringify({ settings: { downloadDir: path.join(out, 'downloads'), notify: false } }))
// safety 模式：先放兩個假的已完成任務（一個防毒發現威脅、一個主要檔案是 .exe），檢查畫面和「開啟」會不會被擋
if (process.argv[3] === 'safety') {
  const dl = path.join(out, 'downloads')
  const fake = (id, name, scan) => ({ id, name, title: `[Test] ${name}`, state: 'done', total: 100, done: 100, uploaded: 0, dir: dl, added: Date.now(), finished: Date.now(), infoHash: id, files: [{ path: name, length: 100, sel: true }], selected: null, scan })
  fs.writeFileSync(path.join(process.env.HANABT_DATA, 'tasks.json'), JSON.stringify([fake('fakethreat', 'fake-01.mp4', { state: 'threat', detail: 'Threat  : Virus:DOS/EICAR_Test_File' }), fake('fakeexe', 'setup.exe', { state: 'clean' })]))
}

const { app, BrowserWindow } = require('electron')
BrowserWindow.prototype.show = function () {}
BrowserWindow.prototype.showInactive = function () {}
BrowserWindow.prototype.focus = function () {}
app.on('web-contents-created', (_e, wc) => { wc.setAudioMuted(true); wc.on('console-message', (e) => e.level !== 'verbose' && console.log('[renderer]', e.level, e.message, e.sourceId?.split('/').pop() + ':' + e.lineNumber)) })
require('../main.js')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log('[test]', ...a)

async function waitFor(wc, expr, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try {
      if (await wc.executeJavaScript(expr)) return true
    } catch {}
    await sleep(300)
  }
  return false
}

async function shot(win, name) {
  // 隱藏視窗只重繪變動的區域，截圖常是上一頁的殘影：改一下大小逼它整頁重畫，丟掉第一張
  await sleep(1200)
  win.setContentSize(1361, 860)
  await sleep(400)
  win.setContentSize(1360, 860)
  win.webContents.invalidate()
  await sleep(800)
  await win.webContents.capturePage(undefined, { stayHidden: true })
  await sleep(300)
  const img = await win.webContents.capturePage(undefined, { stayHidden: true })
  fs.writeFileSync(path.join(out, name + '.png'), img.toPNG())
  log('shot', name)
}

app.whenReady().then(async () => {
  await sleep(500)
  const win = BrowserWindow.getAllWindows()[0]
  win.setContentSize(1360, 860)
  const wc = win.webContents
  wc.setBackgroundThrottling(false)
  const errors = []
  wc.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  await waitFor(wc, 'document.readyState === "complete"')
  const go = (hash) => wc.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`)
  const js = (s) => wc.executeJavaScript(s)
  const only = process.argv[3]

  try {
    // 邊下邊播：stream:<關鍵字>，挑做種最多的一筆播放、拖動，再刪掉
    if (only && only.startsWith('stream:')) {
      const kw = only.slice(7)
      await go('#/search?k=' + encodeURIComponent(kw))
      await waitFor(wc, 'document.querySelectorAll(".res").length > 3')
      const pick = await js(`(() => {
        const rows = [...document.querySelectorAll('.res')]
        const seeds = (r) => Number(r.querySelector('.stat.seed').textContent) || 0
        const r = rows.filter((x) => !/合集/.test(x.textContent)).sort((a, b) => seeds(b) - seeds(a))[0]
        r.querySelector('.play-btn').click()
        return r.querySelector('.res-title').textContent + ' seeds=' + seeds(r)
      })()`)
      log('picked', pick)
      // 合集會先跳選集視窗：選第一集
      await waitFor(wc, 'location.hash.startsWith("#/play") || !!document.querySelector(".ep-pick .ep-row")', 60000)
      await js('document.querySelector(".ep-pick .ep-row")?.click()')
      const ok = await waitFor(wc, 'location.hash.startsWith("#/play")', 30000)
      log('on play page', ok, await js('location.hash'))
      const t0 = Date.now()
      const playing = await waitFor(wc, '(document.querySelector("video")?.currentTime || 0) > 2 || !!document.querySelector(".unsupported.show")', 120000)
      const v = () => js('(() => { const v = document.querySelector("video"); return JSON.stringify({ t: +v.currentTime.toFixed(1), d: +(v.duration || 0).toFixed(0), w: v.videoWidth, h: v.videoHeight, rs: v.readyState, audio: v.webkitAudioDecodedByteCount, err: v.error && v.error.code, info: document.querySelector(".play-info").textContent, hint: document.querySelector(".play-hint").textContent, unsup: document.querySelector(".unsupported.show")?.textContent || "", tracks: [...v.textTracks].map((t) => t.label + ":" + (t.cues ? t.cues.length : 0) + ":" + t.mode).join(" | "), now: [...v.textTracks].filter((t) => t.mode === "showing").map((t) => [...(t.activeCues || [])].map((c) => c.text).join("/")).join("") }) })()')
      log('started', playing, ((Date.now() - t0) / 1000).toFixed(1) + 's', await v())
      await sleep(4000)
      log('after 4s', await v())
      await shot(win, 'stream-1-playing')
      // 拖到 60%
      await js('(() => { const v = document.querySelector("video"); v.currentTime = v.duration * 0.6 })()')
      const t1 = Date.now()
      const seeked = await waitFor(wc, '(() => { const v = document.querySelector("video"); return v.currentTime > v.duration * 0.6 + 1 })()', 120000)
      log('seek 60%', seeked, ((Date.now() - t1) / 1000).toFixed(1) + 's', await v())
      await shot(win, 'stream-2-seek')
      // 等下載完成：任務會停止，播放要自動改從硬碟讀
      if (process.argv[4] === 'complete' || process.env.TEST_COMPLETE) {
        await js('document.querySelector(".p-keep")?.click()')
        const fin = await waitFor(wc, '/已下載完成/.test(document.querySelector(".play-info").textContent)', 240000)
        const before = await js('document.querySelector("video").currentTime')
        await sleep(6000)
        log('download finished', fin, 'still playing', (await js('document.querySelector("video").currentTime')) > before + 3, await v())
        // 離開再從下載清單重播（從硬碟讀、MKV 一次讀完全部字幕）
        await go('#/downloads')
        await sleep(1500)
        log('modal after keep (should be none)', await js('!!document.querySelector(".modal")'))
        await js('document.querySelector(".t-play").click()')
        await waitFor(wc, '(document.querySelector("video")?.currentTime || 0) > 1', 30000)
        await sleep(5000)
        log('replay from disk', await v())
        await shot(win, 'stream-4-disk')
        await go('#/downloads')
        await sleep(800)
        await js('document.querySelector(".t-remove").click()')
        await waitFor(wc, '!!document.querySelector("#cb-extra")')
        await js('document.querySelector("#cb-extra").checked = true; document.querySelector(".modal .ok").click()')
        await waitFor(wc, '!document.querySelector(".task")', 15000)
        log('tasks left', await js('document.querySelectorAll(".task").length'))
        const left2 = fs.existsSync(path.join(out, 'downloads')) ? fs.readdirSync(path.join(out, 'downloads')) : []
        log('files left', JSON.stringify(left2))
        throw new Error('done (complete mode)')
      }
      // 離開 → 詢問保留 → 刪除
      await go('#/downloads')
      const asked = await waitFor(wc, '!!document.querySelector(".modal .del")', 10000)
      log('asked keep/delete', asked)
      await shot(win, 'stream-3-ask')
      await js('document.querySelector(".modal .del")?.click()')
      await waitFor(wc, '!document.querySelector(".task")', 15000)
      log('tasks left', await js('document.querySelectorAll(".task").length'))
      const left = fs.existsSync(path.join(out, 'downloads')) ? fs.readdirSync(path.join(out, 'downloads')) : []
      log('files left', JSON.stringify(left))
    }

    // 作品頁依集數分組
    // 舊番常見的 H.264 10bit（Hi10P）到底能不能在內建播放器播
    if (only === 'hi10') {
      await js('window.store.setSettings({ streamKeep: "delete" })')
      for (const kw of ['Hi10P BD 1080p FLAC', 'Hi10P 720p']) {
        const r = await js(`window.site.fetchNyaa({ keyword: ${JSON.stringify(kw)}, order: 'seeders' }).then((r) => r.items.filter((it) => !/HEVC|x265|AV1/i.test(it.title)).slice(0, 3).map((it) => ({ title: it.title, seeds: it.seeds, url: it.torrentUrl, magnet: it.magnet })))`)
        log('candidates', kw, JSON.stringify(r.map((x) => x.seeds + ' ' + x.title.slice(0, 80))))
        const it = r[0]
        if (!it) continue
        await js(`(async () => { const it = ${JSON.stringify({ ...it, torrentUrl: it.url, source: 'nyaa', path: '' })}; const info = await resolveQuick(it); const i = fileForEpisode(info.files, 1) ?? fileForEpisode(info.files, null); window.__t = info.files[i].path; startStream(it, info, i) })()`)
        await waitFor(wc, 'location.hash.startsWith("#/play")', 60000)
        const ok = await waitFor(wc, '(() => { const v = document.querySelector("video"); return (v && v.currentTime > 2) || document.querySelector(".unsupported.show") || (v && v.readyState >= 1 && v.videoWidth === 0 && v.currentTime > 1) })()', 150000)
        await sleep(2000)
        log('hi10 result', ok, await js('window.__t'), '| fmt', await js('document.querySelector(".play-fmt")?.textContent'), '| video', await js('(() => { const v = document.querySelector("video"); return JSON.stringify({ t: +v.currentTime.toFixed(1), w: v.videoWidth, h: v.videoHeight, frames: v.getVideoPlaybackQuality?.().totalVideoFrames, err: v.error?.code }) })()'), '| unsupported', await js('document.querySelector(".unsupported.show")?.textContent || ""'))
        await shot(win, 'hi10-' + kw.split(' ')[1])
        await go('#/home')
        await sleep(1500)
      }
      const ids = await js('window.hana.dl.list().then((l) => l.map((j) => j.id))')
      for (const id of ids) await js(`window.hana.dl.remove(${JSON.stringify(id)}, true)`)
    }

    // 看番：選集播放、自動挑版本、合集裡的單集、下一集、搜作品
    if (only === 'watch') {
      await js('window.store.setSettings({ streamKeep: "delete" })')
      log('canPlay', JSON.stringify(await js(`(() => { const v = document.createElement('video'); const r = {}; for (const m of ['video/mp4; codecs="avc1.640028"', 'video/mp4; codecs="avc1.6E0028"', 'video/mp4; codecs="hvc1.1.4.L120.B0"', 'video/mp4; codecs="hvc1.2.4.L120.B0"', 'video/mp4; codecs="av01.0.08M.08"', 'video/mp4; codecs="av01.0.08M.10"', 'audio/flac', 'audio/webm; codecs="opus"', 'audio/mp4; codecs="ac-3"', 'audio/mp4; codecs="ec-3"', 'audio/mp4; codecs="dtsc"', 'audio/mpeg']) r[m.replace(/^\\w+\\/\\w+; codecs=/, '')] = v.canPlayType(m); r.audioTracksApi = 'audioTracks' in v; return r })()`)))
      const files = (names) => JSON.stringify(names.map((p) => ({ path: p, length: 1e8 })))
      const cases = [
        [['[VCB-Studio] Suzumiya Haruhi/[VCB-Studio] Suzumiya Haruhi [01][Ma10p_1080p][x265_flac].mkv', '[VCB-Studio] Suzumiya Haruhi/[VCB-Studio] Suzumiya Haruhi [02][Ma10p_1080p][x265_flac].mkv', '[VCB-Studio] Suzumiya Haruhi/SPs/[VCB-Studio] Suzumiya Haruhi [NCOP][Ma10p_1080p][x265_flac].mkv', '[VCB-Studio] Suzumiya Haruhi/CDs/a.flac'], 2],
        [['Cowboy Bebop/Cowboy Bebop - 01 [BD 1080p].mkv', 'Cowboy Bebop/Cowboy Bebop - 02 [BD 1080p].mkv', 'Cowboy Bebop/Extras/Cowboy Bebop - NCOP.mkv'], 1],
        [['Show/Show.S01E05.1080p.mkv', 'Show/Show.S01E06.1080p.mkv'], 6],
        [['x/01.mkv', 'x/02.mkv', 'x/03.mkv'], 3],
        [['x/a.mkv', 'x/b.mkv', 'x/c.mkv'], 2],
        [['[ANi] X - 05 [1080P].mp4'], 5],
        [['Haruhi/Haruhi 05 BD 1080p x264.mkv', 'Haruhi/Haruhi 06 BD 1080p x264.mkv'], 6],
        [['Bebop/Cowboy Bebop - 1x01 - Asteroid Blues - 1080p.mkv', 'Bebop/Cowboy Bebop - 1x12 - Jupiter Jazz (part 1) - 1080p.mkv', 'Bebop/Cowboy Bebop - 1920x1080 sample.mkv'], 1],
        [['Haruhi/ONA/Haruhi-chan - Episode 03.mkv', 'Haruhi/Season 1/Haruhi - Episode 03.mkv', 'Haruhi/Season 2/Haruhi - Episode 03.mkv', 'Haruhi/Movie/Haruhi Movie.mkv'], 3],
      ]
      for (const [names, ep] of cases) log('fileForEpisode', ep, '→', await js(`(() => { const f = ${files(names)}; const i = fileForEpisode(f, ${ep}); return i == null ? 'null' : f[i].path.split('/').pop() })()`))
      log('looksAvc10', JSON.stringify(await js(`['[philosophy-raws][凉宫春日的忧郁(2006)][TV 01-14+SP][1080p 10bit]', '[VCB-Studio] X 10-bit 1080p HEVC BDRip', '[Doki] X (1920x1080 Hi10P BD FLAC)', '[YakuboEncodes] X [BD 1080p 10bit][x265 HEVC]'].map(looksAvc10)`)))

      const waitPlay = async (label) => {
        const t0 = Date.now()
        const onPlay = await waitFor(wc, 'location.hash.startsWith("#/play")', 120000)
        const playing = onPlay && (await waitFor(wc, '(() => { const v = document.querySelector("video"); return (v && v.currentTime > 2) || document.querySelector(".unsupported.show") })()', 150000))
        log(label, 'play page', onPlay, 'playing', playing, ((Date.now() - t0) / 1000).toFixed(0) + 's')
        log('  pick log', await js('JSON.stringify([...document.querySelectorAll(".pick-line")].map((e) => e.textContent.replace(/\\s+/g, " ").trim().slice(0, 90)))'))
        log('  heading', await js('document.querySelector(".player-title h1")?.textContent'), '| file', await js('document.querySelector(".player-title .file-name")?.textContent || ""'))
        log('  fmt', await js('document.querySelector(".play-fmt")?.textContent'), '| hint', await js('document.querySelector(".play-hint")?.textContent'), '| unsupported', await js('document.querySelector(".unsupported.show")?.textContent || ""'))
        log('  video', await js('(() => { const v = document.querySelector("video"); return v ? JSON.stringify({ t: +v.currentTime.toFixed(1), w: v.videoWidth, audio: v.webkitAudioDecodedByteCount, at: v.audioTracks ? [...v.audioTracks].map((a) => a.language + ":" + a.enabled).join(",") : "n/a", subs: [...v.textTracks].map((t) => t.label + ":" + t.mode).join(",") }) : "none" })()'))
        log('  next', await js('document.querySelector(".p-next")?.style.display === "none" ? "hidden" : document.querySelector(".p-next")?.textContent'), '| hash', await js('location.hash'))
      }

      // 1. 新番：時間表第一部 → 繼續看 / 從第 1 集開始
      await go('#/week')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 3', 60000)
      await js('document.querySelector(".grid .card").click()')
      await waitFor(wc, '!!document.querySelector(".watch-box .ep-btn")', 120000)
      log('new anime', await js('document.querySelector(".detail-head h1").textContent'), '| eps', await js('[...document.querySelectorAll(".ep-btn")].map((b) => b.querySelector("b").textContent).join(" ")'), '| continue', await js('document.querySelector(".wb-continue")?.textContent'))
      await shot(win, 'watch-1-anime')
      // 最新一集（做種最多）
      await js('[...document.querySelectorAll(".ep-btn")].pop().click()')
      await waitPlay('new latest ep')
      await shot(win, 'watch-2-play-new')

      // 2. 老番：涼宮春日（只有合集比較健康）→ 第 3 集
      await go('#/anime?' + new URLSearchParams({ id: 485, name: '凉宫春日的忧郁', jp: '涼宮ハルヒの憂鬱', from: 'browse' }))
      await waitFor(wc, '!!document.querySelector(".watch-box .ep-btn")', 120000)
      log('old anime eps', await js('[...document.querySelectorAll(".ep-btn")].map((b) => b.querySelector("b").textContent).join(" ")'))
      await js('[...document.querySelectorAll(".ep-btn")].find((b) => b.querySelector("b").textContent === "03").click()')
      await sleep(1500)
      await shot(win, 'watch-3-autopick')
      await waitPlay('old ep 3')
      await shot(win, 'watch-4-play-old')
      const job = await js('new URLSearchParams(location.hash.split("?")[1]).get("id")')
      // 下一集：同一個合集直接切
      if (await js('document.querySelector(".p-next")?.style.display !== "none"')) {
        await js('document.querySelector(".p-next").click()')
        await sleep(1500)
        await waitPlay('old next ep')
        log('  same job', job === (await js('new URLSearchParams(location.hash.split("?")[1]).get("id")')))
      }

      // 3. 搜尋作品 → 星際牛仔（1998）→ 第 1 集
      await go('#/search?k=' + encodeURIComponent('星际牛仔'))
      await waitFor(wc, '!!document.querySelector(".works-row .card")', 30000)
      log('works', await js('[...document.querySelectorAll(".works-row .card .name")].slice(0, 5).map((e) => e.textContent).join(" | ")'))
      await shot(win, 'watch-5-search-works')
      await js('document.querySelector(".works-row .card").click()')
      await waitFor(wc, '!!document.querySelector(".watch-box .ep-btn")', 120000)
      log('bebop', await js('document.querySelector(".detail-head h1").textContent'), '| eps', await js('document.querySelectorAll(".ep-btn").length'), '| sources', await js('[...document.querySelectorAll(".local-filters .chips")].find((c) => c.querySelector(".label").textContent === "來源")?.textContent || ""'))
      await js('document.querySelector(".ep-btn").click()')
      await sleep(6000)
      log('  bebop picks', await js('JSON.stringify([...document.querySelectorAll(".pick-line")].map((e) => e.className + " " + e.textContent.replace(/\\s+/g, " ").trim().slice(0, 100)))'))
      await waitPlay('bebop ep 1')
      await shot(win, 'watch-6-play-bebop')

      // 4. 首頁繼續觀看
      await go('#/home')
      await waitFor(wc, '!!document.querySelector(".cw-card")', 15000)
      log('continue cards', await js('[...document.querySelectorAll(".cw-card .cw-name")].map((e) => e.textContent).join(" | ")'))
      log('animeWatch', await js('JSON.stringify(Object.values(window.store.get("animeWatch", {})).map((w) => [w.name, w.ep, w.team, w.seen]))'))
      const ids = await js('window.hana.dl.list().then((l) => l.map((j) => j.id))')
      for (const id of ids) await js(`window.hana.dl.remove(${JSON.stringify(id)}, true)`)
      await sleep(1500)
      log('files left', JSON.stringify(fs.existsSync(path.join(out, 'downloads')) ? fs.readdirSync(path.join(out, 'downloads')) : []))
    }

    // 老番加速：實際做種數（tracker scrape）、nyaa.si、老番模式
    if (only === 'old') {
      const samples = [
        '[YakuboEncodes] Cowboy Bebop - 01 ~ 26 + Movie [BD 1080p 10bit][x265 HEVC][Dual Audio 5.1]',
        '[NRN] Cowboy Bebop S01 1080p 10Bit X265 BDRip AAC 5.1 Dual Audio',
        '[ToonsHub] The Apothecary Diaries S03E09 1080p NF WEB-DL AAC2.0 H.264',
        '[SubsPlease] Sousou no Frieren S2 - 05 (1080p) [ABCD1234]',
        'Cowboy Bebop (1998-1999) 480i R1 NTSC DVD ISO [Bandai Entertainment]',
      ]
      log('episodeKey', JSON.stringify(await js(`${JSON.stringify(samples)}.map((t) => episodeKey(t))`)))
      log('sameEpisode S03E09', await js(`sameEpisode(${JSON.stringify(samples[2])}, 9)`))
      log('latinNames', JSON.stringify(await js(`latinNames([{title:'[LoliHouse] 葬送的芙莉莲 / Sousou no Frieren - 29 [WebRip 1080p]'},{title:'【喵萌奶茶屋】★10月新番★[葬送的芙莉蓮 / Sousou no Frieren][29][1080p]'},{title:'[ANi] 某 / Other Name - 01 [1080P]'}])`)))

      // 1. 老番作品頁（涼宮春日，2006）
      let t0 = Date.now()
      await go('#/anime?' + new URLSearchParams({ id: 485, name: '凉宫春日的忧郁', jp: '涼宮ハルヒの憂鬱', from: 'browse' }))
      const ok = await waitFor(wc, '!!document.querySelector(".ep-group, .ep-groups .res") || !!document.querySelector(".feed-foot .center.muted")', 120000)
      log('anime page loaded', ok, ((Date.now() - t0) / 1000).toFixed(1) + 's')
      log('old badge', await js('document.querySelector(".old-badge")?.textContent'), '| tip', !!(await js('!!document.querySelector(".old-tip")')))
      log('source chip', await js('[...document.querySelectorAll(".local-filters .chips")].find((c) => c.querySelector(".label").textContent === "來源")?.textContent'))
      log('groups', await js('[...document.querySelectorAll(".ep-head")].slice(0, 6).map((b) => b.textContent.replace(/\\s+/g, " ").trim()).join(" || ")'))
      log('live seed cells', await js('document.querySelectorAll(".stat.seed.live").length'), '/', await js('document.querySelectorAll(".stat.seed").length'))
      log('first group rows', '\n' + (await js('[...document.querySelectorAll(".ep-group.open .res")].slice(0, 6).map((r) => "  " + r.querySelector(".sort-badge").textContent + " | " + r.querySelector(".stat.seed").textContent.trim() + " 做種 | " + r.querySelector(".res-title").textContent.slice(0, 80)).join("\\n")')))
      await shot(win, 'old-1-anime')
      // 依做種數
      await js('[...document.querySelectorAll(".view-bar button")].find((b) => b.textContent === "做種多的在前").click()')
      await sleep(500)
      log('by seeds top', '\n' + (await js('[...document.querySelectorAll(".ep-groups .res")].slice(0, 8).map((r) => "  " + r.querySelector(".sort-badge").textContent + " | " + r.querySelector(".stat.seed").textContent.trim() + " | " + r.querySelector(".res-title").textContent.slice(0, 80)).join("\\n")')))
      await shot(win, 'old-2-by-seeds')
      // 只看 nyaa
      await js('[...document.querySelectorAll(".local-filters .chips")].find((c) => c.querySelector(".label").textContent === "來源")?.querySelectorAll("button")[2]?.click()')
      await sleep(500)
      log('nyaa only rows', await js('document.querySelectorAll(".ep-groups .res").length'), 'non-nyaa', await js('[...document.querySelectorAll(".ep-groups .res .sort-badge")].filter((b) => b.textContent !== "nyaa").length'))
      // 2. nyaa 資源的下載對話框（從 nyaa 拿 .torrent）
      await js('document.querySelector(".ep-groups .res .dl-btn").click()')
      const gotFiles = await waitFor(wc, '!!document.querySelector(".file-pick") || !!document.querySelector(".dl-body .error, .dl-body .err")', 60000)
      log('nyaa dialog files', gotFiles, await js('document.querySelector(".pick-summary")?.textContent || document.querySelector(".dl-body").textContent'))
      await waitFor(wc, '/實際/.test(document.querySelector(".dl-seeds")?.textContent || "")', 8000)
      log('dialog seeds', await js('document.querySelector(".dl-seeds")?.textContent'), '| nyaa page btn', await js('!!document.querySelector(".src-page")'))
      await shot(win, 'old-3-nyaa-dialog')
      await js('document.querySelector(".modal .cancel").click()')
      await js('window.store.set("animeView", { mode: "group", order: "desc" })')

      // 2b. 換其他版本（動漫花園 + nyaa，依實際做種數）
      await js(`findAlternatives('[LoliHouse] 葬送的芙莉莲 / Sousou no Frieren - 05 [WebRip 1080p HEVC-10bit AAC]', '')`)
      await waitFor(wc, '!!document.querySelector(".alt-list .res") || !!document.querySelector(".alt-list .center.muted")', 60000)
      log('alternatives', '\n' + (await js('[...document.querySelectorAll(".alt-list .res")].slice(0, 8).map((r) => "  " + r.querySelector(".sort-badge").textContent + " | " + r.querySelector(".stat.seed").textContent.trim() + (r.querySelector(".stat.seed.live") ? " live" : "") + " | " + r.querySelector(".res-title").textContent.slice(0, 80)).join("\\n") || document.querySelector(".alt-list").textContent')))
      await shot(win, 'old-3b-alternatives')
      await js('document.querySelector(".modal .cancel").click()')

      // 3. 搜尋頁選 nyaa
      await go('#/search?' + new URLSearchParams({ k: 'Cowboy Bebop', src: 'nyaa', order: 'seeders' }))
      await waitFor(wc, 'document.querySelectorAll(".res").length > 5', 60000)
      log('nyaa search rows', await js('document.querySelectorAll(".res").length'), 'first', await js('document.querySelector(".res .res-title").textContent'), await js('document.querySelector(".res .stat.seed").textContent'))
      await shot(win, 'old-4-search-nyaa')

      // 4. 一般列表的實際做種數
      await go('#/browse?sort=2&mode=list')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10', 30000)
      t0 = Date.now()
      const live = await waitFor(wc, 'document.querySelectorAll(".stat.seed.live").length > 10', 20000)
      log('list live seeds', live, ((Date.now() - t0) / 1000).toFixed(1) + 's', await js('document.querySelectorAll(".stat.seed.live").length'), '/', await js('document.querySelectorAll(".res").length'), 'hints', await js('JSON.stringify([...document.querySelectorAll(".res .seed-hint")].map((e) => e.textContent).slice(0, 5))'))
      log('site vs real (first 8)', await js('[...document.querySelectorAll(".res")].slice(0, 8).map((r) => r.querySelector(".stat.seed").textContent.trim()).join(",")'))
      await shot(win, 'old-5-list')

      // 5. 新番不是老番
      await go('#/week')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 3', 60000)
      await js('document.querySelector(".grid .card").click()')
      await waitFor(wc, '!!document.querySelector(".ep-group, .ep-groups .res") || !!document.querySelector(".feed-foot .center.muted")', 90000)
      log('airing anime old badge', await js('!!document.querySelector(".old-badge")'), 'nyaa rows', await js('[...document.querySelectorAll(".sort-badge")].filter((b) => b.textContent === "nyaa").length'))

      // 6. 設定
      await go('#/settings')
      await waitFor(wc, '!!document.querySelector(".live-tg")', 10000)
      log('settings toggles', await js('document.querySelector(".live-tg").checked'), await js('document.querySelector(".nyaa-tg").checked'))
      await js('document.querySelector(".live-tg").scrollIntoView()')
      await shot(win, 'old-6-settings')
    }

    if (only === 'episodes') {
      const samples = [
        '[ANi] Magical Explorer / 魔法★探險家 - 09 [1080P][Baha][WEB-DL][AAC AVC][CHT][MP4]',
        '[LoliHouse] 罗梅莉亚战记 / Romelia Senki - 09v2 [WebRip 1080p HEVC-10bit AAC][简繁内封字幕]',
        '【喵萌奶茶屋】★10月新番★[葬送的芙莉蓮 / Sousou no Frieren][29][1080p][繁日雙語]',
        '【喵萌奶茶屋】★01月新番★[葬送的芙莉蓮 / Sousou no Frieren][29-38][BDRip][1080p][繁日雙語]',
        '[GM-Team][国漫][一念永恒 第4季][2026][17-22][AVC][GB][1080P]',
        '[Nekomoe kissaten] 某作品 第12話 [1080p]',
        '[VCB-Studio] 某作品 / Some Anime 10-bit 1080p HEVC BDRip [Fin]',
        '[ANi] 劇場版 某電影 [1080P][Baha][WEB-DL]',
      ]
      log('episodeKey', JSON.stringify(await js(`${JSON.stringify(samples)}.map((t) => episodeKey(t))`)))
      for (const [label, hash] of [
        ['airing (week)', '#/week'],
        ['finished (2025 fall)', '#/browse?sort=2&y=2025&s=10'],
        ['movie (2025)', '#/browse?sort=2&y=2025&s=0&t=movie'],
      ]) {
        await go(hash)
        await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 3', 60000)
        await js('document.querySelector(".grid .card").click()')
        await waitFor(wc, '!!document.querySelector(".ep-group") || !!document.querySelector(".feed-foot .center.muted")', 90000)
        await waitFor(wc, '!document.querySelector(".feed-foot .spinner")', 60000)
        log(label, await js('document.querySelector(".detail-head h1").textContent'), 'kw=', await js('document.querySelector(".kw-input").value'))
        log('  groups', await js('[...document.querySelectorAll(".ep-head")].map((h) => h.querySelector("b").textContent + "(" + h.querySelector(".muted").textContent.split(" · ")[0] + ")").join(", ")'))
        log('  jump', await js('[...document.querySelectorAll(".ep-jump button")].map((b) => b.textContent).join(" ")'), '| open', await js('document.querySelectorAll(".ep-group.open").length'), '| foot', await js('document.querySelector(".feed-foot").textContent.trim()'))
        await shot(win, 'ep-' + label.split(' ')[0])
      }
      // 跳到某一集、換排序、換成依時間、字幕組篩選
      const firstJump = await js('document.querySelector(".ep-jump button")?.textContent')
      if (firstJump) {
        await js('document.querySelector(".ep-jump button").click()')
        await sleep(800)
        log('after jump to', firstJump, 'open groups', await js('document.querySelectorAll(".ep-group.open").length'))
      }
      await js('[...document.querySelectorAll(".view-bar button")].find((b) => b.textContent === "第 1 集在前").click()')
      await sleep(400)
      log('asc order', await js('[...document.querySelectorAll(".ep-head b:first-of-type")].slice(0, 4).map((b) => b.textContent).join(", ")'))
      await js('[...document.querySelectorAll(".view-bar button")].find((b) => b.textContent === "依時間").click()')
      await sleep(400)
      log('time view rows', await js('document.querySelectorAll(".ep-groups .res").length'), 'groups', await js('document.querySelectorAll(".ep-group").length'))
      await js('[...document.querySelectorAll(".view-bar button")].find((b) => b.textContent === "依集數分組").click()')
      await sleep(400)
      const team = await js('[...document.querySelectorAll(".local-filters .chips")].find((c) => c.querySelector(".label").textContent === "字幕組")?.querySelectorAll("button")[1]?.textContent')
      if (team) {
        await js('[...document.querySelectorAll(".local-filters .chips")].find((c) => c.querySelector(".label").textContent === "字幕組").querySelectorAll("button")[1].click()')
        await sleep(400)
        log('filter team', team, 'groups', await js('document.querySelectorAll(".ep-group").length'), 'teams in rows', await js('[...new Set([...document.querySelectorAll(".ep-groups .res-meta .team, .ep-groups .res-meta .user")].map((e) => e.textContent))].join(",")'))
      }
      await js('window.store.set("animeView", { mode: "group", order: "desc" })')
    }

    // 慢速提示：限速 20 KB/s 製造「很慢」，等提示出現、打開換版本
    if (only === 'slow') {
      const titles = [
        '【喵萌奶茶屋】★10月新番★[葬送的芙莉蓮 / Sousou no Frieren][29][1080p][繁日雙語]',
        '[GM-Team][国漫][一念永恒 第4季][Yi Nian Yong Heng 4th Season][2026][17-22][AVC][GB][1080P]',
        '[ANi] Magical Explorer / 魔法★探險家 - 09 [1080P][Baha][WEB-DL][AAC AVC][CHT][MP4]',
      ]
      log('episodeInfo', JSON.stringify(await js(`${JSON.stringify(titles)}.map((t) => episodeInfo(t))`)))
      await js('window.store.setSettings({ downLimit: 20 })')
      await go('#/search?k=' + encodeURIComponent('ANi 1080P'))
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10', 30000)
      log('seed hints', await js('JSON.stringify([...document.querySelectorAll(".seed-hint")].map((e) => e.textContent))'))
      log('pick', await js(`(() => { const s = (r) => Number(r.querySelector('.stat.seed').textContent) || 0; const r = [...document.querySelectorAll('.res')].sort((a, b) => s(b) - s(a))[0]; r.querySelector('.dl-btn').click(); return r.querySelector('.res-title').textContent })()`))
      if (await waitFor(wc, '!!document.querySelector(".file-pick")', 60000)) {
        log('dialog seeds line', await js('document.querySelector(".dl-seeds")?.textContent'))
        await js('document.querySelector(".modal .start").click()')
        await go('#/downloads')
        const t0 = Date.now()
        const slow = await waitFor(wc, '!!document.querySelector(".task-warn.slow")', 150000)
        log('slow warning', slow, ((Date.now() - t0) / 1000).toFixed(0) + 's', await js('document.querySelector(".task-info")?.textContent'))
        await shot(win, 'slow-1-warning')
        if (slow) {
          await js('document.querySelector(".task-warn .alt-now").click()')
          await waitFor(wc, '!!document.querySelector(".alt-list .res") || !!document.querySelector(".alt-list .center")', 60000)
          log('alternatives for', await js('document.querySelector(".alt-kw").value + " / 第 " + document.querySelector(".alt-ep").value + " 集"'))
          log('alternatives', '\n' + (await js('[...document.querySelectorAll(".alt-list .res")].slice(0, 6).map((r) => "  " + r.querySelector(".stat.seed").textContent.trim() + " 做種  " + r.querySelector(".res-title").textContent).join("\\n") || document.querySelector(".alt-list").textContent')))
          await shot(win, 'slow-2-alternatives')
          await js('document.querySelector(".modal .cancel").click()')
        }
        const ids = await js('window.hana.dl.list().then((l) => l.map((j) => j.id))')
        for (const id of ids) await js(`window.hana.dl.remove(${JSON.stringify(id)}, true)`)
      }
      await js('window.store.setSettings({ downLimit: 0 })')
      await sleep(1000)
      log('files left', JSON.stringify(fs.existsSync(path.join(out, 'downloads')) ? fs.readdirSync(path.join(out, 'downloads')) : []))
    }

    // 下載速度與安全
    if (only === 'safety') {
      // 1. 標題解析（換版本用）
      const titles = [
        '[ANi] Magical Explorer / 魔法★探險家 - 09 [1080P][Baha][WEB-DL][AAC AVC][CHT][MP4]',
        '[LoliHouse] 罗梅莉亚战记 / Romelia Senki - 09 [WebRip 1080p HEVC-10bit AAC][简繁内封字幕]',
        '【喵萌奶茶屋】★10月新番★[葬送的芙莉蓮 / Sousou no Frieren][29][1080p][繁日雙語]',
        '[三明治摆烂组] 乱世千金倪亚·利斯顿 / Kyouran Reijou Nia Liston - 08 - [简日内嵌][WebRip AVC 8bit 1080P]',
        '[GM-Team][国漫][一念永恒 第4季][Yi Nian Yong Heng 4th Season][2026][17-22][AVC][GB][1080P]',
      ]
      log('episodeInfo', JSON.stringify(await js(`${JSON.stringify(titles)}.map((t) => episodeInfo(t))`)))
      log('sameEpisode', JSON.stringify(await js(`[sameEpisode('[ANi] X - 09 [1080P]', 9), sameEpisode('[X][09][1080p]', 9), sameEpisode('[X] Y - 19 [1080p]', 9), sameEpisode('[X][1080p][09v2]', 9), sameEpisode('X 第09話', 9), sameEpisode('X - 109 [1080P]', 9)]`)))
      log('danger names', JSON.stringify(await js(`['a.mp4', 'b.exe', '第01集.mp4.exe', 'c.MKV  .scr', 'd.lnk', 'e.zip', 'f.ass'].map((n) => [n, isDangerousName(n), isDisguisedName(n), isArchiveName(n)])`)))

      // 2. tracker 清單、固定連線埠
      log('trackers before', JSON.stringify(await js('window.hana.net.info()')))
      log('refresh trackers', await js('window.hana.net.refreshTrackers()'))
      log('trackers after', JSON.stringify(await js('window.hana.net.info()')), 'saved file', fs.existsSync(path.join(out, 'data', 'trackers.json')))
      log('settings port', await js('window.store.settings().port'))

      // 3. 下載清單：假的威脅任務、.exe 任務按「開啟」
      await go('#/downloads')
      await waitFor(wc, 'document.querySelectorAll(".task").length >= 2', 10000)
      log('threat warn', await js('document.querySelector(".task-warn.threat")?.textContent || "none"'))
      await js('[...document.querySelectorAll(".task")].find((t) => /setup\\.exe/.test(t.textContent)).querySelector(".t-open").click()')
      await waitFor(wc, '!!document.querySelector("#toast.show")', 5000)
      log('open exe toast', await js('document.querySelector("#toast").textContent'))
      await shot(win, 'safety-1-downloads')
      for (const id of ['fakethreat', 'fakeexe']) await js(`window.hana.dl.remove(${JSON.stringify(id)}, false)`)

      // 4. 列表的做種提示
      await go('#/browse?sort=2&mode=list')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10', 30000)
      log('seed hints on page 1', await js('JSON.stringify([...document.querySelectorAll(".seed-hint")].reduce((m, e) => (m[e.textContent] = (m[e.textContent] || 0) + 1, m), {}))'))

      // 5. 含執行檔的資源：遊戲分類找一個有 .exe 的，只讀種子資訊、不下載
      await go('#/browse?sort=17')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 5', 30000)
      let found = false
      for (let i = 0; i < 12 && !found; i++) {
        await js(`document.querySelectorAll(".res")[${i}].querySelector(".dl-btn").click()`)
        const ok = await waitFor(wc, '!!document.querySelector(".file-pick") || !!document.querySelector(".dl-body .error")', 40000)
        const lvl = ok ? await js('document.querySelector(".safety")?.className || ""') : ''
        if (/danger|disguise|caution/.test(lvl)) {
          found = true
          log('game resource', await js('document.querySelector(".dl-title").textContent'))
          log('safety banner', lvl, await js('document.querySelector(".safety").textContent'))
          log('danger rows', await js('document.querySelectorAll(".file-row.danger").length'), 'checked danger rows', await js('document.querySelectorAll(".file-row.danger input:checked").length'), 'total rows', await js('document.querySelectorAll(".file-row").length'))
          await shot(win, 'safety-2-dialog')
        }
        await js('document.querySelector(".modal .cancel")?.click()')
        await sleep(300)
      }
      log('found resource with exe', found)

      // 6. 下載很慢 → 建議換版本：挑一個 0 人做種、不是剛發佈的單集
      await go('#/search?k=' + encodeURIComponent('1080p'))
      await waitFor(wc, 'document.querySelectorAll(".res").length > 20', 30000)
      const slowPick = await js(`(() => {
        const rows = [...document.querySelectorAll('.res')].filter((r) => r.querySelector('.seed-hint.none') && !/合集/.test(r.textContent))
        const r = rows[0]
        if (!r) return null
        r.querySelector('.dl-btn').click()
        return r.querySelector('.res-title').textContent
      })()`)
      log('slow pick', slowPick)
      if (slowPick) {
        const ok = await waitFor(wc, '!!document.querySelector(".file-pick")', 120000)
        if (ok) {
          await js('document.querySelector(".modal .start").click()')
          await go('#/downloads')
          const slow = await waitFor(wc, '!!document.querySelector(".task-warn.slow")', 120000)
          log('slow warning shown', slow, await js('document.querySelector(".task-info")?.textContent'))
          if (slow) {
            await shot(win, 'safety-3-slow')
            await js('document.querySelector(".task-warn .alt-now").click()')
            await waitFor(wc, '!!document.querySelector(".alt-list .res") || !!document.querySelector(".alt-list .center")', 60000)
            log('alternatives kw', await js('document.querySelector(".alt-kw").value + " / ep " + document.querySelector(".alt-ep").value'))
            log('alternatives', await js('[...document.querySelectorAll(".alt-list .res")].slice(0, 5).map((r) => r.querySelector(".stat.seed").textContent + " " + r.querySelector(".res-title").textContent).join("\\n") || document.querySelector(".alt-list").textContent'))
            await shot(win, 'safety-4-alternatives')
            await js('document.querySelector(".modal .cancel").click()')
          }
          const ids = await js('window.hana.dl.list().then((l) => l.map((j) => j.id))')
          for (const id of ids) await js(`window.hana.dl.remove(${JSON.stringify(id)}, true)`)
        }
      }

      // 7. 下載完成 → 防毒掃描：挑一個小的、做種多的
      await go('#/browse?sort=4&mode=list')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10', 30000)
      const smallPick = await js(`(() => {
        const mb = (t) => { const m = /([\\d.]+)\\s*(KB|MB|GB)/i.exec(t); return m ? Number(m[1]) * ({ KB: 1 / 1024, MB: 1, GB: 1024 })[m[2].toUpperCase()] : 1e9 }
        const r = [...document.querySelectorAll('.res')].filter((r) => Number(r.querySelector('.stat.seed').textContent) >= 3).sort((a, b) => mb(a.querySelector('.size').textContent) - mb(b.querySelector('.size').textContent))[0]
        if (!r) return null
        r.querySelector('.dl-btn').click()
        return r.querySelector('.size').textContent + ' ' + r.querySelector('.res-title').textContent
      })()`)
      log('small pick', smallPick)
      if (smallPick && (await waitFor(wc, '!!document.querySelector(".file-pick")', 120000))) {
        await js('document.querySelector(".modal .start").click()')
        await go('#/downloads')
        const scanned = await waitFor(wc, '/防毒掃描|Defender/.test(document.querySelector(".task")?.textContent || "")', 300000)
        await sleep(3000)
        log('after finish', scanned, await js('document.querySelector(".task-state")?.textContent'), await js('document.querySelector(".task-info")?.textContent'))
        await shot(win, 'safety-5-scanned')
        const ids = await js('window.hana.dl.list().then((l) => l.map((j) => j.id))')
        for (const id of ids) await js(`window.hana.dl.remove(${JSON.stringify(id)}, true)`)
      }
      await sleep(1000)
      const left = fs.existsSync(path.join(out, 'downloads')) ? fs.readdirSync(path.join(out, 'downloads')) : []
      log('files left', JSON.stringify(left))

      await go('#/settings')
      await sleep(1500)
      log('settings net', await js('document.querySelector(".net-port").textContent + " | " + document.querySelector(".trk-info").textContent'))
      await js('document.querySelector(".net-port").scrollIntoView()')
      await shot(win, 'safety-6-settings')
    }

    // 輸入框能不能打字：用真的鍵盤事件（sendInputEvent）打字，再讀值
    if (only === 'typing') {
      wc.focus()
      const typeInto = async (sel, text) => {
        const r = await js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: Math.round(b.left + 20), y: Math.round(b.top + b.height / 2), top: document.elementFromPoint(b.left + 20, b.top + b.height / 2)?.className || '' } })()`)
        if (!r) return 'no element'
        await sleep(300)
        wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 })
        wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 })
        await sleep(200)
        const focused = await js('document.activeElement?.className || document.activeElement?.tagName')
        await js(`document.querySelector(${JSON.stringify(sel)}).select?.()`)
        for (const ch of text) {
          wc.sendInputEvent({ type: 'keyDown', keyCode: ch })
          wc.sendInputEvent({ type: 'char', keyCode: ch })
          wc.sendInputEvent({ type: 'keyUp', keyCode: ch })
          await sleep(40)
        }
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Backspace' })
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Backspace' })
        await sleep(300)
        return JSON.stringify({ topElement: r.top, focused, value: await js(`document.querySelector(${JSON.stringify(sel)}).value`), hash: await js('location.hash') })
      }
      await go('#/search')
      await sleep(1500)
      log('search page', await typeInto('.search-box input', 'abcx'))
      await go('#/search?k=' + encodeURIComponent('ANi'))
      await waitFor(wc, 'document.querySelectorAll(".res").length > 3', 30000)
      log('search results page', await typeInto('.search-box input', 'abcx'))
      await go('#/week')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 3', 30000)
      await js('document.querySelector(".grid .card").click()')
      await waitFor(wc, 'document.querySelector(".kw-input")?.value', 60000)
      log('anime kw input', await typeInto('.kw-input', 'abcx'))
      // 播放頁之後再回來打字（播放頁有全域鍵盤處理）
      await go('#/browse?sort=2&y=2025&s=0&t=movie')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 3', 30000)
      await js('document.querySelector(".grid .card").click()')
      await waitFor(wc, 'document.querySelector(".kw-input")?.value', 60000)
      log('movie kw input', await typeInto('.kw-input', 'abcx'))
      await go('#/settings')
      await sleep(1000)
      log('settings number', await typeInto('.settings .num.down', '12x'))
    }

    // 分類 → 動畫：作品（年份、季度、類型）
    if (only === 'works') {
      const count = () => js('document.querySelectorAll(".grid .card").length')
      const head = () => js('document.querySelector(".hint-line")?.textContent')
      await go('#/browse?sort=2')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 5', 30000)
      log('this season', await count(), await head(), await js('[...document.querySelectorAll(".grid .card .name")].slice(0,5).map(x=>x.textContent).join(" / ")'))
      await shot(win, 'works-1-season')
      await go('#/browse?sort=2&y=2025&s=0&t=movie')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 5', 60000)
      log('2025 movies', await count(), await head(), await js('[...document.querySelectorAll(".grid .card .name")].slice(0,5).map(x=>x.textContent).join(" / ")'))
      await shot(win, 'works-2-movies')
      await go('#/browse?sort=2&y=2024&s=4&o=score')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 5', 30000)
      log('2024 spring by score', await count(), await js('[...document.querySelectorAll(".grid .card")].slice(0,4).map(c=>c.querySelector(".name").textContent+" "+(c.querySelector(".score")?.textContent||"")).join(" / ")'))
      await go('#/browse?sort=2&y=2025&s=0&t=movie')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 5', 30000)
      await js('document.querySelector(".grid .card").click()')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 0 || !!document.querySelector(".feed-foot .center.muted")', 60000)
      log('movie page kw', await js('document.querySelector(".kw-input").value'), 'rows', await js('document.querySelectorAll(".res").length'), 'tab', await js('document.querySelector("[data-tab].active")?.dataset.tab'))
      await shot(win, 'works-3-movie-page')
      await go('#/browse?sort=2&mode=list')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10', 30000)
      log('list mode rows', await js('document.querySelectorAll(".res").length'))
      await go('#/browse?sort=3')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10', 30000)
      log('manga rows', await js('document.querySelectorAll(".res").length'), 'mode tabs shown', await js('!!document.querySelector(".mode-tabs")'))
    }

    if (!only || only === 'pages') {
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10 && document.querySelectorAll(".card img").length > 0')
      log('home rows', await js('document.querySelectorAll(".res").length'), 'cards', await js('document.querySelectorAll(".card").length'))
      await shot(win, '01-home')

      await go('#/browse?sort=2')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10')
      log('browse rows', await js('document.querySelectorAll(".res").length'), 'teams in select', await js('document.querySelectorAll(".team-select option").length'))
      await shot(win, '02-browse')

      await go('#/browse?sort=31&team=657')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 3 || !!document.querySelector(".center.muted")')
      log('browse 31/657 rows', await js('document.querySelectorAll(".res").length'), await js('[...document.querySelectorAll(".res-meta .team")].slice(0,3).map(x=>x.textContent).join(",")'))

      await go('#/week')
      await waitFor(wc, 'document.querySelectorAll(".grid .card").length > 3')
      await shot(win, '03-week')
      const first = await js('document.querySelector(".grid .card .name").textContent')
      log('week first', first)
      await js('document.querySelector(".grid .card").click()')
      await waitFor(wc, 'document.querySelectorAll(".res").length > 0 || !!document.querySelector(".center.muted")', 40000)
      log('anime kw', await js('document.querySelector(".kw-input").value'), 'rows', await js('document.querySelectorAll(".res").length'))
      await shot(win, '04-anime')

      await go('#/search?k=' + encodeURIComponent('葬送的芙莉蓮'))
      await waitFor(wc, 'document.querySelectorAll(".res").length > 10')
      log('search rows', await js('document.querySelectorAll(".res").length'))
      await shot(win, '05-search')

      const p = await js('decodeURIComponent(document.querySelector(".res-title").getAttribute("href").split("p=")[1])')
      await go('#/topic?p=' + encodeURIComponent(p))
      await waitFor(wc, '!!document.querySelector(".topic-title")')
      log('topic', await js('document.querySelector(".topic-title").textContent'), 'files', await js('document.querySelectorAll(".file-item").length'))
      await shot(win, '06-topic')
      await js('document.querySelector(".nfo")?.scrollIntoView()')
      await shot(win, '06b-topic-nfo')

      await go('#/settings')
      await shot(win, '08-settings')
    }

    if (only === 'settings') {
      await go('#/settings')
      await waitFor(wc, '!!document.querySelector(".changelog .note-card")', 15000)
      await shot(win, '08-settings')
    }

    if (!only || only === 'download') {
      // 下載對話框：找一個小的單集資源
      await go('#/search?k=' + encodeURIComponent('ANi 1080P'))
      await waitFor(wc, 'document.querySelectorAll(".res").length > 5')
      await js('document.querySelector(".dl-btn").click()')
      const ok = await waitFor(wc, '!!document.querySelector(".file-pick")', 60000)
      log('dialog files ok', ok, await js('document.querySelector(".pick-summary")?.textContent || document.querySelector(".dl-body")?.textContent'))
      await shot(win, '07-download-dialog')
      if (ok) {
        await js('document.querySelector(".start").click()')
        await waitFor(wc, '!!document.querySelector("#toast.show")')
        await go('#/downloads')
        const reached = await waitFor(wc, 'document.querySelector(".task-state")?.textContent === "下載中"', 30000)
        await sleep(4000)
        log('task state', await js('document.querySelector(".task-state")?.textContent'), await js('document.querySelector(".task-info")?.textContent'), 'reached', reached)
        await shot(win, '09-downloads')
        // 暫停 → 繼續 → 刪除（含檔案）
        await js('document.querySelector(".t-toggle").click()')
        await waitFor(wc, 'document.querySelector(".task-state")?.textContent === "已暫停"', 10000)
        log('after pause', await js('document.querySelector(".task-state")?.textContent'))
        await js('document.querySelector(".t-remove").click()')
        await waitFor(wc, '!!document.querySelector("#cb-extra")')
        await js('document.querySelector("#cb-extra").checked = true; document.querySelector(".modal .ok").click()')
        await waitFor(wc, '!document.querySelector(".task")', 10000)
        log('tasks left', await js('document.querySelectorAll(".task").length'))
        const left = fs.existsSync(path.join(out, 'downloads')) ? fs.readdirSync(path.join(out, 'downloads')) : []
        log('files left in downloads', JSON.stringify(left))
      }
    }
  } catch (e) {
    log('FAILED', e.stack || e)
  }
  log('console errors', JSON.stringify(errors.slice(0, 10)))
  app.quit()
})
