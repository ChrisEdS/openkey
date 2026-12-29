import { readFile } from "node:fs/promises"
import path from "node:path"

export const APP_SCHEME = "openkey-app"
export const APP_HOST = "app"

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
}

export function resolveDistFile(distRoot: string, requestUrl: string): string | null {
  let url: URL
  try {
    url = new URL(requestUrl)
  } catch {
    return null
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.hostname !== APP_HOST) return null
  let pathname = url.pathname
  if (pathname === "" || pathname === "/") pathname = "/index.html"
  if (pathname.endsWith("/")) pathname += "index.html"
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes("\0")) return null
  const relative = decoded.replace(/^\/+/, "")
  if (relative.split("/").some((part) => part === ".." || part === "")) return null
  const root = path.resolve(distRoot)
  const file = path.resolve(root, relative)
  const prefix = root.endsWith(path.sep) ? root : root + path.sep
  if (file !== root && !file.startsWith(prefix)) return null
  return file
}

export async function readDistResponse(distRoot: string, requestUrl: string): Promise<Response> {
  const file = resolveDistFile(distRoot, requestUrl)
  if (!file) return new Response("Not found", { status: 404 })
  try {
    const body = await readFile(file)
    const extension = path.extname(file).toLowerCase()
    const type = TYPES[extension] ?? "application/octet-stream"
    const headers: Record<string, string> = { "content-type": type }
    if (extension === ".html") {
      headers["content-security-policy"] = [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval'",
        "style-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-src 'none'",
      ].join("; ")
    }
    return new Response(body, { headers })
  } catch {
    return new Response("Not found", { status: 404 })
  }
}
