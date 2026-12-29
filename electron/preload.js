const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('electronAPI', Object.freeze({
  printSilent: (url) => ipcRenderer.invoke('print:silent', url)
}));
