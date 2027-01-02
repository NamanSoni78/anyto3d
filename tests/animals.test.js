import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { views, cutout } from '../src/images.js'
import { decodeMap } from '../src/map-codec.js'
import { reconstruct } from '../src/reconstruct.js'
for (const animal of ['Fox', 'Elephant'])
  test(animal + ' volume comparison', (t) => {
    const files = unzipSync(read('samples/' + animal + '.zip'))
    const ref = read('samples/' + animal + '.vox')
    const base = views.map(([name]) => {
      const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(files[name + '.png']))
      const p = { w, h, rgba }
      p.mask = cutout(p)
      return p
    })
    const paired = unzipSync(read('tests/fixtures/' + animal.toLowerCase() + '-paired.zip'))
    const scores = []
    const cases = ['auto', 'organic', 'gradient', 'depth', 'legacy', 'paired']
    for (const preset of cases) {
      const photos = base.map((p) => ({ ...p }))
      if (preset === 'paired')
        photos.forEach((p, i) => {
          const {
            width: w,
            height: h,
            data: rgba,
          } = PNG.sync.read(Buffer.from(paired[views[i][0] + '.g2.png']))
          Object.assign(p, decodeMap(p, { w, h, rgba }, 'g2'))
        })
      if (['depth', 'gradient', 'legacy'].includes(preset))
        photos.forEach((p, i) => {
          const rgba = PNG.sync.read(Buffer.from(files[views[i][0] + '.depth.png'])).data
          if (preset === 'depth') p.surface = p.mask.map((_, k) => rgba[4 * k])
          else
            p.gradient = p.mask.map((_, k) =>
              rgba[4 * k] ? Math.round(15 + 220 * (rgba[4 * k] / 255) ** 1.15) : 0
            )
        })
      reconstruct(photos, {
        resolution: 128,
        gradient: ['gradient', 'legacy', 'paired'].includes(preset),
        legacy: preset === 'legacy',
        shape: preset === 'organic' ? preset : 'auto',
        inspect(field, n, w, stride) {
          const [nx, ny, nz] = n
          assert.equal(Math.ceil((nx * ny * nz) / 8), ref.length, n.join('x'))
          let both = 0,
            either = 0,
            j = 0
          for (let z = 1; z <= nz; z++)
            for (let y = 1; y <= ny; y++)
              for (let x = 1; x <= nx; x++, j++) {
                const a = field[x + y * w + z * stride] > 0,
                  b = ref[j >> 3] & (128 >> (j % 8))
                if (a && b) both++
                if (a || b) either++
              }
          scores.push(both / either)
        },
      })
    }
    t.diagnostic('3D IoU · ' + scores.map((s, i) => cases[i] + ' ' + s.toFixed(5)).join(' / '))
    // Auto now rounds the fox. Check both against known reference
    // volumes so improving Auto does not count as an Organic regression.
    assert.ok(scores[0] >= (animal === 'Fox' ? 0.84 : 0.78))
    assert.ok(scores[1] >= (animal === 'Fox' ? 0.85 : 0.83))
    assert.ok(scores[1] > scores[0])
    assert.ok(scores[2] > scores[0] + 0.015)
    assert.ok(scores[2] > scores[4])
    assert.ok(scores[5] >= scores[0])
    assert.ok(scores[3] > 0.9 && scores[3] > scores[0])
  })
