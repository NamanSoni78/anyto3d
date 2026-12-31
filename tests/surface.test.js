import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { surfaceMaps, finishSettings, grade } from '../src/surface.js'
import { balanceViews } from '../src/color.js'
import { views, cutout } from '../src/images.js'
import { reconstruct } from '../src/reconstruct.js'
import { recoverRidges } from '../src/appendages.js'

test('color matching recovers an isolated cast and leaves unsupported views untouched', () => {
  const images = Array.from({ length: 6 }, (_, i) => ({
    data: Uint8Array.from(
      Array(4)
        .fill(i ? [140, 140, 140, 255] : [105, 112, 126, 255])
        .flat()
    ),
    w: 2,
    h: 2,
    x: 0,
    y: 0,
    dx: 1,
    dy: 1,
  }))
  const normals = new Float32Array(900),
    coords = new Float32Array(3600),
    weights = new Float32Array(1800).fill(0.33)
  for (let i = 0; i < 300; i++) normals.set([i % 2 ? -0.577 : 0.577, 0.577, 0.577], 3 * i)
  const gains = balanceViews(images, { coords, weights }, normals)
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(gains[0][c] * images[0].data[c] - 140) < 2)
  for (const g of gains.slice(1)) for (const k of g) assert.ok(Math.abs(k - 1) < 0.015)
  weights.fill(0)
  assert.ok(
    balanceViews(images, { coords, weights }, normals)
      .flat()
      .every((k) => k === 1)
  )
})
test('normal field stays flat for constant color and contact occlusion stays separate', () => {
  const pixels = new Uint8ClampedArray(4 * 81).fill(197)
  const shadow = new Uint8Array(81).fill(213)
  const { normal, orm } = surfaceMaps(pixels, shadow, 9, 9, 1)
  assert.deepEqual([...normal.slice(160, 164)], [128, 128, 255, 255])
  assert.deepEqual([...orm.slice(160, 164)], [213, 224, 255, 255])
  assert.equal(pixels[160], 197)
  pixels[156] = 65
  assert.ok(surfaceMaps(pixels, shadow, 9, 9, 1).normal[160] < 128)
})
test('color operations reset to the pristine image and project values are bounded', () => {
  const src = new Uint8ClampedArray([32, 64, 71, 255, 201, 91, 33, 255]),
    dst = src.slice()
  grade(src, dst, finishSettings({ warmth: 400, exposure: 15 }))
  assert.notDeepEqual(dst, src)
  grade(src, dst, finishSettings())
  assert.deepEqual(dst, src)
  assert.equal(finishSettings({ roughness: -3 }).roughness, 12)
  assert.equal(finishSettings({ saturation: NaN }).saturation, 100)
})
test('thin ridges need two cameras and continuous support', () => {
  const a = { sdf: new Float32Array(49).fill(-0.5) },
    b = { sdf: a.sdf.slice() }
  const pair = { data: a.sdf.slice(), w: 7, h: 7 }
  for (let i = 10; i < 42; i += 7) a.sdf[i] = -0.18
  recoverRidges(a, b, pair)
  assert.ok(pair.data[24] < 0)
  b.sdf.set(a.sdf)
  recoverRidges(a, b, pair)
  assert.ok(pair.data[24] > 0)
  assert.ok(pair.data[23] < 0)
})
test('round body with handle retains the outer silhouette', () => {
  const files = unzipSync(read('samples/Jug.zip'))
  const photos = views.map(([v]) => {
    const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(files[v + '.png']))
    const p = { w, h, rgba }
    p.mask = cutout(p)
    return p
  })
  const m = reconstruct(photos, { resolution: 128 })
  assert.ok(m.attached)
  assert.ok(Math.min(...m.scores) > 0.965)
  const hollow = reconstruct(photos, { resolution: 128, shape: 'vessel' })
  assert.ok(hollow.volume < m.volume * 0.65)
  assert.ok(hollow.scores[0] > 0.96 && hollow.scores[1] > 0.96)
  const [x, y, z] = hollow.n
  const k = Math.floor(x * 0.54) + x * Math.floor(z * 0.5)
  assert.ok(hollow.depth[2][0][k] > 0 && hollow.depth[2][0][k] < y * 0.22)
})

function reference(name) {
  const files = unzipSync(read('samples/' + name + '.zip'))
  return views.map(([v]) => {
    const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(files[v + '.png']))
    const p = { w, h, rgba }
    p.mask = cutout(p)
    return p
  })
}
test('Fine keeps a thin return handle across the full height of its bend', () => {
  const m = reconstruct(reference('Watering'), { resolution: 240 })
  const [, h, w] = m.n
  const side = m.depth[1][0]
  for (let x = Math.ceil(0.03 * w); x < 0.155 * w; x++) {
    let high = -1,
      low = h
    for (let y = 0; y < h; y++)
      if (side[x + y * w] >= 0) {
        high = Math.max(y, high)
        low = Math.min(y, low)
      }
    assert.ok(high - low > h * 0.25, 'Missing handle at ' + x)
  }
})
test('Fine keeps a round, tapering top free of sudden projecting shelves', () => {
  const m = reconstruct(reference('Cake'), { resolution: 240, shading: true })
  const [w, h, d] = m.n
  let prev = Infinity
  for (let y = Math.floor(h * 0.3); y < h; y++) {
    let cells = 0
    for (let z = 0; z < d; z++)
      for (let x = 0; x < w; x++)
        cells += Number(m.occupancy[x + 1 + (w + 2) * (y + 1 + (h + 2) * (z + 1))] > 0)
    assert.ok(cells <= prev + w * d * 0.02, 'Unexpected shelf at ' + y)
    prev = cells
  }
})
