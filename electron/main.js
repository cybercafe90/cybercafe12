const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('node:path');

let win;
let tray;
const APP_URL = 'https://babacybercafe.in/partner';
const TRUSTED_ORIGIN = 'https://babacybercafe.in';\nconst STORAGE_ORIGIN = 'https://dyzyfugxzsdvboxerbxv.supabase.co';

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 850, minWidth: 900, minHeight: 650,
    show: false, autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(APP_URL);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(TRUSTED_ORIGIN + '/')) return { action: 'allow' };
    return { action: 'deny' };
  });
  win.on('close', event => {
    if (!app.isQuiting) { event.preventDefault(); win.hide(); }
  });
}
app.whenReady().then(() => {
  ipcMain.handle('print:silent', async (_event, url) => {
    if (typeof url !== 'string') throw new Error('Invalid print URL.');
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !((parsed.origin === TRUSTED_ORIGIN) || (parsed.origin === STORAGE_ORIGIN && parsed.pathname.startsWith('/storage/v1/object/sign/print-files/')))) throw new Error('Only signed print-file URLs from the configured BABA’S CYBER CAFE services are allowed.');
    const printWindow = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
    try {
      await printWindow.loadURL(url);
      return await new Promise((resolve, reject) => {
        printWindow.webContents.print({ silent: true, printBackground: true }, (success, reason) => {
          if (success) resolve(true); else reject(new Error(reason || 'Printer rejected the job.'));
          printWindow.close();
        });
      });
    } catch (error) { if (!printWindow.isDestroyed()) printWindow.close(); throw error; }
  });
  createWindow();
  tray = new Tray(nativeImage.createEmpty());
  tray.setToolTip('BABA’S CYBER CAFE · BabaPrint');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open print desk', click: () => win?.show() },
    { label: 'Reload', click: () => win?.reload() },
    { type: 'separator' },
    { label: 'Exit BabaPrint', click: () => { app.isQuiting = true; app.quit(); } }
  ]));
  tray.on('double-click', () => win?.show());
});
app.on('before-quit', () => { app.isQuiting = true; });
app.on('activate', () => { if (win) win.show(); else createWindow(); });
