const { contextBridge, ipcRenderer } = require('electron');

let runtimeConfig = { isDesktop: true, isPackaged: false, version: '1.0.0', serverUrl: null };
try {
  const fetched = ipcRenderer.sendSync('app:getRuntimeConfigSync');
  if (fetched && typeof fetched === 'object') {
    runtimeConfig = fetched;
  }
} catch {
  // Fallback to defaults if synchronous config probe fails
}

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  isPackaged: Boolean(runtimeConfig.isPackaged),
  appVersion: runtimeConfig.version || '1.0.0',
  serverUrl: runtimeConfig.serverUrl || null,
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getServerUrl: () => ipcRenderer.invoke('config:getServerUrl'),
  setServerUrl: (apiUrl) => ipcRenderer.invoke('config:setServerUrl', apiUrl),
  getUpdateStatus: () => ipcRenderer.invoke('updater:getStatus'),
  setUpdateFeedUrl: (feedUrl) => ipcRenderer.invoke('updater:setFeedUrl', feedUrl),
  checkForUpdates: () => ipcRenderer.invoke('updater:checkForUpdates'),
  downloadUpdate: () => ipcRenderer.invoke('updater:downloadUpdate'),
  installUpdate: () => ipcRenderer.invoke('updater:installUpdate'),
  onUpdateEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:update-event', listener);
    return () => ipcRenderer.removeListener('desktop:update-event', listener);
  },
  isWindowFocused: () => ipcRenderer.invoke('desktop:isWindowFocused'),
  focusWindow: () => ipcRenderer.invoke('desktop:focusWindow'),
  setUnreadBadge: (count, dataUrl = null) =>
    ipcRenderer.invoke('desktop:setUnreadBadge', { count: Number(count || 0), dataUrl }),
  getMediaAccessStatus: () => ipcRenderer.invoke('desktop:getMediaAccessStatus'),
  getBackgroundPrefs: () => ipcRenderer.invoke('desktop:getBackgroundPrefs'),
  setBackgroundTray: (enabled) => ipcRenderer.invoke('desktop:setBackgroundTray', Boolean(enabled)),
  setSoundPref: (enabled) => ipcRenderer.invoke('desktop:setSoundPref', Boolean(enabled)),
  getDisplaySources: () => ipcRenderer.invoke('desktop:getDisplaySources'),
  selectDisplaySource: (sourceId) => ipcRenderer.invoke('desktop:selectDisplaySource', sourceId),
  onNavigateRequest: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:navigate', listener);
    return () => ipcRenderer.removeListener('desktop:navigate', listener);
  },
  onTraySoundPrefChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:sound-pref-changed', listener);
    return () => ipcRenderer.removeListener('desktop:sound-pref-changed', listener);
  },
  onTrayBackgroundPrefChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:tray-pref-changed', listener);
    return () => ipcRenderer.removeListener('desktop:tray-pref-changed', listener);
  },
  playNotificationSound: (meta = {}) =>
    ipcRenderer.invoke('desktop:playSound', {
      messageId: meta?.messageId || null,
      volume: meta?.volume !== undefined ? Number(meta.volume) : 0.45,
    }),
  sendDesktopNotification: (title, body, meta = {}) =>
    ipcRenderer.invoke('desktop:notify', {
      title,
      body,
      conversationId: meta?.conversationId || null,
      messageId: meta?.messageId || null,
      callId: meta?.callId || null,
      callType: meta?.callType || null,
      kind: meta?.kind || 'message',
      playSound: Boolean(meta?.playSound),
      soundVolume: meta?.soundVolume !== undefined ? Number(meta.soundVolume) : 0.45,
    }),
  onNotificationClick: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:notification-clicked', listener);
    return () => ipcRenderer.removeListener('desktop:notification-clicked', listener);
  },
  onWindowFocusChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:window-focus', listener);
    return () => ipcRenderer.removeListener('desktop:window-focus', listener);
  },
  onPowerEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:power-event', listener);
    return () => ipcRenderer.removeListener('desktop:power-event', listener);
  },
});
