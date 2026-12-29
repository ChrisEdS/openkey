import { contextBridge, ipcRenderer } from "electron"

// Keep these channel names aligned with IPC in allowlist.ts.
const getPaths = "desktop:get-paths"
const getVersion = "desktop:get-version"
const openExternal = "desktop:open-external"

contextBridge.exposeInMainWorld("openkeyDesktop", {
  getPaths: () => ipcRenderer.invoke(getPaths),
  getVersion: () => ipcRenderer.invoke(getVersion),
  openExternal: (url: string) => ipcRenderer.invoke(openExternal, url),
})
