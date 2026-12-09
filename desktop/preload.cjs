const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('znkDesktop', {
  isDesktop: true,
  platform: process.platform,
  electron: process.versions.electron,
  notify: (payload) => ipcRenderer.send('znk:notify', payload),
  openExternal: (url) => ipcRenderer.send('znk:open-external', url),
  focus: () => ipcRenderer.send('znk:focus'),
  minimizeWindow: () => ipcRenderer.send('znk:window-minimize'),
  toggleMaximizeWindow: () => ipcRenderer.send('znk:window-toggle-maximize'),
  closeWindow: () => ipcRenderer.send('znk:window-close'),
  getWindowState: () => ipcRenderer.invoke('znk:window-state'),
  onWindowState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('znk:window-state', listener);
    return () => ipcRenderer.removeListener('znk:window-state', listener);
  },
});
