export const IPC = {
  getPaths: "desktop:get-paths",
  getVersion: "desktop:get-version",
  openExternal: "desktop:open-external",
} as const

const HOST = "github.com"

export function isAllowedExternalUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== "https:") return false
  if (url.username || url.password) return false
  if (url.hostname !== HOST) return false
  const path = url.pathname.length > 1 && url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname
  return path === "/sponsors" || path.startsWith("/sponsors/") || path === "/ChrisEdS" || path.startsWith("/ChrisEdS/")
}

export function isOpenKeyLink(raw: string): boolean {
  try {
    return new URL(raw).protocol === "openkey:"
  } catch {
    return false
  }
}

export function isAppUrl(raw: string, dev: boolean): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol === "openkey-app:" && url.hostname === "app") return true
  if (!dev || url.protocol !== "http:") return false
  if (url.port !== "5173") return false
  return url.hostname === "127.0.0.1" || url.hostname === "localhost"
}
