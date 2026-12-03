// Renders the browser-tab favicons from branding/logo/svg/glider-black.svg: the
// mark on a transparent background, as PNGs and a 16/32/48 px ICO. Run from the
// repo root with `node branding/tools/favicons.mjs` (sharp comes with Next.js).
//
// public/glider.svg is written by hand: the same mark, Ink in light mode and
// Mist in dark mode. The home-screen icons (apple-touch-icon.png,
// favicon-192.png, icon-512.png) stay on an opaque tile, because iOS and
// Android fill transparency with black or put the icon on any wallpaper.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const svg = fs.readFileSync(path.join(root, 'branding/logo/svg/glider-black.svg'))
const png = (size) => sharp(svg, { density: Math.max(72, (72 * size) / 32) * 4 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer()

await (async () => {
  const out = {
    'public/favicon-48.png': 48,
    'public/favicon-96.png': 96,
    'branding/favicon/favicon-16.png': 16,
    'branding/favicon/favicon-32.png': 32,
  }
  for (const [file, size] of Object.entries(out)) {
    fs.writeFileSync(path.join(root, file), await png(size))
    console.log('wrote', file)
  }
  // ICO with PNG-encoded 16, 32 and 48 px images.
  const sizes = [16, 32, 48]
  const images = await Promise.all(sizes.map(png))
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i
    header.writeUInt8(s, e); header.writeUInt8(s, e + 1); header.writeUInt8(0, e + 2); header.writeUInt8(0, e + 3)
    header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6)
    header.writeUInt32LE(images[i].length, e + 8); header.writeUInt32LE(offset, e + 12)
    offset += images[i].length
  })
  const ico = Buffer.concat([header, ...images])
  for (const file of ['public/favicon.ico', 'branding/favicon/favicon.ico']) {
    fs.writeFileSync(path.join(root, file), ico)
    console.log('wrote', file)
  }
})()
