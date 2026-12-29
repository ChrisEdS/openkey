import { app, BrowserWindow, Menu, dialog, ipcMain, protocol, shell } from "electron"
import type { IpcMainInvokeEvent, MenuItemConstructorOptions } from "electron"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { IPC, isAllowedExternalUrl, isAppUrl, isOpenKeyLink } from "./allowlist.js"
import { APP_HOST, APP_SCHEME, readDistResponse } from "./distFiles.js"
import { createLogger } from "./log.js"
import { joinAppPaths } from "./paths.js"
import { smokeSource, type SmokePhase } from "./smokeSource.js"

const here = path.dirname(fileURLToPath(import.meta.url))
const dev = !app.isPackaged && process.env.OPENKEY_DEV === "1"
const smokePhase = smokePhaseFrom(process.env.OPENKEY_SMOKE)
const devUrl = "http://127.0.0.1:5173/"

app.setName("openkey")
app.commandLine.appendSwitch("enable-features", "FileSystemAccessAPI")
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
])

let mainWindow: BrowserWindow | null = null
let logger = createLogger(path.join(os.tmpdir(), "openkey"))

function smokePhaseFrom(value: string | undefined): SmokePhase | null {
  if (app.isPackaged) return null
  if (value === "write" || value === "read" || value === "prod") return value
  return null
}

function focusWindow(link?: string) {
  if (link && !isOpenKeyLink(link)) return
  const win = mainWindow
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
}

function openAllowed(url: string) {
  if (!isAllowedExternalUrl(url)) return
  void shell.openExternal(url).catch((error: unknown) => {
    logger.write(`openExternal failed: ${errorText(error)}`)
  })
}

function fromApp(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url
  if (!url) return false
  return isAppUrl(url, dev)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.stack ?? error.message : String(error)
}

function attachGuards(win: BrowserWindow) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openAllowed(url)
    return { action: "deny" }
  })
  win.webContents.on("will-navigate", (event, url) => {
    if (isAppUrl(url, dev)) return
    event.preventDefault()
    openAllowed(url)
  })
  win.webContents.on("will-redirect", (event, url) => {
    if (isAppUrl(url, dev)) return
    event.preventDefault()
    openAllowed(url)
  })
  win.webContents.on("render-process-gone", (_event, details) => {
    logger.write(`renderer gone: ${details.reason}`)
  })
  if (smokePhase) {
    win.webContents.on("console-message", (event) => {
      logger.write(`console ${"message" in event ? event.message : ""}`)
    })
  }
}

function buildMenu() {
  const template: MenuItemConstructorOptions[] = []
  if (process.platform === "darwin") {
    template.push({
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    })
  } else {
    template.push({
      label: "File",
      submenu: [{ role: "quit" }],
    })
  }
  template.push({ role: "editMenu" })
  const view: MenuItemConstructorOptions[] = []
  if (dev) {
    view.push({ role: "reload" }, { role: "forceReload" }, { role: "toggleDevTools" }, { type: "separator" })
  }
  view.push(
    { role: "resetZoom" },
    { role: "zoomIn" },
    { role: "zoomOut" },
    { type: "separator" },
    { role: "togglefullscreen" },
  )
  template.push({ label: "View", submenu: view })
  template.push({ role: "windowMenu" })
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function finishSmoke(win: BrowserWindow, phase: SmokePhase) {
  let last = "smoke did not run"
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await delay(800)
      logger.write(`smoke ${phase} running loading=${win.webContents.isLoading()}`)
      const result: unknown = await win.webContents.executeJavaScript(smokeSource(phase))
      logger.write(`smoke ${phase} ${JSON.stringify(result)}`)
      const out = process.env.OPENKEY_SMOKE_OUT
      if (out) writeFileSync(out, JSON.stringify(result))
      app.exit(smokeOk(phase, result) ? 0 : 1)
      return
    } catch (error) {
      last = errorText(error)
      logger.write(`smoke ${phase} attempt ${attempt + 1} failed: ${last}`)
    }
  }
  logger.write(`smoke ${phase} failed: ${last}`)
  app.exit(1)
}

function smokeOk(phase: SmokePhase, result: unknown): boolean {
  if (!result || typeof result !== "object") return false
  const row = result as Record<string, unknown>
  if (phase === "write") {
    return row.denied === false
      && row.userData === true
      && row.logs === true
      && row.pick === "function"
      && row.directory === "function"
      && typeof row.keyLabel === "string"
      && typeof row.energy === "number"
      && row.title === "openkey"
  }
  if (phase === "read") {
    return row.same === true && row.note === "saved" && row.text === "saved" && row.directory === "function"
  }
  return row.denied === false
    && row.origin === `${APP_SCHEME}://${APP_HOST}`
    && row.title === "openkey"
    && row.pick === "function"
    && row.directory === "function"
    && row.written === "saved"
    && typeof row.keyLabel === "string"
    && typeof row.energy === "number"
}

async function createWindow() {
  const icon = path.join(app.getAppPath(), "build", "icon.png")
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: "openkey",
    show: false,
    backgroundColor: "#14120e",
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })
  mainWindow = win
  attachGuards(win)
  win.on("ready-to-show", () => {
    if (!smokePhase) win.show()
  })
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null
  })
  win.webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame) return
    logger.write(`failed to load ${url}: ${code} ${description}`)
  })
  if (dev) await win.loadURL(devUrl)
  else await win.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`)
  if (smokePhase) await finishSmoke(win, smokePhase)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on("second-instance", (_event, argv) => {
    const link = argv.find((arg) => arg.startsWith("openkey:"))
    focusWindow(link)
  })
  app.on("open-url", (event, url) => {
    event.preventDefault()
    focusWindow(url)
  })
  app.on("certificate-error", (event, _webContents, url, error, _certificate, callback) => {
    event.preventDefault()
    logger.write(`rejected certificate for ${url}: ${error}`)
    callback(false)
  })
  app.whenReady().then(async () => {
    const paths = joinAppPaths(app.getPath("userData"))
    mkdirSync(paths.userData, { recursive: true })
    logger = createLogger(paths.userData)
    logger.write("start")
    if (process.defaultApp && process.argv.length >= 2) {
      app.setAsDefaultProtocolClient("openkey", process.execPath, [path.resolve(process.argv[1])])
    } else {
      app.setAsDefaultProtocolClient("openkey")
    }
    app.setAboutPanelOptions({
      applicationName: "openkey",
      applicationVersion: app.getVersion(),
      copyright: "Includes essentia.js (AGPL-3.0).",
    })
    if (process.platform === "win32") app.setAppUserModelId("app.chriseds.openkey")
    const icon = path.join(app.getAppPath(), "build", "icon.png")
    if (process.platform === "darwin" && app.dock && existsSync(icon)) app.dock.setIcon(icon)
    protocol.handle(APP_SCHEME, (request) => readDistResponse(path.join(app.getAppPath(), "dist"), request.url))
    ipcMain.handle(IPC.getPaths, (event) => {
      if (!fromApp(event)) throw new Error("Rejected desktop path request")
      return joinAppPaths(app.getPath("userData"))
    })
    ipcMain.handle(IPC.getVersion, (event) => {
      if (!fromApp(event)) throw new Error("Rejected desktop version request")
      return app.getVersion()
    })
    ipcMain.handle(IPC.openExternal, (event, url: unknown) => {
      if (!fromApp(event) || typeof url !== "string" || !isAllowedExternalUrl(url)) return false
      return shell.openExternal(url).then(() => true, () => false)
    })
    buildMenu()
    await createWindow()
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow()
    })
  }).catch((error: unknown) => {
    const message = errorText(error)
    logger.write(`startup failed: ${message}`)
    if (!smokePhase) dialog.showErrorBox("openkey", message)
    app.exit(1)
  })
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })
  app.on("before-quit", () => {
    logger.write("shutdown")
  })
  process.on("uncaughtException", (error) => {
    logger.write(`uncaught: ${errorText(error)}`)
  })
  process.on("unhandledRejection", (error: unknown) => {
    logger.write(`unhandled: ${errorText(error)}`)
  })
}
