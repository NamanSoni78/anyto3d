// Produce the same six-camera car in two additional RGB formats. The
// measured archive uses only the packed reference occupancy. The relative
// archive deliberately starts from the v1 noisy per-view maps.
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PNG } from 'pngjs'
import { zipSync, unzipSync } from 'fflate'
import { views } from '../src/images.js'
import { encodeLayer } from '../src/layers.js'
const src = unzipSync(read('samples/Supercar.zip'))
const bits = gunzipSync(read('tests/fixtures/supercar.vox.gz'))
const dims = [690, 183, 308],
  strides = [1, 690, 690 * 183]
const layered = {},
  rgb = {},
  first = {}
function axis(t) {
  const a = Math.abs(t) - 1
  return { len: dims[a], start: t > 0 ? 0 : (dims[a] - 1) * strides[a], step: Math.sign(t) * strides[a] }
}
for (const [i, [name, u, v]] of views.entries()) {
  const original = src[name + '.png']
  layered[name + '.png'] = rgb[name + '.png'] = first[name + '.png'] = original
  const { width, height, data } = PNG.sync.read(Buffer.from(original))
  const relative = PNG.sync.read(Buffer.from(src[name + '.gradient.png'])).data
  const layers = new PNG({ width, height }),
    hints = new PNG({ width, height }),
    precise = new PNG({ width, height })
  const x = axis(u),
    y = axis(v),
    z = axis([-3, 3, 1, -1, -2, 2][i])
  const u0 = (width - x.len) >> 1,
    v0 = (height - y.len) >> 1
  for (let py = 0; py < y.len; py++)
    for (let px = 0; px < x.len; px++) {
      const j = 4 * ((py + v0) * width + px + u0)
      if (!data[j + 3]) continue
      const base = x.start + y.start + z.start + px * x.step + py * y.step
      const occupied = (t) => {
        const k = base + t * z.step
        return bits[k >> 3] & (128 >> (k & 7))
      }
      let t = 0
      while (t < z.len && !occupied(t)) t++
      if (t === z.len) throw Error('Reference volume mismatch')
      const hit = 1 - t / z.len
      while (t < z.len && occupied(t)) t++
      const exit = 1 - t / z.len
      while (t < z.len && !occupied(t)) t++
      const next = t === z.len ? null : 1 - t / z.len
      layers.data.set(encodeLayer(hit, exit, next), j)
      precise.data.set(encodeLayer(hit), j)
      // These classifications apply to the known palette of this fixture.
      // Red lacquer, glazing, machined alloy and rubber have distinct finishes.
      const [r, g, b] = data.subarray(j, j + 3)
      const finish = r > g * 1.65 ? 91 : b > r + 15 ? 50 : r > 100 ? 104 : 224
      hints.data.set([relative[j], 255, finish], j)
    }
  const png = (p) => {
    for (let j = 3; j < p.data.length; j += 4) p.data[j] = 255
    return PNG.sync.write(p, { colorType: 2 })
  }
  layered[name + '.layers.png'] = png(layers)
  first[name + '.layers.png'] = png(precise)
  rgb[name + '.g2.png'] = png(hints)
}
mkdirSync('test-output/g2', { recursive: true })
for (const [id, files] of Object.entries({
  SupercarG2: rgb,
  SupercarLayers: layered,
  SupercarPrecise: first,
}))
  write('test-output/g2/' + id + '.zip', zipSync(files, { level: 1 }))
