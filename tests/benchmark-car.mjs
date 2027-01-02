import { decodeMap } from '../src/map-codec.js'
import { reconstruct } from '../src/reconstruct.js'
import { PNG } from 'pngjs'
import { readFileSync as read, existsSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { views, cutout } from '../src/images.js'
import { gunzipSync } from 'node:zlib'
// Reference is a bit per occupied voxel, X fastest, Y up, Z toward Front.
// Colors and distorted relative maps are the exact bundled example.
// Alternate maps are calibrated first hits and independent Depth Anything V2 estimates.
const [X, Y, Z] = [690, 183, 308],
  ref = gunzipSync(read('tests/fixtures/supercar.vox.gz'))
const source = unzipSync(read('samples/Supercar.zip')),
  alternate = unzipSync(read('tests/fixtures/supercar-maps.zip'))
const cases = [
  ['Colors', source],
  ['V1', source, 'gradient', true],
  ['V2', source, 'gradient'],
  ['AI-v1', alternate, 'gradient', true],
  ['AI-v2', alternate, 'gradient'],
  ['Paired AI', 'tests/fixtures/supercar-paired.zip', 'g2'],
  ['G2', 'samples/SupercarG2.zip', 'g2'],
  ['Corrupted', 'samples/SupercarG2.zip', 'g2'],
  ['Masked', 'samples/SupercarG2.zip', 'g2'],
  ['Measured', alternate, 'depth'],
  ['Layers', 'samples/SupercarLayers.zip', 'layers'],
]
if (existsSync('test-output/g2/SupercarPrecise.zip'))
  cases.push(['Precise', 'test-output/g2/SupercarPrecise.zip', 'layers'])
console.log('Source | Strength | Volume IoU | Accepted gradients | Mean silhouette IoU | Gap cuts')
for (const [id, src, kind, legacy] of cases) {
  const files = typeof src === 'string' ? unzipSync(read(src)) : src
  const photos = views.map(([name]) => {
    const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(source[name + '.png']))
    const p = { w, h, rgba }
    p.mask = cutout(p)
    if (kind) {
      const image = PNG.sync.read(Buffer.from(files[name + '.' + kind + '.png']))
      Object.assign(p, decodeMap(p, { w: image.width, h: image.height, rgba: image.data }, kind))
    }
    // Identical local corruption on the center strip. Only G changes.
    if (id === 'Corrupted' || id === 'Masked') {
      for (let k = 0; k < p.mask.length; k++)
        if (p.mask[k] && Math.abs((k % w) - w * 0.5) < w * 0.075) {
          p.gradient[k] = Math.max(1, p.gradient[k] - 60)
          if (id === 'Masked') p.certainty[k] = 0
        }
    }
    return p
  })
  const gradient = !!photos[0].gradient
  for (const strength of id === 'V2' ? [0.5, 1, 1.5, 2] : [1]) {
    let score
    const m = reconstruct(photos, {
      resolution: +process.argv[2] || 240,
      gradient,
      legacy,
      strength,
      inspect(field, [nx, ny, nz], w, stride) {
        let both = 0,
          either = 0
        for (let z = 0; z < nz; z++)
          for (let y = 0; y < ny; y++)
            for (let x = 0; x < nx; x++) {
              const k =
                Math.floor(((x + 0.5) * X) / nx) +
                X * (Math.floor(((y + 0.5) * Y) / ny) + Y * Math.floor(((z + 0.5) * Z) / nz))
              const a = field[x + 1 + (y + 1) * w + (z + 1) * stride] > 0,
                b = ref[k >> 3] & (128 >> (k % 8))
              if (a && b) both++
              if (a || b) either++
            }
        score = both / either
      },
    })
    console.log(
      id || 'six',
      strength,
      score.toFixed(5),
      m.gradientViews,
      (m.scores.reduce((a, b) => a + b, 0) / 6).toFixed(5),
      m.gapCount
    )
  }
}
