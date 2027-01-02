// Rebuild the actual upload archives from generated reference art.
import { readFileSync as read, writeFileSync as write, existsSync } from 'node:fs'
import { PNG } from 'pngjs'
import { zipSync } from 'fflate'
import { views, bounds, cutout } from '../src/images.js'
import { splitSheet } from '../src/sheets.js'
const names = process.argv.slice(2)
for (const name of names.length ? names : ['Tiger', 'Expedition', 'Cottage']) {
  const base = 'samples/' + name
  const p = PNG.sync.read(read(base + '-sheet.png'))
  const parts = splitSheet({ w: p.width, h: p.height, rgba: p.data })
  // The generated angel sheet puts the left camera first.
  if (name === 'Angel') {
    ;[parts[2], parts[3]] = [parts[3], parts[2]]
    // The base is visible from underneath, but the wings point to the top.
    // Correct the vertical camera orientation of this reference.
    const { rgba, w, h } = parts[5],
      src = rgba.slice()
    for (let y = 0; y < h; y++) rgba.set(src.subarray((h - y - 1) * w * 4, (h - y) * w * 4), y * w * 4)
  }
  const files = {}
  if (existsSync(base + '.json')) files['anatomy.json'] = read(base + '.json')
  for (const [i, [view]] of views.entries()) {
    const override = base + '-' + view + '.png'
    let part = parts[i]
    if (existsSync(override)) {
      const decoded = PNG.sync.read(read(override))
      part = { w: decoded.width, h: decoded.height, rgba: decoded.data }
    }
    // Clean a continuous white studio backdrop. Retain light fur and glints.
    const mode = ['Cottage', 'Tiger', 'Expedition', 'Villa', 'Zebra', 'Sprint'].includes(name)
      ? 'edge'
      : 'auto'
    const mask = cutout(part, mode, 24)
    const { w: width, h: height, rgba: data } = part
    console.log(name, view, width, height, bounds({ ...part, mask }))
    for (let k = 0; k < mask.length; k++) if (!mask[k]) data.fill(0, k * 4, k * 4 + 4)
    files[view + '.png'] = PNG.sync.write({ width, height, data: Buffer.from(data) })
  }
  write(base + '.zip', zipSync(files, { level: 0 }))
}
