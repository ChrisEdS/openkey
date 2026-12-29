import path from "node:path"

export function joinAppPaths(userData: string): { userData: string; logs: string } {
  return {
    userData,
    logs: path.join(userData, "logs"),
  }
}
