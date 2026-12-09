const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('znkDesktop', {
  isDesktop: true,
  platform: process.platform,
  electron: process.versions.electron,
  notify: (payload) => ipcRenderer.send('znk:notify', payload),
  openExternal: (url) => ipcRenderer.send('znk:open-external', url),
  focus: () => ipcRenderer.send('znk:focus'),
});
