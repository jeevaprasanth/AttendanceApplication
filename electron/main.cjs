const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  ipcMain,
  nativeImage,
  Notification,
  powerMonitor,
  session,
  shell,
  systemPreferences,
} = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  // electron-updater optional fallback when not installed in dev environment
}

const GITHUB_UPDATE_CONFIG = {
  provider: 'github',
  owner: 'jeevaprasanth',
  repo: 'AttendanceApplication',
};

const UPDATE_STATE = {
  status: 'idle', // idle | checking | available | not-available | downloading | downloaded | error
  currentVersion: app.getVersion(),
  availableVersion: null,
  releaseNotes: '',
  progress: 0,
  lastCheckedAt: null,
  error: null,
  provider: 'github',
  repository: 'jeevaprasanth/AttendanceApplication',
  feedUrl: null,
};

function sendUpdateEvent(patch = {}) {
  Object.assign(UPDATE_STATE, patch, { currentVersion: app.getVersion() });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:update-event', { ...UPDATE_STATE });
  }
}

function isAllowedUpdateFeedUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    // Reject placeholder example hostnames so clients never show false status
    if (/\.example$/i.test(parsed.hostname)) return false;
    if (parsed.protocol === 'https:') return true;
    if (!app.isPackaged && parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function logUpdater(level, message, extra = null) {
  const line = `[${new Date().toISOString()}] [${level}] ${message}${extra ? ` | ${extra}` : ''}`;
  if (level === 'ERROR') console.error(`[AutoUpdater] ${line}`);
  else console.log(`[AutoUpdater] ${line}`);
  try {
    const logPath = path.join(app.getPath('userData'), 'updater.log');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, `${line}\n`, 'utf8');
  } catch {
    // Ignore log file write errors
  }
}

function formatUpdaterError(err) {
  const raw = String(err?.message || err || 'Unknown updater error.');
  if (/ERR_TIMED_OUT|ETIMEDOUT|timed?\s*out/i.test(raw)) {
    return 'Connection to GitHub Releases timed out (net::ERR_TIMED_OUT). Check internet, DNS, proxy, or firewall access to github.com and objects.githubusercontent.com, then try again.';
  }
  if (/ERR_INTERNET_DISCONNECTED|ENOTFOUND|ERR_NAME_NOT_RESOLVED/i.test(raw)) {
    return 'Unable to reach github.com. Verify internet connectivity and DNS resolution, then try again.';
  }
  if (/ERR_PROXY|407/i.test(raw)) {
    return 'Proxy authentication or connection failed while checking GitHub Releases. Contact IT Support.';
  }
  if (/CERT_|SSL|TLS/i.test(raw)) {
    return 'Secure TLS connection to GitHub Releases failed. Verify system date/time and corporate SSL certificates.';
  }
  return raw;
}

function initAutoUpdater() {
  if (!autoUpdater) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.requestHeaders = { 'Cache-Control': 'no-cache' };
  autoUpdater.logger = {
    info: (m) => logUpdater('INFO', String(m)),
    warn: (m) => logUpdater('WARN', String(m)),
    error: (m) => logUpdater('ERROR', String(m)),
    debug: () => {},
  };

  const envFeed = process.env.ATTENDFLOW_UPDATE_URL;
  if (envFeed && isAllowedUpdateFeedUrl(envFeed)) {
    try {
      autoUpdater.setFeedURL({ provider: 'generic', url: envFeed.trim() });
      UPDATE_STATE.provider = 'generic';
      UPDATE_STATE.feedUrl = envFeed.trim();
      logUpdater('INFO', `Configured generic feed URL: ${UPDATE_STATE.feedUrl}`);
    } catch (err) {
      logUpdater('WARN', 'Could not apply env feed URL', err?.message || String(err));
    }
  } else {
    try {
      autoUpdater.setFeedURL(GITHUB_UPDATE_CONFIG);
      UPDATE_STATE.provider = 'github';
      UPDATE_STATE.feedUrl = `https://github.com/${GITHUB_UPDATE_CONFIG.owner}/${GITHUB_UPDATE_CONFIG.repo}/releases`;
      logUpdater('INFO', `Configured GitHub Releases provider: ${GITHUB_UPDATE_CONFIG.owner}/${GITHUB_UPDATE_CONFIG.repo} (current=v${app.getVersion()})`);
    } catch (err) {
      logUpdater('WARN', 'Could not configure GitHub Releases provider', err?.message || String(err));
    }
  }

  autoUpdater.on('checking-for-update', () => {
    sendUpdateEvent({ status: 'checking', error: null });
  });
  autoUpdater.on('update-available', (info) => {
    sendUpdateEvent({
      status: 'available',
      availableVersion: info?.version || null,
      releaseNotes: Array.isArray(info?.releaseNotes)
        ? info.releaseNotes.map((n) => n?.note || '').join('\n')
        : String(info?.releaseNotes || ''),
      lastCheckedAt: new Date().toISOString(),
      error: null,
    });
  });
  autoUpdater.on('update-not-available', () => {
    sendUpdateEvent({
      status: 'not-available',
      availableVersion: app.getVersion(),
      lastCheckedAt: new Date().toISOString(),
      progress: 0,
      error: null,
    });
  });
  autoUpdater.on('download-progress', (p) => {
    sendUpdateEvent({
      status: 'downloading',
      progress: Math.round(Number(p?.percent || 0)),
      error: null,
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateEvent({
      status: 'downloaded',
      availableVersion: info?.version || UPDATE_STATE.availableVersion,
      progress: 100,
      error: null,
    });
  });
  autoUpdater.on('error', (err) => {
    sendUpdateEvent({
      status: 'error',
      lastCheckedAt: new Date().toISOString(),
      error: err?.message || 'Update check failed.',
    });
  });
}

let mainWindow = null;
let appTray = null;
let isQuitting = false;
let soundWindow = null;
let soundWindowReadyPromise = null;
let pendingDisplaySourceId = null;
let pendingDisplaySourceSetAt = 0;
const playedSoundMessageIds = new Set();
let lastSoundPlayedAt = 0;
let cachedWinNotifAllowed = { checkedAt: 0, allowed: true };

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.attendflow.enterprise');
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
}

function normalizeServerUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    // Normalize base API URL: ensure trailing /api if caller entered bare host:port
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${parsed.origin}/api`;
    }
    return trimmed;
  } catch {
    return null;
  }
}

function getConfigSearchPaths() {
  const paths = [];
  try {
    paths.push(path.join(app.getPath('userData'), 'server-config.json'));
  } catch {
    // Ignore if userData not ready
  }
  try {
    paths.push(path.join(path.dirname(app.getPath('exe')), 'server-config.json'));
  } catch {
    // Ignore
  }
  if (process.resourcesPath) {
    paths.push(path.join(process.resourcesPath, 'server-config.json'));
  }
  paths.push(path.join(__dirname, '../server-config.json'));
  return paths;
}

const DEFAULT_CENTRAL_API_URL = 'http://192.168.188.44:4050/api';

function readConfiguredServerUrl() {
  const envUrl = normalizeServerUrl(process.env.ATTENDFLOW_API_URL);
  if (envUrl) return envUrl;

  for (const candidate of getConfigSearchPaths()) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      const candidateUrl = normalizeServerUrl(parsed.apiUrl || parsed.serverUrl);
      if (candidateUrl) return candidateUrl;
    } catch {
      // Ignore malformed config file and check next candidate
    }
  }
  return app.isPackaged ? DEFAULT_CENTRAL_API_URL : null;
}

function writeUserServerUrl(apiUrl) {
  const userConfigPath = path.join(app.getPath('userData'), 'server-config.json');
  if (!apiUrl) {
    if (fs.existsSync(userConfigPath)) {
      fs.unlinkSync(userConfigPath);
    }
    return null;
  }
  const normalized = normalizeServerUrl(apiUrl);
  if (!normalized) {
    throw new Error('Please enter a valid http:// or https:// server URL.');
  }
  fs.mkdirSync(path.dirname(userConfigPath), { recursive: true });
  fs.writeFileSync(userConfigPath, JSON.stringify({ apiUrl: normalized }, null, 2), 'utf8');
  return normalized;
}

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../build/icon.png'),
    process.resourcesPath ? path.join(process.resourcesPath, 'icon.ico') : null,
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p));
}

function getDesktopPrefsPath() {
  return path.join(app.getPath('userData'), 'desktop-prefs.json');
}

function readDesktopPrefs() {
  const defaults = {
    backgroundTrayEnabled: true,
    shownTrayNotice: false,
    notificationSoundEnabled: true,
  };
  try {
    const filePath = getDesktopPrefsPath();
    if (!fs.existsSync(filePath)) return defaults;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      backgroundTrayEnabled:
        parsed?.backgroundTrayEnabled !== undefined ? Boolean(parsed.backgroundTrayEnabled) : true,
      shownTrayNotice: Boolean(parsed?.shownTrayNotice),
      notificationSoundEnabled:
        parsed?.notificationSoundEnabled !== undefined ? Boolean(parsed.notificationSoundEnabled) : true,
    };
  } catch {
    return defaults;
  }
}

function writeDesktopPrefs(patch) {
  const next = { ...readDesktopPrefs(), ...patch };
  try {
    const filePath = getDesktopPrefsPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Ignore disk write failure
  }
  return next;
}

function showAndFocusMainWindow(navigatePage = null) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.flashFrame(false);
  if (navigatePage) {
    mainWindow.webContents.send('desktop:navigate', { page: navigatePage });
  }
}

function refreshTrayMenu() {
  if (!appTray || appTray.isDestroyed()) return;
  const prefs = readDesktopPrefs();
  const menu = Menu.buildFromTemplate([
    {
      label: 'Open AttendFlow',
      click: () => showAndFocusMainWindow(null),
    },
    {
      label: 'Open Chat',
      click: () => showAndFocusMainWindow('user-chat'),
    },
    { type: 'separator' },
    {
      label: 'Notification Sound',
      type: 'checkbox',
      checked: prefs.notificationSoundEnabled,
      click: (item) => {
        const updated = writeDesktopPrefs({ notificationSoundEnabled: Boolean(item.checked) });
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('desktop:sound-pref-changed', {
            enabled: updated.notificationSoundEnabled,
          });
        }
        refreshTrayMenu();
      },
    },
    {
      label: 'Keep Running in Background',
      type: 'checkbox',
      checked: prefs.backgroundTrayEnabled,
      click: (item) => {
        const updated = writeDesktopPrefs({ backgroundTrayEnabled: Boolean(item.checked) });
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('desktop:tray-pref-changed', {
            enabled: updated.backgroundTrayEnabled,
          });
        }
        refreshTrayMenu();
      },
    },
    {
      label: 'Start AttendFlow with Windows',
      type: 'checkbox',
      checked: Boolean(app.getLoginItemSettings?.().openAtLogin),
      click: (item) => {
        try {
          app.setLoginItemSettings({ openAtLogin: Boolean(item.checked) });
        } catch {
          // ignore on unsupported platforms
        }
        refreshTrayMenu();
      },
    },
    {
      label: 'Check for Updates',
      click: () => {
        if (autoUpdater) {
          autoUpdater.checkForUpdates().catch(() => {});
        }
        showAndFocusMainWindow(null);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit AttendFlow',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  appTray.setContextMenu(menu);
}

function ensureSystemTray() {
  if (appTray && !appTray.isDestroyed()) {
    refreshTrayMenu();
    return appTray;
  }
  const iconPath = resolveAppIcon();
  if (!iconPath) return null;
  try {
    appTray = new Tray(iconPath);
    appTray.setToolTip('AttendFlow — Enterprise Attendance & Chat');
    appTray.on('click', () => showAndFocusMainWindow(null));
    appTray.on('double-click', () => showAndFocusMainWindow(null));
    refreshTrayMenu();
    return appTray;
  } catch {
    return null;
  }
}

function createMainWindow() {
  const iconPath = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: 'AttendFlow — Enterprise Attendance Management',
    backgroundColor: '#0B1224',
    autoHideMenuBar: true,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
  });

  const devUrl = process.env.ELECTRON_START_URL || 'http://localhost:5173';
  const distIndex = path.join(__dirname, '../frontend/dist/index.html');
  const distDirUrl = `file:///${path.join(__dirname, '../frontend/dist').replace(/\\/g, '/')}`;

  let shown = false;
  const revealWindow = () => {
    if (!shown && mainWindow && !mainWindow.isDestroyed()) {
      shown = true;
      // Maximize before showing to avoid resize flicker; keeps title bar & taskbar visible
      if (!mainWindow.isMaximized()) {
        mainWindow.maximize();
      }
      mainWindow.show();
      mainWindow.focus();
      console.log('[Lifecycle] Main window maximized and shown.');
    }
  };

  mainWindow.once('ready-to-show', revealWindow);
  setTimeout(revealWindow, 2500);

  if (
    app.isPackaged ||
    process.env.NODE_ENV === 'production' ||
    process.argv.includes('--production')
  ) {
    if (fs.existsSync(distIndex)) {
      mainWindow.loadFile(distIndex);
    }
  } else {
    mainWindow.loadURL(devUrl).catch(() => {
      if (fs.existsSync(distIndex)) {
        mainWindow.loadFile(distIndex);
      }
    });
  }

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    logUpdater('WARN', `Renderer failed to load (${errorCode}): ${errorDescription}`, validatedURL);
    if (!app.isPackaged && String(validatedURL || '').startsWith(devUrl) && fs.existsSync(distIndex)) {
      mainWindow.loadFile(distIndex).catch(() => {});
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logUpdater('ERROR', `Renderer process gone: ${details?.reason || 'unknown'}`, `exitCode=${details?.exitCode}`);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const isAllowedDist =
      targetUrl.startsWith(distDirUrl) ||
      targetUrl.startsWith('file://') && targetUrl.toLowerCase().includes('/frontend/dist/');
    const isAllowedDev = !app.isPackaged && targetUrl.startsWith(devUrl);
    if (!isAllowedDist && !isAllowedDev) {
      event.preventDefault();
    }
  });

  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.flashFrame(false);
      mainWindow.webContents.send('desktop:window-focus', { focused: true, minimized: false });
    }
  });

  mainWindow.on('restore', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:window-focus', { focused: mainWindow.isFocused(), minimized: false });
      mainWindow.webContents.send('desktop:power-event', { type: 'restore', timestamp: Date.now() });
    }
  });

  mainWindow.on('minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:window-focus', { focused: false, minimized: true });
    }
  });

  mainWindow.on('blur', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:window-focus', { focused: false, minimized: mainWindow.isMinimized() });
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      ensureSystemTray();
      mainWindow.hide();
      console.log('[Lifecycle] Main window hidden to system tray — background notifications active.');
      return;
    }
    console.log('[Lifecycle] Explicit quit — exiting application.');
    if (soundWindow && !soundWindow.isDestroyed()) {
      soundWindow.destroy();
      soundWindow = null;
      soundWindowReadyPromise = null;
    }
    if (appTray && !appTray.isDestroyed()) {
      appTray.destroy();
      appTray = null;
    }
  });

  mainWindow.on('closed', () => {
    console.log('[Lifecycle] Main window closed.');
    mainWindow = null;
    if (soundWindow && !soundWindow.isDestroyed()) {
      soundWindow.destroy();
      soundWindow = null;
      soundWindowReadyPromise = null;
    }
  });
}

function checkWindowsNotificationsAllowed() {
  if (process.platform !== 'win32') return Promise.resolve(true);
  const now = Date.now();
  if (now - cachedWinNotifAllowed.checkedAt < 5000) {
    return Promise.resolve(cachedWinNotifAllowed.allowed);
  }
  return new Promise((resolve) => {
    const queryKey = (regPath, valueName) =>
      new Promise((done) => {
        execFile('reg.exe', ['query', regPath, '/v', valueName], { windowsHide: true, timeout: 800 }, (err, stdout) => {
          if (err || !stdout) return done(null);
          const match = String(stdout).match(/0x([0-9a-fA-F]+)/);
          done(match ? parseInt(match[1], 16) : null);
        });
      });

    Promise.all([
      queryKey('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications', 'ToastEnabled'),
      queryKey('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\com.attendflow.enterprise', 'Enabled'),
    ])
      .then(([globalToast, appEnabled]) => {
        const allowed = globalToast !== 0 && appEnabled !== 0;
        cachedWinNotifAllowed = { checkedAt: Date.now(), allowed };
        resolve(allowed);
      })
      .catch(() => {
        cachedWinNotifAllowed = { checkedAt: Date.now(), allowed: true };
        resolve(true);
      });
  });
}

function ensureSoundWindow() {
  if (soundWindow && !soundWindow.isDestroyed() && soundWindowReadyPromise) {
    return soundWindowReadyPromise;
  }
  const soundHtmlPath = path.join(__dirname, 'assets/sound-player.html');
  const soundMp3Path = path.join(__dirname, 'assets/message-notification.mp3');
  if (!fs.existsSync(soundHtmlPath) || !fs.existsSync(soundMp3Path)) {
    return Promise.resolve(null);
  }

  soundWindow = new BrowserWindow({
    width: 1,
    height: 1,
    show: false,
    skipTaskbar: true,
    focusable: false,
    transparent: true,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'assets/sound-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      devTools: false,
    },
  });

  soundWindowReadyPromise = new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve(soundWindow);
      }
    };
    soundWindow.webContents.once('did-finish-load', finish);
    soundWindow.loadFile(soundHtmlPath).catch(finish);
    setTimeout(finish, 1500);
  });

  soundWindow.on('closed', () => {
    soundWindow = null;
    soundWindowReadyPromise = null;
  });

  return soundWindowReadyPromise;
}

async function playBundledNotificationSound({ messageId = null, volume = 0.45 } = {}) {
  const numericId = messageId ? Number(messageId) : null;
  if (numericId && playedSoundMessageIds.has(numericId)) {
    return false;
  }
  const now = Date.now();
  if (now - lastSoundPlayedAt < 120) {
    return false;
  }

  const allowedByWin = await checkWindowsNotificationsAllowed();
  if (!allowedByWin) return false;

  if (numericId) {
    playedSoundMessageIds.add(numericId);
    if (playedSoundMessageIds.size > 400) {
      const oldest = playedSoundMessageIds.values().next().value;
      playedSoundMessageIds.delete(oldest);
    }
  }
  lastSoundPlayedAt = now;

  try {
    const win = await ensureSoundWindow();
    if (!win || win.isDestroyed()) return false;
    win.webContents.send('sound:play', { volume });
    return true;
  } catch {
    return false;
  }
}

app.on('second-instance', () => {
  console.log('[Lifecycle] Second instance detected — focusing existing window.');
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  if (!mainWindow.isMaximized()) mainWindow.maximize();
  mainWindow.focus();
});

ipcMain.on('app:getRuntimeConfigSync', (event) => {
  event.returnValue = {
    isDesktop: true,
    isPackaged: app.isPackaged,
    version: app.getVersion(),
    serverUrl: readConfiguredServerUrl(),
  };
});

ipcMain.handle('app:info', () => ({
  name: 'AttendFlow',
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  isDesktop: true,
  isPackaged: app.isPackaged,
  serverUrl: readConfiguredServerUrl(),
}));

ipcMain.handle('config:getServerUrl', () => readConfiguredServerUrl());

ipcMain.handle('config:setServerUrl', (_event, nextUrl) => writeUserServerUrl(nextUrl));

ipcMain.handle('updater:getStatus', () => ({
  ...UPDATE_STATE,
  currentVersion: app.getVersion(),
  isPackaged: app.isPackaged,
  updaterAvailable: Boolean(autoUpdater),
}));

ipcMain.handle('updater:setFeedUrl', (_event, rawUrl) => {
  if (!autoUpdater) {
    return { ok: false, error: 'Auto-updater is not available in this build.' };
  }
  if (!isAllowedUpdateFeedUrl(rawUrl)) {
    return { ok: false, error: 'Update feed URL must use HTTPS.' };
  }
  try {
    const clean = rawUrl.trim().replace(/\/+$/, '');
    autoUpdater.setFeedURL({ provider: 'generic', url: clean });
    UPDATE_STATE.feedUrl = clean;
    return { ok: true, feedUrl: clean };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to configure update feed URL.' };
  }
});

ipcMain.handle('updater:checkForUpdates', async () => {
  if (!autoUpdater) {
    sendUpdateEvent({
      status: 'error',
      lastCheckedAt: new Date().toISOString(),
      error: 'Auto-updater module is unavailable in this build.',
    });
    return { ok: false, ...UPDATE_STATE };
  }
  if (!app.isPackaged) {
    sendUpdateEvent({
      status: 'error',
      lastCheckedAt: new Date().toISOString(),
      error: 'Development mode: auto-update checks run only in the installed production AttendFlow app.',
    });
    return { ok: false, ...UPDATE_STATE };
  }
  try {
    let result;
    try {
      logUpdater('INFO', `Checking for updates (current=v${app.getVersion()}, provider=${UPDATE_STATE.provider})...`);
      result = await autoUpdater.checkForUpdates();
    } catch (firstErr) {
      if (/ERR_TIMED_OUT|ETIMEDOUT|timed?\s*out/i.test(String(firstErr?.message || ''))) {
        logUpdater('WARN', 'Initial update check timed out; retrying once after 1500ms...');
        await new Promise((r) => setTimeout(r, 1500));
        result = await autoUpdater.checkForUpdates();
      } else {
        throw firstErr;
      }
    }
    logUpdater('INFO', `Update check completed (latest=${result?.updateInfo?.version || 'none'})`);
    return { ok: true, ...UPDATE_STATE, checkedVersion: result?.updateInfo?.version || null };
  } catch (err) {
    const rawMsg = err?.message || 'Unable to check GitHub Releases for updates.';
    const friendlyMsg = formatUpdaterError(err);
    logUpdater('ERROR', 'Update check failed', rawMsg);
    sendUpdateEvent({ status: 'error', error: friendlyMsg, lastCheckedAt: new Date().toISOString() });
    return { ok: false, ...UPDATE_STATE };
  }
});

ipcMain.handle('updater:downloadUpdate', async () => {
  if (!autoUpdater || !app.isPackaged) {
    return { ok: false, error: 'Binary download is only available in packaged desktop releases.' };
  }
  try {
    sendUpdateEvent({ status: 'downloading', progress: 0, error: null });
    await autoUpdater.downloadUpdate();
    return { ok: true, ...UPDATE_STATE };
  } catch (err) {
    const message = err?.message || 'Failed to download update package.';
    sendUpdateEvent({ status: 'error', error: message });
    return { ok: false, error: message };
  }
});

ipcMain.handle('updater:installUpdate', () => {
  if (!autoUpdater || !app.isPackaged || UPDATE_STATE.status !== 'downloaded') {
    return { ok: false, error: 'No verified update package is ready to install.' };
  }
  isQuitting = true;
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
  return { ok: true };
});

ipcMain.handle('desktop:isWindowFocused', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  return Boolean(mainWindow.isFocused() && !mainWindow.isMinimized());
});

ipcMain.handle('desktop:focusWindow', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.flashFrame(false);
  return true;
});

ipcMain.handle('desktop:setUnreadBadge', (_event, payload = {}) => {
  const count = Math.max(0, Number(payload?.count || 0));
  const dataUrl = payload?.dataUrl || null;
  try {
    if (typeof app.setBadgeCount === 'function') {
      app.setBadgeCount(count);
    }
  } catch {
    // ignore on platforms without setBadgeCount
  }
  if (!mainWindow || mainWindow.isDestroyed() || typeof mainWindow.setOverlayIcon !== 'function') {
    return { ok: false };
  }
  try {
    if (count > 0 && dataUrl) {
      const img = nativeImage.createFromDataURL(String(dataUrl));
      mainWindow.setOverlayIcon(
        img.isEmpty() ? null : img,
        `${count} unread message${count === 1 ? '' : 's'}`
      );
    } else {
      mainWindow.setOverlayIcon(null, '');
    }
    return { ok: true, count };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('desktop:getMediaAccessStatus', () => {
  try {
    const mic = typeof systemPreferences?.getMediaAccessStatus === 'function'
      ? systemPreferences.getMediaAccessStatus('microphone')
      : 'unknown';
    const cam = typeof systemPreferences?.getMediaAccessStatus === 'function'
      ? systemPreferences.getMediaAccessStatus('camera')
      : 'unknown';
    return { microphone: mic, camera: cam };
  } catch {
    return { microphone: 'unknown', camera: 'unknown' };
  }
});

ipcMain.handle('desktop:getBackgroundPrefs', () => {
  const prefs = readDesktopPrefs();
  return {
    backgroundTrayEnabled: prefs.backgroundTrayEnabled,
    notificationSoundEnabled: prefs.notificationSoundEnabled,
    trayAvailable: Boolean(appTray && !appTray.isDestroyed()),
  };
});

ipcMain.handle('desktop:setBackgroundTray', (_event, enabled) => {
  const updated = writeDesktopPrefs({ backgroundTrayEnabled: Boolean(enabled) });
  refreshTrayMenu();
  return { backgroundTrayEnabled: updated.backgroundTrayEnabled };
});

ipcMain.handle('desktop:setSoundPref', (_event, enabled) => {
  const updated = writeDesktopPrefs({ notificationSoundEnabled: Boolean(enabled) });
  refreshTrayMenu();
  return { notificationSoundEnabled: updated.notificationSoundEnabled };
});

ipcMain.handle('desktop:selectDisplaySource', (event, sourceId) => {
  const frameUrl = event.senderFrame?.url || event.sender?.getURL() || '';
  if (!isAllowedMediaOrigin(frameUrl)) {
    throw new Error('Unauthorized screen capture selection origin.');
  }
  pendingDisplaySourceId = sourceId ? String(sourceId) : null;
  pendingDisplaySourceSetAt = Date.now();
  return { ok: Boolean(pendingDisplaySourceId), sourceId: pendingDisplaySourceId };
});

ipcMain.handle('desktop:getDisplaySources', async (event) => {
  const frameUrl = event.senderFrame?.url || event.sender?.getURL() || '';
  if (!isAllowedMediaOrigin(frameUrl)) {
    throw new Error('Unauthorized screen capture request origin.');
  }
  try {
    const rawSources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true,
    });
    const ownMediaId =
      mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.getMediaSourceId === 'function'
        ? mainWindow.getMediaSourceId()
        : '';

    const mapped = rawSources
      .filter((src) => Boolean(src?.id))
      .map((src) => {
        const isSelfWindow = Boolean(
          (ownMediaId && src.id === ownMediaId) ||
            (src.id.startsWith('window:') && /^AttendFlow/i.test(String(src.name || '')))
        );
        return {
          id: src.id,
          name: src.name || (src.id.startsWith('screen:') ? 'Display Screen' : 'Application Window'),
          kind: src.id.startsWith('screen:') ? 'screen' : 'window',
          isSelfWindow,
          thumbnailDataUrl:
            src.thumbnail && !src.thumbnail.isEmpty() ? src.thumbnail.toDataURL() : null,
          appIconDataUrl:
            src.appIcon && !src.appIcon.isEmpty() ? src.appIcon.toDataURL() : null,
        };
      });

    // Sort so screens appear first, then external windows, pushing AttendFlow's own window last
    mapped.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'screen' ? -1 : 1;
      if (a.isSelfWindow !== b.isSelfWindow) return a.isSelfWindow ? 1 : -1;
      return 0;
    });

    return { sources: mapped, error: mapped.length === 0 ? 'No capture sources reported by Windows.' : null };
  } catch (err) {
    console.error('[ElectronCapture] Failed to enumerate display sources:', err?.message || err);
    return { sources: [], error: err?.message || 'Unable to list screens and application windows.' };
  }
});

const activeNotifications = new Set();

ipcMain.handle('desktop:playSound', async (_event, payload = {}) => {
  return playBundledNotificationSound({
    messageId: payload?.messageId ? Number(payload.messageId) : null,
    volume: payload?.volume !== undefined ? Number(payload.volume) : 0.45,
  });
});

ipcMain.handle('desktop:notify', async (_event, payload = {}) => {
  if (!Notification.isSupported()) return false;
  const allowedByWin = await checkWindowsNotificationsAllowed();
  if (!allowedByWin) return false;

  const title = String(payload?.title || 'AttendFlow').slice(0, 120);
  const body = String(payload?.body || '').slice(0, 240);
  const conversationId = payload?.conversationId ? Number(payload.conversationId) : null;
  const messageId = payload?.messageId ? Number(payload.messageId) : null;
  const callId = payload?.callId ? Number(payload.callId) : null;
  const callType = payload?.callType ? String(payload.callType) : null;
  const kind = payload?.kind ? String(payload.kind) : 'message';
  const playSound = Boolean(payload?.playSound);
  const soundVolume = payload?.soundVolume !== undefined ? Number(payload.soundVolume) : 0.45;
  const iconPath = resolveAppIcon();

  // Pass silent: true for chat messages so Windows system sound never overlaps our custom tone
  const notif = new Notification({
    title,
    body,
    silent: kind === 'message' ? true : false,
    urgency: kind === 'call' ? 'critical' : 'normal',
    ...(iconPath ? { icon: iconPath } : {}),
  });
  activeNotifications.add(notif);

  if (kind === 'call' && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) {
    mainWindow.flashFrame(true);
  }

  notif.on('click', () => {
    activeNotifications.delete(notif);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      mainWindow.flashFrame(false);
      mainWindow.webContents.send('desktop:notification-clicked', {
        conversationId,
        messageId,
        callId,
        callType,
        kind,
      });
    }
  });
  notif.on('close', () => {
    activeNotifications.delete(notif);
  });

  notif.show();

  if (kind === 'message' && playSound) {
    await playBundledNotificationSound({ messageId, volume: soundVolume });
  }
  return true;
});

function isAllowedMediaOrigin(originOrUrl) {
  if (!originOrUrl || typeof originOrUrl !== 'string') return false;
  if (originOrUrl.startsWith('file://')) return true;
  if (!app.isPackaged) {
    if (originOrUrl.startsWith('http://localhost:') || originOrUrl.startsWith('http://127.0.0.1:')) {
      return true;
    }
  }
  return false;
}

app.whenReady().then(() => {
  if (!singleInstanceLock) return;

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const allowedPerms = new Set([
      'media',
      'audioCapture',
      'videoCapture',
      'display-capture',
      'fullscreen',
      'mediaKeySystem',
      'notifications',
    ]);
    const url = details?.requestingUrl || webContents?.getURL() || '';
    const allowed = allowedPerms.has(permission) && isAllowedMediaOrigin(url);
    if (!allowed) {
      console.warn(`[ElectronPerm] Denied permission="${permission}" origin="${url}"`);
    }
    return callback(allowed);
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const allowedPerms = new Set([
      'media',
      'audioCapture',
      'videoCapture',
      'display-capture',
      'fullscreen',
      'mediaKeySystem',
      'notifications',
    ]);
    if (!allowedPerms.has(permission)) return false;
    const wcUrl = webContents?.getURL() || '';
    if (isAllowedMediaOrigin(requestingOrigin)) return true;
    // Chromium sandboxed file:// frames pass requestingOrigin as '' or 'null'
    if ((!requestingOrigin || requestingOrigin === 'null') && isAllowedMediaOrigin(wcUrl)) {
      return true;
    }
    return false;
  });

  if (typeof session.defaultSession.setDisplayMediaRequestHandler === 'function') {
    session.defaultSession.setDisplayMediaRequestHandler(
      async (request, callback) => {
        try {
          const reqUrl = request?.frame?.url || request?.securityOrigin || mainWindow?.webContents?.getURL() || '';
          if (!isAllowedMediaOrigin(reqUrl)) {
            console.warn(`[ElectronDisplayMedia] Denied display media for origin="${reqUrl}"`);
            return callback({});
          }

          const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
          if (!sources || sources.length === 0) {
            return callback({});
          }

          const hasValidPending =
            Boolean(pendingDisplaySourceId) && Date.now() - pendingDisplaySourceSetAt < 15000;
          const requestedId = hasValidPending ? pendingDisplaySourceId : null;
          pendingDisplaySourceId = null;
          pendingDisplaySourceSetAt = 0;

          const ownMediaId =
            mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.getMediaSourceId === 'function'
              ? mainWindow.getMediaSourceId()
              : '';

          let chosen = requestedId ? sources.find((s) => s.id === requestedId) : null;
          if (!chosen) {
            chosen =
              sources.find((s) => s.id.startsWith('screen:')) ||
              sources.find((s) => s.id !== ownMediaId) ||
              sources[0];
          }
          if (!chosen) {
            return callback({});
          }
          return callback({ video: chosen });
        } catch (err) {
          console.error('[ElectronDisplayMedia] Handler failed:', err?.message || err);
          return callback({});
        }
      },
      { useSystemPicker: false }
    );
  }

  console.log(`[Lifecycle] AttendFlow v${app.getVersion()} starting (packaged=${app.isPackaged}).`);
  createMainWindow();
  initAutoUpdater();
  if (app.isPackaged && autoUpdater) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 8000);
    // Periodic automatic update check every 60 minutes
    setInterval(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 60 * 60 * 1000);
  }

  const emitPowerEvent = (type) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:power-event', { type, timestamp: Date.now() });
    }
  };
  powerMonitor.on('suspend', () => emitPowerEvent('suspend'));
  powerMonitor.on('resume', () => emitPowerEvent('resume'));
  powerMonitor.on('unlock-screen', () => emitPowerEvent('unlock-screen'));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  console.log('[Lifecycle] before-quit fired.');
  isQuitting = true;
  if (appTray && !appTray.isDestroyed()) {
    appTray.destroy();
    appTray = null;
  }
  if (soundWindow && !soundWindow.isDestroyed()) {
    soundWindow.destroy();
    soundWindow = null;
    soundWindowReadyPromise = null;
  }
});

app.on('will-quit', () => {
  console.log('[Lifecycle] will-quit fired.');
});

app.on('window-all-closed', () => {
  console.log('[Lifecycle] window-all-closed fired.');
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
