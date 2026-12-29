import { describe, expect, it } from "vitest"
import { isAllowedExternalUrl, isAppUrl, isOpenKeyLink } from "./allowlist.ts"

describe("external links", () => {
  it("allows the sponsor and profile pages", () => {
    expect(isAllowedExternalUrl("https://github.com/sponsors/ChrisEdS")).toBe(true)
    expect(isAllowedExternalUrl("https://github.com/sponsors")).toBe(true)
    expect(isAllowedExternalUrl("https://github.com/sponsors/")).toBe(true)
    expect(isAllowedExternalUrl("https://github.com/ChrisEdS")).toBe(true)
    expect(isAllowedExternalUrl("https://github.com/ChrisEdS/openkey")).toBe(true)
  })

  it("rejects other hosts, schemes, and paths", () => {
    expect(isAllowedExternalUrl("http://github.com/sponsors")).toBe(false)
    expect(isAllowedExternalUrl("https://github.com/other")).toBe(false)
    expect(isAllowedExternalUrl("https://evil.com/sponsors")).toBe(false)
    expect(isAllowedExternalUrl("https://github.com.evil.com/sponsors")).toBe(false)
    expect(isAllowedExternalUrl("https://user:pass@github.com/sponsors")).toBe(false)
    expect(isAllowedExternalUrl("https://github.com/sponsorsomething")).toBe(false)
    expect(isAllowedExternalUrl("https://github.com/sponsors/ChrisEdS/../../other")).toBe(false)
    expect(isAllowedExternalUrl("javascript:alert(1)")).toBe(false)
    expect(isAllowedExternalUrl("not a url")).toBe(false)
  })
})

describe("app urls", () => {
  it("accepts the dev server and the packaged origin", () => {
    expect(isAppUrl("http://127.0.0.1:5173/", true)).toBe(true)
    expect(isAppUrl("http://localhost:5173/assets/app.js", true)).toBe(true)
    expect(isAppUrl("openkey-app://app/index.html", false)).toBe(true)
  })

  it("rejects other origins", () => {
    expect(isAppUrl("http://127.0.0.1:5174/", true)).toBe(false)
    expect(isAppUrl("https://127.0.0.1:5173/", true)).toBe(false)
    expect(isAppUrl("http://127.0.0.1:5173/", false)).toBe(false)
    expect(isAppUrl("openkey-app://evil/index.html", true)).toBe(false)
    expect(isAppUrl("https://github.com/sponsors/ChrisEdS", true)).toBe(false)
  })
})

describe("deep links", () => {
  it("recognizes the openkey scheme only", () => {
    expect(isOpenKeyLink("openkey://focus")).toBe(true)
    expect(isOpenKeyLink("https://github.com/ChrisEdS")).toBe(false)
    expect(isOpenKeyLink("openkey")).toBe(false)
  })
})
