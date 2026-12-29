import { spawn } from "node:child_process"
import { mkdtempSync } from "node:fs"
import net from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const port = 5173

function command(name) {
  return process.platform === "win32" ? `${name}.cmd` : name
}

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

function run(bin, args, env, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: root,
      stdio: "inherit",
      env,
      shell: process.platform === "win32",
    })
    const timer = setTimeout(() => {
      child.kill("SIGTERM")
      reject(new Error(`${path.basename(bin)} timed out`))
    }, timeoutMs)
    child.on("exit", (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error(`${path.basename(bin)} exited ${code}`))
    })
  })
}

const electronBin = path.join(root, "node_modules", ".bin", command("electron"))
const outDir = mkdtempSync(path.join(tmpdir(), "openkey-smoke-"))

const already = await portOpen()
const vite = already
  ? null
  : spawn(command("npm"), ["run", "dev", "--", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], {
      cwd: root,
      stdio: "inherit",
      env: process.env,
    })

try {
  if (!already) await waitForPort()
  for (const phase of ["write", "read"]) {
    await run(electronBin, ["."], {
      ...process.env,
      OPENKEY_DEV: "1",
      OPENKEY_SMOKE: phase,
      OPENKEY_SMOKE_OUT: path.join(outDir, `${phase}.json`),
    }, 120000)
  }
} finally {
  if (vite && !vite.killed) vite.kill("SIGTERM")
}

const viteBin = path.join(root, "node_modules", ".bin", command("vite"))
await run(viteBin, ["build"], process.env, 120000)

const prodEnv = { ...process.env, OPENKEY_SMOKE: "prod", OPENKEY_SMOKE_OUT: path.join(outDir, "prod.json") }
delete prodEnv.OPENKEY_DEV
await run(electronBin, ["."], prodEnv, 120000)

console.log(`smoke ok (${outDir})`)
