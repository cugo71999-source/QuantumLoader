const { contextBridge, ipcRenderer } = require('electron');

// Expose safe API to renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  // Get hardware ID
  getHWID: () => ipcRenderer.invoke('get-hwid'),
  
  // Get backend port
  getBackendPort: () => ipcRenderer.invoke('get-backend-port'),
  
  // Window controls
  minimize: () => ipcRenderer.invoke('window-minimize'),
  maximize: () => ipcRenderer.invoke('window-maximize'),
  close: () => ipcRenderer.invoke('window-close'),
  
  // Open external links
  openExternal: (url) => ipcRenderer.invoke('open-external', url)
});
