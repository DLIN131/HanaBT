// 紀錄（追番、搜尋紀錄、設定…）存在程式資料夾的 data/hanabt-data.json，由主程序寫檔
;(() => {
  const data = window.hana.load() || {}
  window.store = {
    get: (k, def) => (k in data ? data[k] : def),
    set: (k, v) => {
      data[k] = v
      return window.hana.set(k, v)
    },
    settings: () => data.settings,
    setSettings: async (patch) => {
      data.settings = await window.hana.set('settings', patch)
      return data.settings
    },
  }
})()
