import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { views, cutout, transform } from '../src/images.js'
import { reconstruct } from '../src/reconstruct.js'

test('relative depth needs four confident views, supports dark-near and survives rotation', () => {
  const files = unzipSync(readFileSync('samples/Supercar.zip'))
  const photos = views.map(([name]) => {
    const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(files[name + '.png']))
    const p = { w, h, rgba }
    p.mask = cutout(p)
    const d = PNG.sync.read(Buffer.from(files[name + '.gradient.png'])).data
    p.gradient = p.mask.map((_, k) => d[4 * k])
    return p
  })
  const run = (gradient, reverse = false) => reconstruct(photos, { resolution: 128, gradient, reverse })
  const first = run(false),
    fused = run(true)
  assert.ok(fused.gradientViews >= 4)
  assert.ok(fused.volume < first.volume)
  assert.ok(Math.min(...fused.scores) > 0.93)
  assert.deepEqual(transform(transform(photos[0], true), true).gradient, photos[0].gradient)
  for (const p of photos) p.gradient = p.gradient.map((v) => (v ? 256 - v : 0))
  assert.equal(run(true, true).volume, fused.volume)
  assert.equal(run(true).volume, first.volume)
  for (const p of photos.slice(3)) p.gradient.fill(120)
  assert.equal(run(true, true).gradientViews, 0)
})
