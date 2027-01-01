import { reconstruct } from '../src/reconstruct.js'
import { PNG } from 'pngjs'
import { readFileSync as read } from 'node:fs'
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
console.log('Source | Strength | Volume IoU | Accepted gradients | Mean silhouette IoU')
for (const id of ['', 'Measured', 'Gradient', 'AI']) {
  const files = id === 'Gradient' ? source : { ...source, ...alternate }
  const photos = views.map(([name]) => {
    const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(files[name + '.png']))
    const p = { w, h, rgba }
    p.mask = cutout(p)
    if (id) {
      const d = PNG.sync.read(
        Buffer.from(files[name + (id === 'Measured' ? '.depth.png' : '.gradient.png')])
      ).data
      p[id === 'Measured' ? 'surface' : 'gradient'] = p.mask.map((_, k) => d[4 * k])
    }
    return p
  })
  const gradient = !!photos[0].gradient
  for (const strength of gradient ? [0.5, 1, 1.5, 2] : [1]) {
    let score
    const m = reconstruct(photos, {
      resolution: +process.argv[2] || 240,
      gradient,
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
      (m.scores.reduce((a, b) => a + b, 0) / 6).toFixed(5)
    )
  }
}
