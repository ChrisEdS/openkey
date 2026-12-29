import { mkdirSync, writeFileSync } from "node:fs"
import { deflateSync } from "node:zlib"
import path from "node:path"
import { fileURLToPath } from "node:url"

const size = 1024
const units = 32
const ink = [20, 18, 14]
const amber = [228, 162, 58]

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const name = Buffer.from(type)
  const body = Buffer.concat([name, data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function png(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1)
    raw[row] = 0
    rgba.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

function cover(sdf, pixel) {
  return Math.min(1, Math.max(0, 0.5 - sdf / pixel))
}

function roundedBox(x, y, radius) {
  const half = units / 2
  const qx = Math.abs(x - half) - (half - radius)
  const qy = Math.abs(y - half) - (half - radius)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius
}

function ring(x, y, radius, width) {
  return Math.abs(Math.hypot(x - 16, y - 16) - radius) - width / 2
}

function segment(x, y, ax, ay, bx, by, width) {
  const abx = bx - ax
  const aby = by - ay
  const length = abx * abx + aby * aby
  const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / length))
  return Math.hypot(x - (ax + abx * t), y - (ay + aby * t)) - width / 2
}

function sample(px, py) {
  const pixel = units / size
  const x = (px + 0.5) * pixel
  const y = (py + 0.5) * pixel
  const plate = cover(roundedBox(x, y, 8), pixel)
  const mark = Math.max(
    cover(ring(x, y, 6, 2), pixel),
    cover(segment(x, y, 16, 4, 16, 10, 2), pixel),
    cover(segment(x, y, 16, 22, 16, 28, 2), pixel),
    cover(segment(x, y, 4, 16, 10, 16, 2), pixel),
    cover(segment(x, y, 22, 16, 28, 16, 2), pixel),
  )
  const alpha = Math.min(1, plate)
  const mix = plate <= 0 ? 0 : mark / plate
  const rgb = ink.map((channel, index) => Math.round(channel * (1 - mix) + amber[index] * mix))
  return [rgb[0], rgb[1], rgb[2], Math.round(alpha * 255)]
}

const rgba = Buffer.alloc(size * size * 4)
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const [r, g, b, a] = sample(x, y)
    const offset = (y * size + x) * 4
    rgba[offset] = r
    rgba[offset + 1] = g
    rgba[offset + 2] = b
    rgba[offset + 3] = a
  }
}

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../build/icon.png")
mkdirSync(path.dirname(out), { recursive: true })
writeFileSync(out, png(size, size, rgba))
console.log(out)
