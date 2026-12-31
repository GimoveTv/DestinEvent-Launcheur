import { contextBridge, ipcRenderer } from 'electron'

// Tout ce que le panel reçoit du launcher : de quoi retrouver et ranger sa propre session.
contextBridge.exposeInMainWorld('destinPanel', {
  lire: (): unknown => ipcRenderer.sendSync('panel:lire'),
  poser: (jeton: unknown): void => ipcRenderer.send('panel:poser', String(jeton))
})
