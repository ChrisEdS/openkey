import { keyLabel, keyLabelFromOpenKey, openKeyCode } from "../analysis/openKey.ts"

const ENERGY_DESCRIPTION = "EnergyLevel"
const MUSICAL_KEY = "MusicalKey"
const GROW_PADDING = 512
const PITCH = "C#|D#|F#|G#|A#|Db|Eb|Gb|Ab|Bb|[A-G]"

export type Id3Frame = {
  id: string
  body: Uint8Array
}

export type Id3Tag = {
  version: 3 | 4
  frames: Id3Frame[]
  audio: Uint8Array
}

type StoredFrame = Id3Frame & {
  raw: Uint8Array
  flags: Uint8Array
}

type ParsedTag = {
  version: 3 | 4
  frames: StoredFrame[]
  audio: Uint8Array
  tagBodySize: number
  hadTag: boolean
  hadFooter: boolean
}

export function readId3(data: Uint8Array): Id3Tag {
  const parsed = readTag(data)
  return {
    version: parsed.version,
    frames: parsed.frames.map((frame) => ({ id: frame.id, body: frame.body })),
    audio: parsed.audio,
  }
}

export type StoredKey = {
  keyLabel: string | null
  openKey: string | null
  energy: number | null
  bpm: number | null
}

export function emptyStoredKey(): StoredKey {
  return { keyLabel: null, openKey: null, energy: null, bpm: null }
}

/** True when the tag already has a musical key or an Open Key. That alone is not a finished scan. */
export function shouldSkipStoredKey(stored: Pick<StoredKey, "keyLabel" | "openKey">): boolean {
  return stored.keyLabel != null || stored.openKey != null
}

/** True when EnergyLevel is an integer from 1 to 10. A key or a comment alone is not energy. */
export function hasStoredEnergy(stored: Pick<StoredKey, "energy"> | null | undefined): boolean {
  const energy = stored?.energy
  return energy != null && Number.isInteger(energy) && energy >= 1 && energy <= 10
}

export type FinishedScan = {
  brightness: number | null
  shape: string | null
}

/**
 * Skip Essentia only when this session already has brightness and shape.
 * A key tag is partial: brightness and shape are never stored in the file. Rescan opts back in.
 */
export function shouldSkipAnalysis(finished: FinishedScan | null | undefined, rescan = false): boolean {
  if (rescan) return false
  return finished != null && finished.brightness != null && finished.shape != null
}

/** Toolbar rescan: skipped rows, plus every other file that already has a key tag. */
export function isBulkRescanTarget(track: {
  status: string
  stored?: Pick<StoredKey, "keyLabel" | "openKey"> | null
}): boolean {
  if (track.status === "analyzing" || track.status === "writing") return false
  if (track.status === "skipped") return true
  return track.stored != null && shouldSkipStoredKey(track.stored)
}

export type MergedFields = {
  keyLabel: string | null
  openKey: string | null
  bpm: number | null
  energy: number | null
  brightness: number | null
  shape: "L" | "B" | "D" | null
}

/** Stored tags fill key, Open Key, BPM, and energy. Brightness and shape come only from analysis. */
export function mergeShown(
  analysis:
    | {
        keyLabel: string
        openKey: string
        bpm: number | null
        energy: number
        brightness: number
        shape: "L" | "B" | "D"
      }
    | null
    | undefined,
  stored: StoredKey | null | undefined,
): MergedFields | null {
  if (!analysis && !stored) return null
  return {
    keyLabel: analysis?.keyLabel ?? stored?.keyLabel ?? null,
    openKey: analysis?.openKey ?? stored?.openKey ?? null,
    bpm: analysis?.bpm ?? stored?.bpm ?? null,
    energy: analysis?.energy ?? stored?.energy ?? null,
    brightness: analysis?.brightness ?? null,
    shape: analysis?.shape ?? null,
  }
}

export function readStoredKey(data: Uint8Array): StoredKey {
  let tag: ParsedTag
  try {
    tag = readTag(data)
  } catch {
    return emptyStoredKey()
  }
  let tkey: string | null = null
  let musical: string | null = null
  let comment: string | null = null
  let energyText: string | null = null
  let bpmText: string | null = null
  for (const frame of tag.frames) {
    let body: Uint8Array
    try {
      body = logicalBody(tag.version, frame)
    } catch {
      continue
    }
    if (frame.id === "TKEY" && tkey == null) tkey = readText(body)
    if (frame.id === "TBPM" && bpmText == null) bpmText = readText(body)
    if (frame.id === "TXXX") {
      const field = readTxxx(body)
      if (field?.description === ENERGY_DESCRIPTION && energyText == null) energyText = field.value
      if (field?.description === MUSICAL_KEY && musical == null) musical = field.value
    }
    if (frame.id === "COMM" && comment == null) {
      const field = readComm(body)
      if (field?.description === "") comment = field.text
    }
  }
  return interpretStored({ tkey, musical, comment, energyText, bpmText })
}

/** Byte length of the ID3 tag, including header and footer. Null when the file has no ID3 header. */
export function id3PrefixLength(header: Uint8Array): number | null {
  if (header.length < 10 || header[0] !== 0x49 || header[1] !== 0x44 || header[2] !== 0x33) return null
  const size = decodeSyncsafe(header, 6)
  const footer = header[3] === 4 && (header[5] & 0x10) !== 0 ? 10 : 0
  return 10 + size + footer
}

/** Read the ID3 header only. Audio after the tag is not loaded. */
export async function readStoredKeyFile(file: Blob): Promise<StoredKey> {
  const head = new Uint8Array(await file.slice(0, 10).arrayBuffer())
  const length = id3PrefixLength(head)
  if (length == null) return readStoredKey(head)
  const total = Math.min(file.size, length)
  const bytes = total === head.length ? head : new Uint8Array(await file.slice(0, total).arrayBuffer())
  return readStoredKey(bytes)
}

export function readEnergyFields(data: Uint8Array): { energyLevel: string | null; comment: string | null } {
  const tag = readTag(data)
  let energyLevel: string | null = null
  let comment: string | null = null
  for (const frame of tag.frames) {
    const body = logicalBody(tag.version, frame)
    if (frame.id === "TXXX" && energyLevel === null) {
      const field = readTxxx(body)
      if (field?.description === ENERGY_DESCRIPTION) energyLevel = field.value
    }
    if (frame.id === "COMM" && comment === null) {
      const field = readComm(body)
      if (field?.description === "") comment = field.text
    }
  }
  return { energyLevel, comment }
}

export type TagSelection = {
  energy?: number
  openKey?: string
  keyLabel?: string
  bpm?: number
  /** Mixed In Key comment token, for example "8A - Energy 7". */
  comment?: string
}

export function writeEnergy(data: Uint8Array, energy: number): Uint8Array {
  return writeTags(data, { energy, comment: `Energy ${energy}` })
}

/** Camelot key and energy, the comment Mixed In Key writes. */
export function formatMixedInKeyComment(openKey: string, energy: number): string {
  return `${openKey} - Energy ${energy}`
}

export function writeTags(data: Uint8Array, fields: TagSelection): Uint8Array {
  const writesEnergy = fields.energy != null
  const writesOpenKey = Boolean(fields.openKey)
  const writesMusical = Boolean(fields.keyLabel)
  const writesBpm = fields.bpm != null
  const writesComment = Boolean(fields.comment)
  if (!writesEnergy && !writesOpenKey && !writesMusical && !writesBpm && !writesComment) {
    throw new Error("Choose at least one tag to write")
  }
  if (writesEnergy && (!Number.isInteger(fields.energy) || fields.energy! < 1 || fields.energy! > 10)) {
    throw new Error("Energy must be an integer from 1 to 10")
  }
  if (writesBpm && (!Number.isFinite(fields.bpm) || fields.bpm! <= 0)) {
    throw new Error("BPM must be a positive number")
  }
  const parsed = readTag(data)
  const frames = updateFrames(parsed.version, parsed.frames, fields)
  return assemble(parsed, frames)
}

function updateFrames(version: 3 | 4, frames: StoredFrame[], fields: TagSelection): StoredFrame[] {
  const writesEnergy = fields.energy != null
  const writesOpenKey = Boolean(fields.openKey)
  const writesMusical = Boolean(fields.keyLabel)
  const writesKey = writesOpenKey || writesMusical
  const writesBpm = fields.bpm != null
  const writesComment = Boolean(fields.comment)
  const storeMusicalSeparately = writesOpenKey && writesMusical
  const tkeyValue = writesOpenKey ? fields.openKey! : musicalKeyCode(fields.keyLabel!)
  let wroteEnergy = false
  let wroteComment = false
  let wroteTkey = false
  let wroteMusical = false
  let wroteBpm = false
  const next: StoredFrame[] = []

  for (const frame of frames) {
    const protectedFrame = isProtected(version, frame.flags)
    if (protectedFrame && writesEnergy && frame.id === "TXXX") {
      throw new Error("This MP3 has a compressed or encrypted text frame, so it was left unchanged")
    }
    if (protectedFrame && writesComment && frame.id === "COMM") {
      throw new Error("This MP3 has a compressed or encrypted text frame, so it was left unchanged")
    }
    if (protectedFrame && storeMusicalSeparately && frame.id === "TXXX") {
      throw new Error("This MP3 has a compressed or encrypted text frame, so it was left unchanged")
    }
    if (protectedFrame && writesKey && frame.id === "TKEY") {
      throw new Error("This MP3 has a compressed or encrypted key frame, so it was left unchanged")
    }
    if (protectedFrame && writesBpm && frame.id === "TBPM") {
      throw new Error("This MP3 has a compressed or encrypted tempo frame, so it was left unchanged")
    }

    const body = logicalBody(version, frame)
    if (frame.id === "TXXX") {
      const field = readTxxx(body)
      if (writesEnergy && field?.description === ENERGY_DESCRIPTION) {
        if (!wroteEnergy) {
          next.push(makeFrame(version, "TXXX", buildTxxx(ENERGY_DESCRIPTION, String(fields.energy))))
          wroteEnergy = true
        }
        continue
      }
      if (storeMusicalSeparately && field?.description === "MusicalKey") {
        if (!wroteMusical) {
          next.push(makeFrame(version, "TXXX", buildTxxx("MusicalKey", fields.keyLabel!)))
          wroteMusical = true
        }
        continue
      }
    }
    if (writesComment && frame.id === "COMM") {
      const field = readComm(body)
      if (field?.description === "") {
        const text = applyMixedInKeyComment(field.text, fields.comment!)
        next.push(makeFrame(version, "COMM", buildComm(field.language, "", text)))
        wroteComment = true
        continue
      }
    }
    if (writesKey && frame.id === "TKEY") {
      if (!wroteTkey) {
        next.push(makeFrame(version, "TKEY", buildText(tkeyValue)))
        wroteTkey = true
      }
      continue
    }
    if (writesBpm && frame.id === "TBPM") {
      if (!wroteBpm) {
        next.push(makeFrame(version, "TBPM", buildText(formatTempo(fields.bpm!))))
        wroteBpm = true
      }
      continue
    }
    next.push(frame)
  }

  if (writesEnergy && !wroteEnergy) {
    next.push(makeFrame(version, "TXXX", buildTxxx(ENERGY_DESCRIPTION, String(fields.energy))))
  }
  if (writesComment && !wroteComment) {
    next.push(makeFrame(version, "COMM", buildComm("eng", "", fields.comment!)))
  }
  if (writesKey && !wroteTkey) next.push(makeFrame(version, "TKEY", buildText(tkeyValue)))
  if (storeMusicalSeparately && !wroteMusical) {
    next.push(makeFrame(version, "TXXX", buildTxxx("MusicalKey", fields.keyLabel!)))
  }
  if (writesBpm && !wroteBpm) next.push(makeFrame(version, "TBPM", buildText(formatTempo(fields.bpm!))))
  return next
}

function interpretStored(parts: {
  tkey: string | null
  musical: string | null
  comment: string | null
  energyText: string | null
  bpmText: string | null
}): StoredKey {
  const tkeyOpen = parts.tkey ? normalizeOpenKey(parts.tkey) : null
  const tkeyMusical = parts.tkey && !tkeyOpen ? canonicalMusical(parts.tkey) : null
  const frameMusical = parts.musical ? canonicalMusical(parts.musical) : null
  const commentOpen = openKeyInComment(parts.comment)
  const openKey =
    tkeyOpen ??
    openFromMusical(frameMusical) ??
    openFromMusical(tkeyMusical) ??
    commentOpen
  const keyLabelText =
    (frameMusical ? keyLabel(frameMusical.key, frameMusical.scale) : null) ??
    (tkeyMusical ? keyLabel(tkeyMusical.key, tkeyMusical.scale) : null) ??
    (openKey ? keyLabelFromOpenKey(openKey) : null)
  return {
    keyLabel: keyLabelText,
    openKey,
    energy: parseEnergy(parts.energyText),
    bpm: parseBpm(parts.bpmText),
  }
}

function openFromMusical(musical: { key: string; scale: "major" | "minor" } | null): string | null {
  if (!musical) return null
  return openKeyCode(musical.key, musical.scale)
}

function normalizeOpenKey(text: string): string | null {
  const match = /^\s*((?:1[0-2]|[1-9])[AB])\s*$/i.exec(text)
  return match?.[1] ? match[1].toUpperCase() : null
}

function openKeyInComment(text: string | null): string | null {
  if (!text) return null
  const match = /(?:^|\s)((?:1[0-2]|[1-9])[AB])\s*[-–—]\s*Energy\s+\d{1,2}\b/i.exec(text)
  return match?.[1] ? match[1].toUpperCase() : null
}

function canonicalMusical(text: string): { key: string; scale: "major" | "minor" } | null {
  const trimmed = text.trim()
  const word = new RegExp(`^(${PITCH})\\s+(major|minor)$`, "i").exec(trimmed)
  if (word?.[1] && word[2]) return musicalFromCode(word[1], word[2].toLowerCase() === "minor" ? "minor" : "major")
  const short = new RegExp(`^(${PITCH})(m)?$`, "i").exec(trimmed)
  if (!short?.[1]) return null
  return musicalFromCode(short[1], short[2] ? "minor" : "major")
}

function musicalFromCode(key: string, scale: "major" | "minor"): { key: string; scale: "major" | "minor" } | null {
  const code = openKeyCode(key, scale)
  const label = code ? keyLabelFromOpenKey(code) : null
  if (!label) return null
  const match = /^(.*) (major|minor)$/.exec(label)
  if (!match?.[1] || !match[2]) return null
  return { key: match[1], scale: match[2] === "minor" ? "minor" : "major" }
}

function parseEnergy(text: string | null): number | null {
  if (!text || !/^\d+$/.test(text.trim())) return null
  const value = Number(text)
  if (!Number.isInteger(value) || value < 1 || value > 10) return null
  return value
}

function parseBpm(text: string | null): number | null {
  if (!text) return null
  const value = Number(text.trim())
  if (!Number.isFinite(value) || value <= 0) return null
  return value
}

function readText(body: Uint8Array): string | null {
  if (body.length < 1 || body[0] > 3) return null
  try {
    const text = readEncoded(body, 1, body[0]).text.trim()
    return text === "" ? null : text
  } catch {
    return null
  }
}

function musicalKeyCode(label: string): string {
  const match = /^(.*) (major|minor)$/.exec(label)
  if (!match) return label
  return match[2] === "minor" ? `${match[1]}m` : match[1]
}

function formatTempo(bpm: number): string {
  const rounded = Math.round(bpm * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function buildText(value: string): Uint8Array {
  const text = latin1Bytes(value)
  const body = new Uint8Array(1 + text.length + 1)
  body.set(text, 1)
  return body
}

export function applyEnergyToken(text: string, energy: number): string {
  return applyMixedInKeyComment(text, `Energy ${energy}`)
}

/** Puts the Mixed In Key token in front of the comment and replaces an older one. */
export function applyMixedInKeyComment(text: string, token: string): string {
  const kept = text
    .replace(/\b\d{1,2}[AB]\s*[-–—]\s*Energy\s+\d{1,2}\b/gi, " ")
    .replace(/\bEnergy\s+\d{1,2}\b/g, " ")
    .replace(/^\s*\d{1,2}[AB]\s*[-–—]\s*/i, "")
    .replace(/[|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (kept === "" || kept === token) return token
  return `${token} ${kept}`
}

function assemble(parsed: ParsedTag, frames: StoredFrame[]): Uint8Array {
  const frameBytes = concat(frames.map((frame) => frame.raw))
  const fits = parsed.hadTag && frameBytes.length <= parsed.tagBodySize
  const padding = fits ? parsed.tagBodySize - frameBytes.length : GROW_PADDING
  const bodySize = frameBytes.length + padding
  const keepFooter = parsed.hadFooter && fits
  const header = buildHeader(parsed.version, bodySize, keepFooter)
  const parts = [header, frameBytes, new Uint8Array(padding)]
  if (keepFooter) parts.push(header)
  parts.push(parsed.audio)
  return concat(parts)
}

function readTag(data: Uint8Array): ParsedTag {
  if (data.length < 10 || data[0] !== 0x49 || data[1] !== 0x44 || data[2] !== 0x33) {
    return {
      version: 3,
      frames: [],
      audio: data.slice(),
      tagBodySize: 0,
      hadTag: false,
      hadFooter: false,
    }
  }

  const versionByte = data[3]
  if (versionByte === 2) return readV22(data)
  if (versionByte !== 3 && versionByte !== 4) throw new Error(`ID3v2.${versionByte} is not supported`)
  const version = versionByte as 3 | 4
  const flags = data[5]
  const tagBodySize = decodeSyncsafe(data, 6)
  const hadFooter = version === 4 && (flags & 0x10) !== 0
  const audioStart = 10 + tagBodySize + (hadFooter ? 10 : 0)
  if (audioStart > data.length) throw new Error("ID3 tag is larger than the file")

  let body = data.slice(10, 10 + tagBodySize)
  if (version === 3 && (flags & 0x80) !== 0) body = deunsync(body)

  let offset = 0
  if ((flags & 0x40) !== 0) {
    if (body.length < 4) throw new Error("ID3 extended header is truncated, so the file was left unchanged")
    const extendedSize = version === 3 ? decodeUint32(body, 0) + 4 : decodeSyncsafe(body, 0)
    if (extendedSize < 4 || extendedSize > body.length) {
      throw new Error("ID3 extended header is invalid, so the file was left unchanged")
    }
    offset = extendedSize
  }

  const frames: StoredFrame[] = []
  while (offset + 10 <= body.length) {
    if (body[offset] === 0) break
    const id = latin1(body.subarray(offset, offset + 4))
    if (!/^[A-Z0-9]{4}$/.test(id)) break
    const size = version === 4 ? decodeSyncsafe(body, offset + 4) : decodeUint32(body, offset + 4)
    if (offset + 10 + size > body.length) {
      throw new Error("ID3 frame is truncated, so the file was left unchanged")
    }
    const raw = body.slice(offset, offset + 10 + size)
    frames.push({
      id,
      raw,
      flags: raw.slice(8, 10),
      body: raw.slice(10),
    })
    offset += 10 + size
  }

  if (offset < body.length && body[offset] !== 0) {
    throw new Error("ID3 tag could not be parsed safely, so the file was left unchanged")
  }

  return {
    version,
    frames,
    audio: data.slice(audioStart),
    tagBodySize,
    hadTag: true,
    hadFooter,
  }
}

const V22_TO_V23: Record<string, string> = {
  BUF: "RBUF",
  CNT: "PCNT",
  COM: "COMM",
  CRA: "AENC",
  ETC: "ETCO",
  GEO: "GEOB",
  IPL: "IPLS",
  LNK: "LINK",
  MCI: "MCDI",
  MLL: "MLLT",
  PIC: "APIC",
  POP: "POPM",
  REV: "RVRB",
  SLT: "SYLT",
  STC: "SYTC",
  TAL: "TALB",
  TBP: "TBPM",
  TCM: "TCOM",
  TCO: "TCON",
  TCR: "TCOP",
  TDA: "TDAT",
  TDY: "TDLY",
  TEN: "TENC",
  TFT: "TFLT",
  TIM: "TIME",
  TKE: "TKEY",
  TLA: "TLAN",
  TLE: "TLEN",
  TMT: "TMED",
  TOA: "TOPE",
  TOF: "TOFN",
  TOL: "TOLY",
  TOR: "TORY",
  TOT: "TOAL",
  TP1: "TPE1",
  TP2: "TPE2",
  TP3: "TPE3",
  TP4: "TPE4",
  TPA: "TPOS",
  TPB: "TPUB",
  TRC: "TSRC",
  TRD: "TRDA",
  TRK: "TRCK",
  TSI: "TSIZ",
  TSS: "TSSE",
  TT1: "TIT1",
  TT2: "TIT2",
  TT3: "TIT3",
  TXT: "TEXT",
  TXX: "TXXX",
  TYE: "TYER",
  UFI: "UFID",
  ULT: "USLT",
  WAF: "WOAF",
  WAR: "WOAR",
  WAS: "WOAS",
  WCM: "WCOM",
  WCP: "WCOP",
  WPB: "WPUB",
  WXX: "WXXX",
}

const IMAGE_MIME: Record<string, string> = {
  JPG: "image/jpeg",
  JPEG: "image/jpeg",
  PNG: "image/png",
  GIF: "image/gif",
  BMP: "image/bmp",
  TIF: "image/tiff",
  TIFF: "image/tiff",
}

/** ID3v2.2 is read and saved as ID3v2.3. Frame bodies that already match stay as they are. */
function readV22(data: Uint8Array): ParsedTag {
  const flags = data[5]
  if ((flags & 0x40) !== 0) {
    throw new Error("This MP3 has a compressed ID3v2.2 tag, so it was left unchanged")
  }
  const tagBodySize = decodeSyncsafe(data, 6)
  const audioStart = 10 + tagBodySize
  if (audioStart > data.length) throw new Error("ID3 tag is larger than the file")

  let body = data.slice(10, audioStart)
  if ((flags & 0x80) !== 0) body = deunsync(body)

  const frames: StoredFrame[] = []
  let offset = 0
  while (offset + 6 <= body.length) {
    if (body[offset] === 0) break
    const id = latin1(body.subarray(offset, offset + 3))
    if (!/^[A-Z0-9]{3}$/.test(id)) break
    const size = decodeUint24(body, offset + 3)
    if (offset + 6 + size > body.length) {
      throw new Error("ID3 frame is truncated, so the file was left unchanged")
    }
    const frameBody = body.slice(offset + 6, offset + 6 + size)
    const mapped = V22_TO_V23[id]
    if (id === "EQU" || id === "RVA" || id === "CRM" || !mapped) {
      throw new Error("This MP3 has an ID3v2.2 frame this app cannot keep, so it was left unchanged")
    }
    frames.push(makeFrame(3, mapped, mapped === "APIC" ? pictureToApic(frameBody) : frameBody))
    offset += 6 + size
  }

  if (offset < body.length && body[offset] !== 0) {
    throw new Error("ID3 tag could not be parsed safely, so the file was left unchanged")
  }

  return {
    version: 3,
    frames,
    audio: data.slice(audioStart),
    tagBodySize: 0,
    hadTag: true,
    hadFooter: false,
  }
}

function pictureToApic(body: Uint8Array): Uint8Array {
  if (body.length < 5 || body[0] > 3) {
    throw new Error("This MP3 has a picture frame that could not be kept, so it was left unchanged")
  }
  const format = latin1(body.subarray(1, 4)).trim().toUpperCase()
  const mime = latin1Bytes(IMAGE_MIME[format] ?? "application/octet-stream")
  const description = readEncoded(body, 5, body[0])
  const image = body.subarray(description.next)
  const apic = new Uint8Array(1 + mime.length + 1 + 1 + (description.next - 5) + image.length)
  let offset = 0
  apic[offset] = body[0]
  offset += 1
  apic.set(mime, offset)
  offset += mime.length
  apic[offset] = 0
  offset += 1
  apic[offset] = body[4]
  offset += 1
  apic.set(body.subarray(5, description.next), offset)
  offset += description.next - 5
  apic.set(image, offset)
  return apic
}

function decodeUint24(data: Uint8Array, offset: number): number {
  return (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2]
}

function logicalBody(version: 3 | 4, frame: StoredFrame): Uint8Array {
  let body = frame.body
  if (version === 4 && (frame.flags[1] & 0x02) !== 0) body = deunsync(body)
  if (version === 4 && (frame.flags[1] & 0x01) !== 0) {
    if (body.length < 4) throw new Error("ID3 frame is truncated, so the file was left unchanged")
    body = body.subarray(4)
  }
  return body
}

function isProtected(version: 3 | 4, flags: Uint8Array): boolean {
  if (version === 3) return (flags[1] & 0xe0) !== 0
  return (flags[1] & 0x4d) !== 0
}

function deunsync(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(data.length)
  const view = new Uint8Array(buffer)
  let length = 0
  for (let i = 0; i < data.length; i++) {
    view[length] = data[i]
    length += 1
    if (data[i] === 0xff && data[i + 1] === 0x00) i += 1
  }
  return new Uint8Array(buffer, 0, length)
}

function readTxxx(body: Uint8Array): { description: string; value: string } | null {
  if (body.length < 2 || body[0] > 3) return null
  try {
    const description = readEncoded(body, 1, body[0])
    const value = readEncoded(body, description.next, body[0])
    return { description: description.text, value: value.text }
  } catch {
    return null
  }
}

function readComm(body: Uint8Array): { language: string; description: string; text: string } | null {
  if (body.length < 5 || body[0] > 3) return null
  const language = latin1(body.subarray(1, 4))
  try {
    const description = readEncoded(body, 4, body[0])
    const text = readEncoded(body, description.next, body[0])
    return { language, description: description.text, text: text.text }
  } catch {
    return null
  }
}

function readEncoded(data: Uint8Array, offset: number, encoding: number): { text: string; next: number } {
  if (encoding === 0) return readTerminated(data, offset, 1, (slice) => latin1(slice))
  if (encoding === 3) return readTerminated(data, offset, 1, (slice) => utf8(slice))
  if (encoding === 1) {
    if (offset + 1 < data.length && data[offset] === 0xff && data[offset + 1] === 0xfe) {
      return readUtf16(data, offset + 2, true)
    }
    if (offset + 1 < data.length && data[offset] === 0xfe && data[offset + 1] === 0xff) {
      return readUtf16(data, offset + 2, false)
    }
    return readUtf16(data, offset, true)
  }
  if (encoding === 2) return readUtf16(data, offset, false)
  throw new Error(`Unsupported ID3 text encoding ${encoding}`)
}

function readTerminated(
  data: Uint8Array,
  offset: number,
  width: number,
  decode: (slice: Uint8Array) => string,
): { text: string; next: number } {
  let end = offset
  while (end < data.length && data[end] !== 0) end += width
  const text = decode(data.subarray(offset, end))
  return { text, next: end < data.length ? end + width : end }
}

function readUtf16(data: Uint8Array, offset: number, littleEndian: boolean): { text: string; next: number } {
  let end = offset
  while (end + 1 < data.length && !(data[end] === 0 && data[end + 1] === 0)) end += 2
  const units: number[] = []
  for (let i = offset; i + 1 < end; i += 2) {
    units.push(littleEndian ? data[i] | (data[i + 1] << 8) : (data[i] << 8) | data[i + 1])
  }
  return {
    text: unitsToString(units),
    next: end + 1 < data.length ? end + 2 : end,
  }
}

function buildTxxx(description: string, value: string): Uint8Array {
  const desc = latin1Bytes(description)
  const text = latin1Bytes(value)
  const body = new Uint8Array(1 + desc.length + 1 + text.length + 1)
  body.set(desc, 1)
  body.set(text, 2 + desc.length)
  return body
}

function buildComm(language: string, description: string, text: string): Uint8Array {
  const lang = latin1Bytes(language.padEnd(3, " ").slice(0, 3))
  if (hasUnicode(description) || hasUnicode(text)) {
    const desc = utf16(description, true)
    const value = utf16(text, true)
    const body = new Uint8Array(1 + 3 + desc.length + value.length)
    body[0] = 1
    body.set(lang, 1)
    body.set(desc, 4)
    body.set(value, 4 + desc.length)
    return body
  }
  const desc = latin1Bytes(description)
  const value = latin1Bytes(text)
  const body = new Uint8Array(1 + 3 + desc.length + 1 + value.length)
  body.set(lang, 1)
  body.set(desc, 4)
  body.set(value, 5 + desc.length)
  return body
}

function makeFrame(version: 3 | 4, id: string, body: Uint8Array): StoredFrame {
  const raw = new Uint8Array(10 + body.length)
  raw.set(latin1Bytes(id), 0)
  raw.set(version === 4 ? encodeSyncsafe(body.length) : encodeUint32(body.length), 4)
  raw.set(body, 10)
  return { id, raw, flags: raw.slice(8, 10), body }
}

function buildHeader(version: 3 | 4, bodySize: number, footer: boolean): Uint8Array {
  const header = new Uint8Array(10)
  header[0] = 0x49
  header[1] = 0x44
  header[2] = 0x33
  header[3] = version
  header[5] = footer ? 0x10 : 0
  header.set(encodeSyncsafe(bodySize), 6)
  return header
}

function encodeSyncsafe(size: number): Uint8Array {
  return Uint8Array.from([
    (size >> 21) & 0x7f,
    (size >> 14) & 0x7f,
    (size >> 7) & 0x7f,
    size & 0x7f,
  ])
}

function encodeUint32(size: number): Uint8Array {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, size)
  return bytes
}

function decodeSyncsafe(data: Uint8Array, offset: number): number {
  return (
    ((data[offset] & 0x7f) << 21) |
    ((data[offset + 1] & 0x7f) << 14) |
    ((data[offset + 2] & 0x7f) << 7) |
    (data[offset + 3] & 0x7f)
  )
}

function decodeUint32(data: Uint8Array, offset: number): number {
  return new DataView(data.buffer, data.byteOffset + offset, 4).getUint32(0)
}

function latin1(data: Uint8Array): string {
  return unitsToString(Array.from(data))
}

function latin1Bytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code > 255) throw new Error("Text does not fit in Latin-1")
    bytes[i] = code
  }
  return bytes
}

function utf8(data: Uint8Array): string {
  return new TextDecoder("utf-8").decode(data)
}

function utf16(text: string, terminated: boolean): Uint8Array {
  const units: number[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code > 0xffff) {
      const value = code - 0x10000
      units.push(0xd800 + (value >> 10), 0xdc00 + (value & 0x3ff))
    } else {
      units.push(code)
    }
  }
  const bytes = new Uint8Array(2 + units.length * 2 + (terminated ? 2 : 0))
  bytes[0] = 0xff
  bytes[1] = 0xfe
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < units.length; i++) view.setUint16(2 + i * 2, units[i], true)
  return bytes
}

function hasUnicode(text: string): boolean {
  for (const char of text) {
    if ((char.codePointAt(0) ?? 0) > 255) return true
  }
  return false
}

function unitsToString(units: number[]): string {
  let text = ""
  for (let i = 0; i < units.length; i += 4096) {
    text += String.fromCharCode(...units.slice(i, i + 4096))
  }
  return text
}

function concat(parts: Uint8Array[]): Uint8Array {
  let length = 0
  for (const part of parts) length += part.length
  const out = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
