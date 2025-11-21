const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('audioApi', {
  selectFile: () => ipcRenderer.invoke('dialog:select-audio'),
  getMetadata: (filePath) => ipcRenderer.invoke('audio:get-metadata', filePath),
  processAudio: (payload) => ipcRenderer.invoke('audio:process', payload),
  getFileUrl: (filePath) => ipcRenderer.invoke('file:get-url', filePath),
  openInFolder: (filePath) => ipcRenderer.invoke('file:open-in-folder', filePath),
});


