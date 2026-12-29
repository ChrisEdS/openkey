export type SmokePhase = "write" | "read" | "prod"

export function smokeSource(phase: SmokePhase): string {
  if (phase === "prod") return prodScript
  if (phase === "read") return readScript
  return writeScript
}

const idbHelpers = `
function openSmokeDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("openkey-desktop-smoke", 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv")
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}
function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite")
    tx.objectStore("kv").put(value, key)
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => reject(tx.error)
  })
}
function idbGet(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readonly")
    const request = tx.objectStore("kv").get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
`

const writeScript = `(async () => {
${idbHelpers}
  console.log("smoke: start")
  const desktop = window.openkeyDesktop
  if (!desktop) throw new Error("desktop bridge missing")
  const denied = await desktop.openExternal("https://example.com")
  const version = await desktop.getVersion()
  const paths = await desktop.getPaths()
  console.log("smoke: analyze")
  const rate = 44100
  const samples = new Float32Array(rate)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.2
  const mod = await import("/src/analysis/client.ts")
  const analysis = await Promise.race([
    mod.analyzeSamples(samples, rate),
    new Promise((_, reject) => setTimeout(() => reject(new Error("analysis timed out")), 40000)),
  ])
  console.log("smoke: analyzed")
  const root = await navigator.storage.getDirectory()
  const dir = await root.getDirectoryHandle("openkey-smoke", { create: true })
  const file = await dir.getFileHandle("note.txt", { create: true })
  const writable = await file.createWritable()
  await writable.write("saved")
  await writable.close()
  const db = await openSmokeDb()
  await idbPut(db, "dir", dir)
  await idbPut(db, "note", "saved")
  db.close()
  return {
    denied,
    version,
    userData: typeof paths.userData === "string" && paths.userData.length > 0,
    logs: typeof paths.logs === "string" && paths.logs.endsWith("logs"),
    pick: typeof showOpenFilePicker,
    directory: typeof showDirectoryPicker,
    keyLabel: analysis.keyLabel,
    energy: analysis.energy,
    title: document.title,
  }
})()`

const readScript = `(async () => {
${idbHelpers}
  const root = await navigator.storage.getDirectory()
  const live = await root.getDirectoryHandle("openkey-smoke")
  const db = await openSmokeDb()
  const stored = await idbGet(db, "dir")
  const note = await idbGet(db, "note")
  const same = stored && typeof stored.isSameEntry === "function" ? await stored.isSameEntry(live) : false
  const file = await stored.getFileHandle("note.txt")
  const text = await (await file.getFile()).text()
  db.close()
  await root.removeEntry("openkey-smoke", { recursive: true })
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("openkey-desktop-smoke")
    request.onsuccess = () => resolve(true)
    request.onerror = () => reject(request.error)
  })
  return {
    same,
    note,
    text,
    directory: typeof showDirectoryPicker,
    title: document.title,
  }
})()`

const prodScript = `(async () => {
  const desktop = window.openkeyDesktop
  if (!desktop) throw new Error("desktop bridge missing")
  const denied = await desktop.openExternal("https://example.com")
  const version = await desktop.getVersion()
  const script = document.querySelector("script[type=module]")
  const code = script ? await (await fetch(script.src)).text() : ""
  const match = code.match(/assets\\/worker-[A-Za-z0-9_-]+\\.js/)
  if (!match) throw new Error("worker bundle missing")
  const rate = 44100
  const samples = new Float32Array(rate)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.2
  const analysis = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL("/" + match[0], location.origin), { type: "module" })
    const timer = setTimeout(() => {
      worker.terminate()
      reject(new Error("analysis timed out"))
    }, 60000)
    worker.onmessage = (event) => {
      clearTimeout(timer)
      worker.terminate()
      if (event.data && event.data.result) resolve(event.data.result)
      else reject(new Error((event.data && event.data.error) || "analysis failed"))
    }
    worker.onerror = (event) => {
      clearTimeout(timer)
      worker.terminate()
      reject(new Error(event.message || "worker failed to load"))
    }
    worker.postMessage({ id: 1, samples, sampleRate: rate }, [samples.buffer])
  })
  const root = await navigator.storage.getDirectory()
  const dir = await root.getDirectoryHandle("openkey-smoke-prod", { create: true })
  const file = await dir.getFileHandle("note.txt", { create: true })
  const writable = await file.createWritable()
  await writable.write("saved")
  await writable.close()
  const written = await (await file.getFile()).text()
  await root.removeEntry("openkey-smoke-prod", { recursive: true })
  return {
    denied,
    version,
    origin: location.origin,
    title: document.title,
    pick: typeof showOpenFilePicker,
    directory: typeof showDirectoryPicker,
    written,
    keyLabel: analysis.keyLabel,
    energy: analysis.energy,
  }
})()`
