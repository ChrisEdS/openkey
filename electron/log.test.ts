import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { createLogger } from "./log.ts"

describe("logger", () => {
  it("appends lines under the user data logs directory", () => {
    const userData = mkdtempSync(path.join(tmpdir(), "openkey-log-"))
    const logger = createLogger(userData)
    logger.write("start")
    const text = readFileSync(path.join(logger.logs, "openkey.log"), "utf8")
    expect(logger.logs).toBe(path.join(userData, "logs"))
    expect(text).toContain("start")
  })
})
