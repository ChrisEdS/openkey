import { spawn } from "node:child_process"
import net from "node:net"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const port = 5173

function portOpen() {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" })
    const done = (open) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(open)
    }
    socket.once("connect", () => done(true))
    socket.once("error", () => done(false))
  })
}

function waitForPort() {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const tick = async () => {
      if (await portOpen()) {
        resolve()
        return
      }
      if (Date.now() - start > 30000) {
        reject(new Error("Timed out waiting for http://127.0.0.1:5173"))
        return
      }
      setTimeout(tick, 200)
    }
    void tick()
  })
}

function command(name) {
  return process.platform === "win32" ? `${name}.cmd` : name
}

const already = await portOpen()
const vite = already
  ? null
  : spawn(command("npm"), ["run", "dev", "--", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], {
      cwd: root,
      stdio: "inherit",
      env: process.env,
    })

if (!already) await waitForPort()

const electronBin = path.join(root, "node_modules", ".bin", command("electron"))
const electron = spawn(electronBin, ["."], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, OPENKEY_DEV: "1" },
  shell: process.platform === "win32",
})

function stopVite() {
  if (vite && !vite.killed) vite.kill("SIGTERM")
}

electron.on("exit", (code) => {
  stopVite()
  process.exit(code ?? 1)
})

process.on("SIGINT", () => {
  electron.kill("SIGTERM")
  stopVite()
})
process.on("SIGTERM", () => {
  electron.kill("SIGTERM")
  stopVite()
})
