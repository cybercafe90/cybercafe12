const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('node:path');
const mammoth = require('mammoth');

const APP_URL = 'https://babacybercafe.in/partner';
const APP_ORIGIN = 'https://babacybercafe.in';
const STORAGE_HOST = 'dyzyfugxzsdvboxerbxv.supabase.co';
let win;
let tray;
const TRAY_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAoklEQVR4nGPk4BX7zzCAgGkgLR8UDmDBJXFwrj/VLbNP3oghhjUEaGE5LnMHPApGHTDqgAF3ACNyUfzj1CW6WcxhpsfAwDAIQmDUAaMOwFkbwsA7OX6KLRF69BGnHN4QoIblhMwZ/FEAA1IS8iQb/uzFQ4JqBjwEBtwBREcBMcFJDmDE1y+gpqW40tCAR8GoAwa3A8gpfEg1B28uoAcY8CgAADrvHM7nLdDfAAAAAElFTkSuQmCC';
let quitting = false;

function isTrustedApp(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.origin === APP_ORIGIN; }
  catch { return false; }
}
function isTrustedPrintFile(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname === STORAGE_HOST &&
      u.pathname.startsWith('/storage/v1/object/sign/print-files/');
  } catch { return false; }
}
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 850, minWidth: 900, minHeight: 650,
    show: false, autoHideMenuBar: true, backgroundColor: '#080d16',
    title: "BABA'S CYBER CAFE · Print Desk",
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(APP_URL);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedApp(url)) return { action: 'allow' };
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedApp(url)) event.preventDefault();
  });
  win.on('close', event => {
    if (!quitting) { event.preventDefault(); win.hide(); }
  });
}
ipcMain.handle('print:silent', async (_event, signedUrl) => {
  if (!isTrustedPrintFile(signedUrl)) throw new Error('Untrusted print file URL.');
  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, plugins: true },
  });
  try {
    if (new URL(signedUrl).pathname.toLowerCase().endsWith('.docx')) {
      const response = await fetch(signedUrl);
      if (!response.ok) throw new Error('The DOCX file could not be downloaded.');
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 25 * 1024 * 1024) throw new Error('The DOCX file exceeds the print size limit.');
      const converted = await mammoth.convertToHtml({ buffer: bytes });
      const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:"><style>
        @page{size:A4;margin:16mm}*{box-sizing:border-box}body{font:11pt Arial,sans-serif;color:#111;line-height:1.45;overflow-wrap:anywhere}
        img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #777;padding:5px}
        p{orphans:3;widows:3}h1,h2,h3{break-after:avoid}a{color:#111;text-decoration:none}
      </style></head><body>${converted.value}</body></html>`;
      await printWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    } else {
      await printWindow.loadURL(signedUrl);
    }
    await new Promise(resolve => setTimeout(resolve, 1600));
    return await new Promise((resolve, reject) => {
      printWindow.webContents.print(
        { silent: true, printBackground: true, margins: { marginType: 'default' } },
        (success, reason) => success ? resolve(true) : reject(new Error(reason || 'Silent printing failed.')),
      );
    });
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy();
  }
});
app.whenReady().then(() => {
  createWindow();
  tray = new Tray(nativeImage.createFromDataURL(TRAY_ICON));
  tray.setToolTip("BABA'S CYBER CAFE · BabaPrint");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Print Desk', click: () => { win?.show(); win?.focus(); } },
    { label: 'Reload', click: () => win?.reload() },
    { type: 'separator' },
    { label: 'Exit BabaPrint', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('double-click', () => { win?.show(); win?.focus(); });
  app.on('activate', () => { if (!win || win.isDestroyed()) createWindow(); else win.show(); });
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', event => { event.preventDefault(); });
