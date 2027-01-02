// Build a standard 12-PNG input ZIP on a computer with Node and the
// bundled depth estimator. The optional finish preset is for Sprint's
// known red, smoked glass, silver and black rubber palette.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { PNG } from 'pngjs'
import { zipSync } from 'fflate'
import { views, cutout } from '../src/images.js'
import { unpack } from '../src/archive.js'
import { pairedViews } from '../src/estimate.js'
import { decodeMap, mapPixels } from '../src/map-codec.js'
const [input, output, finish] = process.argv.slice(2)
if (!input || !output) throw Error('Run node scripts/gradient-pack.mjs input.zip output.zip [--red-car]')
if (finish && finish !== '--red-car')
  throw Error('Unknown option. Use --red-car for the Sprint palette.')
const files = await unpack(new Blob([read(input)]))
const originals = {},
  photos = []
for (const [name] of views) {
  const f = files.find((f) => f.name.toLowerCase() === name.toLowerCase() + '.png')
  if (!f) throw Error('Use six named PNG views. Missing ' + name + '.png')
  if (f.mapKind && f.mapKind !== 'g2') throw Error('Use six color PNGs or an existing Gradient 2 pack.')
  const bytes = Buffer.from(await f.arrayBuffer())
  const size = PNG.sync.read(bytes)
  const { width: w, height: h, data: rgba } = size
  if (Math.max(w, h) > 1600) throw Error('Use PNGs up to 1600 pixels per side.')
  const p = { w, h, rgba }
  p.mask = cutout(p)
  photos.push(p)
  originals[name + '.png'] = bytes
  if (f.mapKind === 'g2') {
    const img = PNG.sync.read(Buffer.from(await f.gradientFile.arrayBuffer()))
    Object.assign(p, decodeMap(p, { w: img.width, h: img.height, rgba: img.data }, 'g2'))
  }
}
const maps = photos.every((p) => p.certainty)
  ? photos
  : await pairedViews(
      photos,
      read('models/depth-small.onnx'),
      null,
      (i) => console.log('Estimating', views[i >> 1][0], i % 2 ? 'mirrored' : 'original'),
      518
    )
for (const [i, p] of photos.entries()) {
  Object.assign(p, maps[i])
  if (finish === '--red-car') {
    p.roughness = p.mask.map((bit, k) => {
      if (!bit) return 0
      const r = p.rgba[k * 4],
        g = p.rgba[k * 4 + 1],
        b = p.rgba[k * 4 + 2]
      if (r > 1.6 * g && r > 1.5 * b) return 94
      if (i === 5) return 206
      if (Math.max(r, g, b) > 105) return 113
      // Glass across the upper cabin, darker tires and underbody below.
      if (i === 4 || Math.floor(k / p.w) < (i < 2 ? p.h * 0.5 : p.h * 0.45)) return 66
      return 214
    })
  }
  originals[views[i][0] + '.g2.png'] = PNG.sync.write(
    { width: p.w, height: p.h, data: Buffer.from(mapPixels(p)) },
    { colorType: 2 }
  )
}
write(output, zipSync(originals, { level: 2 }), { flag: 'wx' })
