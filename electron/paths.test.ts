import path from "node:path"
import { describe, expect, it } from "vitest"
import { joinAppPaths } from "./paths.ts"

describe("app paths", () => {
  it("keeps logs under the user data directory", () => {
    const userData = path.join("home", "person", "Library", "Application Support", "openkey")
    const paths = joinAppPaths(userData)
    expect(paths.userData).toBe(userData)
    expect(paths.logs).toBe(path.join(userData, "logs"))
  })
})
