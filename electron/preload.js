const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  scanMaps: (path) => ipcRenderer.invoke('scan-maps', path),
  processAudio: (path) => ipcRenderer.invoke('process-audio', path),
  swapAudio: (orig, newPath) => ipcRenderer.invoke('swap-audio', orig, newPath),
  restoreAudio: (path) => ipcRenderer.invoke('restore-audio', path),
  
  // NEW: Allow React to listen for progress events
  onProgress: (callback) => ipcRenderer.on('ai-progress', (event, value) => callback(value)),
  // Clean up listener
  removeProgressListeners: () => ipcRenderer.removeAllListeners('ai-progress')
});