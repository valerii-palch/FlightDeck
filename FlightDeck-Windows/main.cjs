const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, net, protocol, safeStorage, screen, session, shell } = require('electron');
const { readFile, rename, rm, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

const appURL = 'flightdeck://app/index.html';
const htmlPath = join(__dirname, 'FlightDesk.html');
require('./google-auth.cjs')({ ipcMain, shell, appURL });
require('./updates.cjs')({ app, ipcMain, appURL, autoUpdater: require('electron-updater').autoUpdater });

ipcMain.handle('window-action', (event, action) => {
  if (event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== appURL) throw new Error('Invalid sender');
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return;
  if (action === 'close') window.close();
  if (action === 'minimize') window.minimize();
  // Normal windows are fixed; maximize/fullscreen IPC requests are intentionally ignored.

});

ipcMain.handle('aviation-weather', async (event, product, ids) => {
  if (event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== appURL) throw new Error('Invalid sender');
  if (!['metar','taf'].includes(product) || !Array.isArray(ids) || !ids.length || ids.length>25 || !ids.every(id=>typeof id==='string'&&/^[A-Z]{4}$/.test(id))) throw new Error('Invalid weather request');
  const query=new URLSearchParams({ids:ids.join(','),format:'json'});
  for(const path of ['data','site']){
    const response=await net.fetch('https://aviationweather.gov/api/'+path+'/'+product+'?'+query,{headers:{'User-Agent':'FlightDeck/0.6.3 (virtual flight simulator)'},signal:AbortSignal.timeout(20000),redirect:'error'});
    if(response.status===404&&path==='data')continue;
    if(response.status===204)return [];
    if(!response.ok)throw new Error('Weather HTTP '+response.status);
    const text=await response.text();if(text.length>2000000)throw new Error('Weather response too large');
    const rows=JSON.parse(text);if(!Array.isArray(rows))throw new Error('Invalid weather response');return rows;
  }
  throw new Error('Weather service unavailable');
});

ipcMain.handle('copy-weather', (event, text) => {
  if (event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== appURL) throw new Error('Invalid sender');
  if (typeof text !== 'string' || Buffer.byteLength(text) > 65536) throw new Error('Invalid weather report');
  clipboard.writeText(text);
});

ipcMain.handle('session-store', async (event, operation, value) => {
  if (event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== appURL) throw new Error('Invalid sender');
  const path = join(app.getPath('userData'), 'session.bin');
  if (operation === 'clear') return rm(path, { force: true });
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Session encryption is unavailable');
  if (operation === 'read') {
    try { return safeStorage.decryptString(await readFile(path)); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  if (operation !== 'write' || typeof value !== 'string' || Buffer.byteLength(value) > 65536) throw new Error('Invalid session data');
  await writeFile(path + '.new', safeStorage.encryptString(value));
  await rename(path + '.new', path);
});

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'flightdeck',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
]);

function openExternalLink(url, window) {
  const parsed = URL.parse(url);
  if (parsed?.protocol === 'https:' || parsed?.protocol === 'mailto:' && parsed.pathname.toLowerCase() === 'valvah2000@gmail.com') {
    shell.openExternal(url).catch(() => {
      if (!window.isDestroyed()) {
        window.webContents.executeJavaScript("notice(tr('Не удалось открыть ссылку в браузере.'))").catch(() => {});
      }
    });
  }
}

async function createWindow() {
  nativeTheme.themeSource = 'dark';
  const preferredContentSize = { width: 1500, height: 900 };
  const area = screen.getPrimaryDisplay().workArea;
  const window = new BrowserWindow({
    title: 'FlightDeck',
    frame: false,
    minimizable: true,
    width: Math.min(preferredContentSize.width, area.width),
    height: Math.min(preferredContentSize.height, area.height),
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    useContentSize: false,
    backgroundColor: '#090d16',
    icon: join(__dirname, 'icon.png'),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  window.removeMenu();
  // Electron sizes and screen.workArea are DIP; account for native frame insets.
  const fitWindow = () => {
    if (window.isDestroyed()) return;
    const area = screen.getDisplayMatching(window.getBounds()).workArea;
    const bounds = window.getBounds(), [cw, ch] = window.getContentSize();
    const width = Math.min(preferredContentSize.width + bounds.width - cw, area.width);
    const height = Math.min(preferredContentSize.height + bounds.height - ch, area.height);
    const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
    const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
    if (bounds.width !== width || bounds.height !== height || bounds.x !== x || bounds.y !== y) window.setBounds({width, height, x, y});
  };
  window.center();
  fitWindow();
  screen.on('display-metrics-changed', fitWindow);
  screen.on('display-removed', fitWindow);
  window.on('moved', fitWindow);
  window.on('closed', () => {
    screen.removeListener('display-metrics-changed', fitWindow);
    screen.removeListener('display-removed', fitWindow);
  });
  window.on('maximize', () => window.unmaximize());
  window.on('enter-full-screen', () => window.setFullScreen(false));
  window.webContents.on('enter-html-full-screen', () => window.webContents.executeJavaScript('document.exitFullscreen?.()').catch(() => {}));
  window.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F11' || input.code === 'F11' ||
        input.alt && input.key === 'Enter' ||
        (input.meta || input.control) && input.shift && input.key.toLowerCase() === 'f') event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternalLink(url, window);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (url === appURL) return;
    event.preventDefault();
    openExternalLink(url, window);
  });
  window.webContents.on('will-redirect', event => event.preventDefault());
  await window.loadURL(appURL);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('app.flightdeck.windows');
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    protocol.handle('flightdeck', async request => {
      if (request.method !== 'GET' || request.url !== appURL) return new Response(null, { status: 404 });
      const html = await readFile(htmlPath, 'utf8');
      const languages = JSON.stringify(app.getPreferredSystemLanguages()).replace(/</g, '\\u003c');
      return new Response(html.replace('<head>', () =>
        '<head><script>window.flightDeckSystemLanguages = ' + languages + ';</script>'),
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    });
    return createWindow();
  }).catch(() => {
    const russian = app.getPreferredSystemLanguages().find(locale => /^(ru|en)(-|$)/i.test(locale))?.toLowerCase().startsWith('ru');
    dialog.showErrorBox('FlightDeck', russian ? 'Не удалось загрузить интерфейс приложения.' : 'Could not load the application interface.');
    app.quit();
  });
}
