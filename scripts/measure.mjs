// Compare the exported base color, before lighting, on held-out cameras.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'
import { sampleRGB } from '../src/sampling.js'
import { views, cutout } from '../src/images.js'
const source = process.env.SOURCE || '../src'
const { reconstruct } = await import(source + '/reconstruct.js')
const { recommend } = await import(source + '/recognize.js')
const { bakeSurface } = await import(source + '/bake.js')
const W = 256,
  S = W / 1.74
function render({ geometry: { position: p, index, uv }, width, height, pixels }, angle, pitch) {
  const a = (angle * Math.PI) / 180,
    t = (pitch * Math.PI) / 180
  const x = Math.sin(a),
    z = Math.cos(a),
    c = Math.cos(t),
    s = Math.sin(t)
  const q = new Float32Array(p.length)
  const tex = { w: width, h: height, data: pixels, x: -0.5, y: -0.5, dx: width, dy: height }
  for (let k = 0; k < p.length; k += 3) {
    const r = x * p[k] + z * p[k + 2]
    q[k] = S * (z * p[k] - x * p[k + 2]) + W / 2 - 0.5
    q[k + 1] = W / 2 - 0.5 - S * (c * p[k + 1] - s * r)
    q[k + 2] = s * p[k + 1] + c * r
  }
  const rgb = [0, 0, 0],
    out = new PNG({ width: W, height: W }),
    buf = new Float32Array(W * W).fill(-2)
  for (let k = 0; k < index.length; k += 3) {
    const i = index[k],
      j = index[k + 1],
      l = index[k + 2]
    const ax = q[3 * i],
      ay = q[3 * i + 1],
      bx = q[3 * j],
      by = q[3 * j + 1],
      cx = q[3 * l],
      cy = q[3 * l + 1]
    const u = bx - ax,
      v = by - ay,
      m = cx - ax,
      n = cy - ay,
      D = u * n - v * m
    if (D >= 0) continue
    const x0 = Math.ceil(Math.min(ax, bx, cx)),
      x1 = Math.floor(Math.max(ax, bx, cx))
    const y0 = Math.ceil(Math.min(ay, by, cy)),
      y1 = Math.floor(Math.max(ay, by, cy))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const b = (n * (x - ax) - m * (y - ay)) / D,
          d = (u * (y - ay) - v * (x - ax)) / D,
          a = 1 - b - d
        if (a < 0 || b < 0 || d < 0) continue
        const depth = a * q[3 * i + 2] + b * q[3 * j + 2] + d * q[3 * l + 2],
          o = x + W * y
        if (buf[o] >= depth) continue
        buf[o] = depth
        sampleRGB(
          tex,
          a * uv[2 * i] + b * uv[2 * j] + d * uv[2 * l],
          1 - a * uv[i * 2 + 1] - b * uv[j * 2 + 1] - d * uv[l * 2 + 1],
          rgb
        )
        for (let ch = 0; ch < 3; ch++) out.data[4 * o + ch] = Math.round(rgb[ch])
        out.data[4 * o + 3] = 255
      }
  }
  return out
}
const names = read(
  process.env.SUITE === 'extended' ? 'validation/extended.txt' : 'validation/assets.txt',
  'utf8'
)
  .trim()
  .split(/\s+/)
  .map((x) => x.split(':')[1])
const args = process.argv.slice(2)
console.log('subject,mode,silhouette_iou,color_mae,pixels')
for (const key of args.length ? args : names) {
  const [name, mode] = key.split(':')
  const files = unzipSync(read('test-output/' + name + '.zip'))
  const checks = unzipSync(read('test-output/' + name + '-checks.zip'))
  const photos = views.map(([v], i) => {
    const { width: w, height: h, data } = PNG.sync.read(Buffer.from(files[v + '.png']))
    const p = { w, h, rgba: new Uint8ClampedArray(data) }
    p.mask = cutout(p)
    if (process.env.CAST && [0, 3].includes(i))
      for (let k = 0; k < p.mask.length; k++) {
        for (let ch = 0; ch < 3; ch++)
          p.rgba[4 * k + ch] *= (i ? [1.1, 0.9, 0.74] : [0.63, 0.79, 0.9])[ch]
      }
    return p
  })
  const opts = { resolution: +process.env.RES || 128, shape: mode || recommend(photos), shading: true }
  const mesh = reconstruct(photos, opts)
  const mapped = bakeSurface(mesh, photos, opts)
  let j = 0,
    error = 0,
    count = 0,
    both = 0,
    either = 0
  for (const pitch of [-23, 31])
    for (const angle of [33, 119, 212, 313]) {
      const ref = PNG.sync.read(Buffer.from(checks['check' + j + '.png'])),
        out = render(mapped, angle, pitch)
      if (j === 7)
        write('test-output/' + name + '-' + (process.env.TAG || 'new') + '.png', PNG.sync.write(out))
      j++
      for (let k = 0; k < out.data.length; k += 4) {
        const a = out.data[k + 3] >= 128,
          b = ref.data[k + 3] >= 128
        if (a || b) either++
        if (!(a && b)) continue
        both++
        if (ref.data[k + 3] < 250) continue
        count++
        for (let ch = 0; ch < 3; ch++) error += Math.abs(ref.data[k + ch] - out.data[k + ch])
      }
    }
  console.log(
    [name, opts.shape, ((100 * both) / either).toFixed(2), (error / (count * 3)).toFixed(2), count].join(
      ','
    )
  )
}
