import { spawn } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const bin = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "electron-builder.cmd" : "electron-builder")
const env = { ...process.env }
if (env.OPENKEY_SIGN !== "1") env.CSC_IDENTITY_AUTO_DISCOVERY = "false"

const child = spawn(bin, process.argv.slice(2), {
  cwd: root,
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
})

child.on("exit", (code) => {
  process.exit(code ?? 1)
})
