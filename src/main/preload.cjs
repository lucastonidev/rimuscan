const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rimuscan", {
  selectFolder: () => ipcRenderer.invoke("dialog:select-folder"),
  getModes: () => ipcRenderer.invoke("scanner:get-modes"),
  scanFolder: (folderPath) =>
    ipcRenderer.invoke("scanner:scan-folder", folderPath),
  generatePrompt: (payload) => ipcRenderer.invoke("prompt:generate", payload),
  savePrompt: (payload) => ipcRenderer.invoke("file:save-prompt", payload),
  saveBundle: (payload) => ipcRenderer.invoke("file:save-bundle", payload),

  // Configurações e Histórico
  getConfig: () => ipcRenderer.invoke("config:get"),
  saveConfig: (data) => ipcRenderer.invoke("config:save", data),
  resetConfig: () => ipcRenderer.invoke("config:reset"),
  getHistory: () => ipcRenderer.invoke("history:get"),
  clearHistory: () => ipcRenderer.invoke("history:clear"),
  clearProjectCache: (rootPath) =>
    ipcRenderer.invoke("cache:clear-project", rootPath),
  openDirectory: (targetPath) =>
    ipcRenderer.invoke("dialog:open-directory", targetPath),
});
