import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { readDistResponse, resolveDistFile } from "./distFiles.ts"

describe("packaged files", () => {
  it("resolves files inside dist and rejects traversal", () => {
    const root = mkdtempSync(path.join(tmpdir(), "openkey-dist-"))
    expect(resolveDistFile(root, "openkey-app://app/index.html")).toBe(path.join(root, "index.html"))
    expect(resolveDistFile(root, "openkey-app://app/")).toBe(path.join(root, "index.html"))
    expect(resolveDistFile(root, "openkey-app://app/../package.json")).toBe(path.join(root, "package.json"))
    expect(resolveDistFile(root, "openkey-app://app/foo/../../../etc/passwd")).toBe(path.join(root, "etc", "passwd"))
    expect(resolveDistFile(root, "openkey-app://app/..%2f..%2fetc/passwd")).toBeNull()
    expect(resolveDistFile(root, "openkey-app://evil/index.html")).toBeNull()
    expect(resolveDistFile(root, "https://example.com/index.html")).toBeNull()
  })

  it("serves a file with a javascript type", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "openkey-dist-"))
    writeFileSync(path.join(root, "app.js"), "console.log(1)\n")
    const response = await readDistResponse(root, "openkey-app://app/app.js")
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/javascript; charset=utf-8")
    expect(await response.text()).toContain("console.log")
  })

  it("sets a wasm-safe content security policy on html", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "openkey-dist-"))
    writeFileSync(path.join(root, "index.html"), "<!doctype html>")
    const response = await readDistResponse(root, "openkey-app://app/")
    const policy = response.headers.get("content-security-policy") ?? ""
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'")
    expect(policy).not.toContain("'unsafe-eval'")
  })

  it("returns 404 when the file is missing", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "openkey-dist-"))
    const response = await readDistResponse(root, "openkey-app://app/missing.js")
    expect(response.status).toBe(404)
  })
})
