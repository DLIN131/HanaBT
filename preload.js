// 頁面不能直接碰網路（CORS）和檔案系統，透過這裡跟主程序要
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('hana', {
  get: (url) => ipcRenderer.invoke('site:get', url),
  resolve: (src) => ipcRenderer.invoke('site:resolve', src),
  load: () => ipcRenderer.sendSync('store:load'),
  set: (key, value) => ipcRenderer.invoke('store:set', key, value),
  pickDir: (current) => ipcRenderer.invoke('dialog:dir', current),
  external: (url) => ipcRenderer.invoke('shell:external', url),
  openDir: (dir) => ipcRenderer.invoke('shell:dir', dir),
  dl: {
    add: (src) => ipcRenderer.invoke('dl:add', src),
    list: () => ipcRenderer.invoke('dl:list'),
    pause: (id) => ipcRenderer.invoke('dl:pause', id),
    resume: (id) => ipcRenderer.invoke('dl:resume', id),
    remove: (id, withFiles) => ipcRenderer.invoke('dl:remove', id, withFiles),
    open: (id) => ipcRenderer.invoke('dl:open', id),
    folder: (id) => ipcRenderer.invoke('dl:folder', id),
    onUpdate: (fn) => ipcRenderer.on('dl:update', (_e, list) => fn(list)),
  },
  update: {
    supported: () => ipcRenderer.invoke('update:supported'),
    version: () => ipcRenderer.invoke('update:version'),
    check: () => ipcRenderer.invoke('update:check'),
    changelog: () => ipcRenderer.invoke('update:changelog'),
    download: (url, onProgress) => {
      const listener = (_e, p) => onProgress(p)
      ipcRenderer.on('update:progress', listener)
      return ipcRenderer.invoke('update:download', url).finally(() => ipcRenderer.removeListener('update:progress', listener))
    },
    install: () => ipcRenderer.invoke('update:install'),
  },
})
