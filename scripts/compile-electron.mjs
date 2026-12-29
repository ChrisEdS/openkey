import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"

const outDir = "dist-electron"
mkdirSync(outDir, { recursive: true })

const esm = {
  module: ts.ModuleKind.ES2022,
  target: ts.ScriptTarget.ES2023,
  verbatimModuleSyntax: true,
}

const cjs = {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2023,
  esModuleInterop: true,
}

function emit(file, options) {
  const source = readFileSync(path.join("electron", file), "utf8")
  const result = ts.transpileModule(source, { compilerOptions: options, fileName: file })
  if (result.diagnostics?.length) {
    for (const diagnostic of result.diagnostics) {
      console.error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
    }
    process.exit(1)
  }
  const js = file.replace(/\.ts$/, ".js")
  writeFileSync(path.join(outDir, js), result.outputText)
}

for (const file of ["allowlist.ts", "paths.ts", "distFiles.ts", "log.ts", "smokeSource.ts", "main.ts"]) {
  emit(file, esm)
}

emit("preload.ts", cjs)
renameSync(path.join(outDir, "preload.js"), path.join(outDir, "preload.cjs"))
