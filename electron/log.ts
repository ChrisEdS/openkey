import { appendFileSync, mkdirSync } from "node:fs"
import path from "node:path"
import { joinAppPaths } from "./paths.js"

export function createLogger(userData: string): { logs: string; write: (message: string) => void } {
  const logs = joinAppPaths(userData).logs
  return {
    logs,
    write(message: string) {
      mkdirSync(logs, { recursive: true })
      appendFileSync(path.join(logs, "openkey.log"), `${new Date().toISOString()} ${message}\n`)
    },
  }
}
