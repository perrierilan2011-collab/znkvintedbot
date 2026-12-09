const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  screen,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const APP_URL = process.env.ZNK_APP_URL || 'https://znkvintedbot-production.up.railway.app';
const APP_ORIGIN = new URL(APP_URL).origin;
const AUTH_HOSTS = new Set(['discord.com', 'www.discord.com', 'discordapp.com', 'www.discordapp.com']);
const WINDOW_STATE_FILE = path.join(app.getPath('userData'), 'window-state.json');
const APP_ICON = path.join(__dirname, 'build', 'icon.png');
const NOTIFICATION_WIDTH = 388;
const NOTIFICATION_MARGIN = 14;
const NOTIFICATION_MAX_HEIGHT = 900;
const NOTIFICATION_POSITIONS = new Set(['top-right', 'top-left', 'bottom-right', 'bottom-left']);
const NOTIFICATION_SOUNDS = new Set(['chime', 'ping', 'pop', 'arcade', 'triple', 'none']);

let mainWindow = null;
let notificationWindow = null;
let notificationReady = false;
let notificationQueue = [];
let notificationHeight = 0;
let notificationPosition = 'top-right';
let tray = null;
let quitting = false;
let trayHintShown = false;
let saveTimer = null;

app.setAppUserModelId('app.znkcop.desktop');
app.userAgentFallback =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

function readWindowState() {
  const fallback = { width: 1440, height: 900, x: undefined, y: undefined, maximized: false };
  try {
    const parsed = JSON.parse(fs.readFileSync(WINDOW_STATE_FILE, 'utf8'));
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const maximized = mainWindow.isMaximized();
  const bounds = mainWindow.getNormalBounds();
  const state = { ...bounds, maximized };
  try {
    fs.mkdirSync(path.dirname(WINDOW_STATE_FILE), { recursive: true });
    fs.writeFileSync(WINDOW_STATE_FILE, JSON.stringify(state), 'utf8');
  } catch {}
}

function scheduleSaveWindowState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveWindowState, 400);
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function openInApp(pathname) {
  showWindow();
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const target = new URL(pathname, APP_ORIGIN).href;
    mainWindow.loadURL(target);
  } catch {}
}

function isExternal(url) {
  try {
    const target = new URL(url);
    if (!/^https?:$/.test(target.protocol)) return false;
    if (target.origin === APP_ORIGIN) return false;
    return !AUTH_HOSTS.has(target.hostname);
  } catch {
    return false;
  }
}

function isTrustedSender(event) {
  try {
    const current = event.senderFrame?.url || event.sender.getURL();
    return new URL(current).origin === APP_ORIGIN;
  } catch {
    return false;
  }
}

function text(value, maximum) {
  return typeof value === 'string' ? value.slice(0, maximum) : '';
}

function clampNumber(value, minimum, maximum, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsed));
}

function safeNotificationUrl(value) {
  const raw = text(value, 2048);
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^\/[a-z0-9/_-]*(?:\?[^\s]*)?$/i.test(raw)) return raw;
  return '/annonces';
}

function safeAudioUrl(value) {
  const raw = text(value, 800);
  if (!raw) return '';
  return /^https:\/\/[^\s]+\.(?:mp3|wav|ogg|m4a)(?:\?[^\s]*)?$/i.test(raw) ? raw : '';
}

function sanitizeNotificationPayload(payload = {}) {
  const position = NOTIFICATION_POSITIONS.has(payload.position) ? payload.position : notificationPosition;
  notificationPosition = position;
  return {
    id: text(payload.id, 80) || `n-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title: text(payload.title, 160),
    body: text(payload.body, 400),
    itemTitle: text(payload.itemTitle, 280),
    imageUrl: /^https?:\/\//i.test(text(payload.imageUrl, 2048)) ? text(payload.imageUrl, 2048) : '',
    price: text(payload.price, 40),
    details: text(payload.details, 200),
    monitorName: text(payload.monitorName, 120),
    time: text(payload.time, 60),
    url: safeNotificationUrl(payload.url),
    position,
    duration: Math.round(clampNumber(payload.duration, 3, 30, 8)),
    requireInteraction: Boolean(payload.requireInteraction),
    sound: payload.sound !== false,
    soundStyle: NOTIFICATION_SOUNDS.has(payload.soundStyle) ? payload.soundStyle : 'chime',
    customSoundUrl: safeAudioUrl(payload.customSoundUrl),
    volume: clampNumber(payload.volume, 0, 1, 0.7),
    language: payload.language === 'en' ? 'en' : 'fr',
    test: Boolean(payload.test),
    system: Boolean(payload.system),
  };
}

function notificationDisplay() {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      return screen.getDisplayMatching(mainWindow.getBounds());
    }
  } catch {}
  return screen.getPrimaryDisplay();
}

function notificationBounds(height) {
  const area = notificationDisplay().workArea;
  const width = Math.min(NOTIFICATION_WIDTH, Math.max(260, area.width - NOTIFICATION_MARGIN * 2));
  const boundedHeight = Math.max(1, Math.min(NOTIFICATION_MAX_HEIGHT, Math.round(Number(height) || 120)));
  const x = notificationPosition.endsWith('left')
    ? area.x + NOTIFICATION_MARGIN
    : area.x + area.width - width - NOTIFICATION_MARGIN;
  const y = notificationPosition.startsWith('top')
    ? area.y + NOTIFICATION_MARGIN
    : Math.max(area.y + NOTIFICATION_MARGIN, area.y + area.height - boundedHeight - NOTIFICATION_MARGIN);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: boundedHeight,
  };
}

function isNotificationSender(event) {
  return Boolean(
    notificationWindow &&
      !notificationWindow.isDestroyed() &&
      event.sender === notificationWindow.webContents,
  );
}

function flushNotificationQueue() {
  if (!notificationReady || !notificationWindow || notificationWindow.isDestroyed()) return;
  const queued = notificationQueue.splice(0);
  for (const payload of queued) {
    notificationWindow.webContents.send('znk:notification:add', payload);
  }
}

function ensureNotificationWindow() {
  if (notificationWindow && !notificationWindow.isDestroyed()) return notificationWindow;
  notificationReady = false;
  notificationWindow = new BrowserWindow({
    width: NOTIFICATION_WIDTH,
    height: 120,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    type: 'toolbar',
    backgroundColor: '#00000000',
    title: 'ZNK COP',
    webPreferences: {
      preload: path.join(__dirname, 'notification-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: false,
    },
  });
  notificationWindow.setAlwaysOnTop(true, 'screen-saver');
  notificationWindow.setSkipTaskbar(true);
  try {
    notificationWindow.setFocusable(false);
  } catch {}
  try {
    notificationWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {}
  notificationWindow.webContents.on('did-finish-load', () => {
    notificationReady = true;
    flushNotificationQueue();
  });
  notificationWindow.on('closed', () => {
    notificationWindow = null;
    notificationReady = false;
    notificationQueue = [];
    notificationHeight = 0;
  });
  notificationWindow.loadFile(path.join(__dirname, 'notification.html'));
  return notificationWindow;
}

function resizeNotificationWindow(height) {
  if (!notificationWindow || notificationWindow.isDestroyed()) return;
  const bounded = Math.max(0, Math.min(NOTIFICATION_MAX_HEIGHT, Math.round(Number(height) || 0)));
  notificationHeight = bounded;
  if (bounded <= 4) {
    notificationWindow.hide();
    return;
  }
  notificationWindow.setBounds(notificationBounds(bounded), false);
  if (!notificationWindow.isVisible()) notificationWindow.showInactive();
}

function showDesktopNotification(payload) {
  const safe = sanitizeNotificationPayload(payload);
  if (!safe.title) return;
  ensureNotificationWindow();
  if (notificationReady) {
    notificationWindow.webContents.send('znk:notification:add', safe);
  } else {
    notificationQueue.push(safe);
  }
}

function openNotificationUrl(value) {
  const url = text(value, 2048);
  if (!url) return;
  if (/^https?:\/\//i.test(url)) {
    try {
      const target = new URL(url);
      if (target.origin === APP_ORIGIN) {
        openInApp(`${target.pathname}${target.search}${target.hash}`);
        return;
      }
    } catch {}
    void shell.openExternal(url);
    return;
  }
  if (url.startsWith('/')) openInApp(url);
}

function createWindow() {
  const state = readWindowState();
  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    frame: false,
    title: 'ZNK COP',
    backgroundColor: '#08070a',
    autoHideMenuBar: true,
    icon: APP_ICON,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  const sendWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('znk:window-state', {
      maximized: mainWindow.isMaximized(),
      fullscreen: mainWindow.isFullScreen(),
    });
  };

  mainWindow.loadURL(APP_URL);
  mainWindow.once('ready-to-show', () => {
    if (state.maximized) mainWindow.maximize();
    mainWindow.show();
  });

  mainWindow.on('maximize', sendWindowState);
  mainWindow.on('unmaximize', sendWindowState);
  mainWindow.on('enter-full-screen', sendWindowState);
  mainWindow.on('leave-full-screen', sendWindowState);
  mainWindow.webContents.on('did-finish-load', sendWindowState);
  mainWindow.on('resize', scheduleSaveWindowState);
  mainWindow.on('move', scheduleSaveWindowState);
  mainWindow.on('close', (event) => {
    if (quitting) {
      saveWindowState();
      return;
    }
    event.preventDefault();
    saveWindowState();
    mainWindow.hide();
    if (!trayHintShown) {
      trayHintShown = true;
      showDesktopNotification({
        id: 'tray-hint',
        title: 'ZNK COP continue en arrière-plan',
        body: 'Les notifications restent actives. Cliquez sur l’icône ZNK COP près de l’horloge pour rouvrir l’application.',
        url: '/',
        position: notificationPosition,
        duration: 7,
        sound: false,
        system: true,
      });
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternal(url)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const target = new URL(url);
      if (target.origin === APP_ORIGIN || AUTH_HOSTS.has(target.hostname)) return;
    } catch {}
    event.preventDefault();
    if (isExternal(url)) void shell.openExternal(url);
  });

  mainWindow.webContents.on('context-menu', (event, params) => {
    const items = [];
    if (params.selectionText) {
      items.push({ label: 'Copier', role: 'copy' });
    }
    if (params.isEditable) {
      items.push({ label: 'Coller', role: 'paste' });
      items.push({ label: 'Tout sélectionner', role: 'selectAll' });
    }
    if (params.linkURL && isExternal(params.linkURL)) {
      items.push({ label: 'Ouvrir dans le navigateur', click: () => void shell.openExternal(params.linkURL) });
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: mainWindow });
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      event.preventDefault();
      mainWindow.webContents.reload();
    }
    if (input.control && (input.key === '+' || input.key === '=')) {
      event.preventDefault();
      mainWindow.webContents.setZoomFactor(Math.min(2, mainWindow.webContents.getZoomFactor() + 0.1));
    }
    if (input.control && input.key === '-') {
      event.preventDefault();
      mainWindow.webContents.setZoomFactor(Math.max(0.6, mainWindow.webContents.getZoomFactor() - 0.1));
    }
    if (input.control && input.key === '0') {
      event.preventDefault();
      mainWindow.webContents.setZoomFactor(1);
    }
  });

  mainWindow.webContents.on('did-fail-load', (event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    mainWindow.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(`
        <html><head><meta charset="utf-8"><title>ZNK COP</title>
        <style>body{background:#08070a;color:#f4f1ff;font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0}
        .box{max-width:520px;padding:40px;text-align:center}h1{font-size:22px}p{color:#a99ec0;line-height:1.6}
        button{margin-top:18px;padding:12px 20px;border:0;border-radius:8px;background:#8b5cf6;color:white;font-size:14px;cursor:pointer}</style></head>
        <body><div class="box"><h1>ZNK COP est momentanément inaccessible</h1>
        <p>${description || 'Connexion impossible.'}</p>
        <button onclick="location.href='${APP_URL}'">Réessayer</button></div></body></html>
      `)}`,
    );
  });
}

function createTray() {
  try {
    const image = nativeImage.createFromPath(APP_ICON).resize({ width: 16, height: 16 });
    tray = new Tray(image);
    tray.setToolTip('ZNK COP');
    const menu = Menu.buildFromTemplate([
      { label: 'Ouvrir ZNK COP', click: showWindow },
      { label: 'Notifications', click: () => openInApp('/notifications') },
      { label: 'Réglages des alertes', click: () => openInApp('/application') },
      { type: 'separator' },
      {
        label: 'Lancer au démarrage',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] });
          if (item.checked) {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Quitter',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', showWindow);
    tray.on('click', showWindow);
  } catch (error) {
    console.warn('[tray]', error.message);
  }
}

function createApplicationMenu() {
  const menu = Menu.buildFromTemplate([
    {
      label: 'Application',
      submenu: [
        { label: 'Ouvrir ZNK COP', click: showWindow },
        { label: 'Notifications', click: () => openInApp('/notifications') },
        { label: 'Réglages des alertes', click: () => openInApp('/application') },
        { type: 'separator' },
        { label: 'Actualiser', accelerator: 'F5', click: () => mainWindow?.webContents.reload() },
        { type: 'separator' },
        { label: 'Quitter', click: () => { quitting = true; app.quit(); } },
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { label: 'Annuler', role: 'undo' },
        { label: 'Rétablir', role: 'redo' },
        { type: 'separator' },
        { label: 'Couper', role: 'cut' },
        { label: 'Copier', role: 'copy' },
        { label: 'Coller', role: 'paste' },
        { label: 'Tout sélectionner', role: 'selectAll' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Zoom avant', role: 'zoomIn' },
        { label: 'Zoom arrière', role: 'zoomOut' },
        { label: 'Taille normale', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Plein écran', role: 'togglefullscreen' },
        { label: 'Outils de développement', role: 'toggleDevTools' },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

ipcMain.on('znk:notify', (event, payload) => {
  if (!isTrustedSender(event)) return;
  showDesktopNotification(payload);
});

ipcMain.on('znk:notification:ready', (event) => {
  if (!isNotificationSender(event)) return;
  notificationReady = true;
  flushNotificationQueue();
});

ipcMain.on('znk:notification:resize', (event, height) => {
  if (!isNotificationSender(event)) return;
  resizeNotificationWindow(height);
});

ipcMain.on('znk:notification:dismiss', (event) => {
  if (!isNotificationSender(event)) return;
  // The overlay reports its new height right after this; the window hides at zero.
});

ipcMain.on('znk:notification:open', (event, payload) => {
  if (!isNotificationSender(event)) return;
  openNotificationUrl(payload?.url);
});

ipcMain.on('znk:open-external', (event, url) => {
  if (!isTrustedSender(event)) return;
  if (typeof url === 'string' && /^https?:\/\//i.test(url) && isExternal(url)) {
    void shell.openExternal(url);
  }
});

ipcMain.on('znk:focus', (event) => {
  if (!isTrustedSender(event)) return;
  showWindow();
});

ipcMain.on('znk:window-minimize', (event) => {
  if (!isTrustedSender(event) || !mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.minimize();
});

ipcMain.on('znk:window-toggle-maximize', (event) => {
  if (!isTrustedSender(event) || !mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
    return;
  }
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});

ipcMain.on('znk:window-close', (event) => {
  if (!isTrustedSender(event) || !mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.close();
});

ipcMain.handle('znk:window-state', (event) => {
  if (!isTrustedSender(event) || !mainWindow || mainWindow.isDestroyed()) {
    return { maximized: false, fullscreen: false };
  }
  return {
    maximized: mainWindow.isMaximized(),
    fullscreen: mainWindow.isFullScreen(),
  };
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
      try {
        const requestingUrl = details?.requestingUrl || webContents.getURL();
        if (new URL(requestingUrl).origin !== APP_ORIGIN) return callback(false);
      } catch {
        return callback(false);
      }
      callback(['notifications', 'clipboard-read', 'clipboard-write', 'fullscreen'].includes(permission));
    });
    createApplicationMenu();
    createWindow();
    createTray();
    ensureNotificationWindow();
    if (process.argv.includes('--hidden')) {
      mainWindow.once('ready-to-show', () => mainWindow.hide());
    }
    app.on('activate', () => {
      if (!mainWindow) createWindow();
      else showWindow();
    });
  });
}

app.on('before-quit', () => {
  quitting = true;
});

app.on('window-all-closed', () => {
  // L'application reste dans la zone de notification pour continuer à recevoir les alertes.
});
