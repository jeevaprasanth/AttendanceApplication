const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('soundBridge', {
  onPlay: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload || {});
    ipcRenderer.on('sound:play', listener);
    return () => ipcRenderer.removeListener('sound:play', listener);
  },
});
