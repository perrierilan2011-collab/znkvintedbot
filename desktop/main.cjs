const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  ipcMain,
  nativeImage,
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

let mainWindow = null;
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
    if (!trayHintShown && Notification.isSupported()) {
      trayHintShown = true;
      new Notification({
        title: 'ZNK COP continue en arrière-plan',
        body: 'Les notifications restent actives. Cliquez sur l’icône ZNK COP près de l’horloge pour rouvrir l’application.',
        silent: true,
      }).show();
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
  if (!payload || typeof payload.title !== 'string' || !Notification.isSupported()) return;
  const title = String(payload.title).slice(0, 160);
  const body = String(payload.body || '').slice(0, 400);
  const url = typeof payload.url === 'string' ? payload.url : '/annonces';
  const notification = new Notification({
    title,
    body,
    silent: Boolean(payload.silent),
    timeoutType: 'default',
    icon: APP_ICON,
  });
  notification.on('click', () => {
    if (/^https?:\/\//i.test(url) && isExternal(url)) {
      void shell.openExternal(url);
      return;
    }
    openInApp(url);
  });
  notification.show();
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
