const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gymos', Object.freeze({
  openWhatsApp: url => ipcRenderer.invoke('gymos:open-whatsapp', url),
  savePdf: (kind, label) => ipcRenderer.invoke('gymos:save-pdf', kind, label),
  quit: () => ipcRenderer.invoke('gymos:quit'),
}));
