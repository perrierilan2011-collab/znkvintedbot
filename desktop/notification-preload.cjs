const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('znkNotification', {
  onAdd: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('znk:notification:add', listener);
    return () => ipcRenderer.removeListener('znk:notification:add', listener);
  },
  onClear: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = () => callback();
    ipcRenderer.on('znk:notification:clear', listener);
    return () => ipcRenderer.removeListener('znk:notification:clear', listener);
  },
  resize: (height) => ipcRenderer.send('znk:notification:resize', height),
  dismiss: (id) => ipcRenderer.send('znk:notification:dismiss', id),
  open: (payload) => ipcRenderer.send('znk:notification:open', payload),
  ready: () => ipcRenderer.send('znk:notification:ready'),
});
