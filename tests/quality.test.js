import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audit, orient, coverage } from '../src/quality.js'
import { reconstruct } from '../src/reconstruct.js'
import { views, cutout } from '../src/images.js'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { photoPixels, detailSampler } from '../src/sampling.js'
import { planarNormals } from '../src/charts.js'
function load(name) {
  const files = unzipSync(readFileSync('samples/' + name + '.zip'))
  return views.map(([v]) => {
    const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(files[v + '.png']))
    const p = { w, h, rgba }
    p.mask = cutout(p)
    return p
  })
}
test('a rotated rat profile can be restored without changing the anchor', () => {
  const photos = load('Rat')
  const original = photos[3]
  photos[3] = orient(original, 1)
  const pair = audit(photos).pairs[1]
  assert.equal(pair.change, 3)
  assert.deepEqual(orient(photos[3], pair.change).mask, original.mask)
})
test('independent barrels and shafts survive reconstruction', () => {
  for (const id of ['FieldGlass', 'Boots']) {
    const mesh = reconstruct(load(id), { resolution: 128 })
    assert.ok(mesh.repeated)
    assert.ok(Math.min(...mesh.scores) > 0.91)
  }
})
for (const [type, bg] of [
  ['white', [255, 255, 255]],
  ['green', [0, 240, 30]],
  ['dark', [0, 0, 0]],
])
  test('reject ' + type + ' backdrop halos without erasing red trim or thin strokes', () => {
    const w = 32,
      h = 32,
      rgba = new Uint8ClampedArray(4 * w * h),
      mask = new Uint8Array(w * h)
    const fg = [39, 60, 122],
      red = [235, 20, 10]
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const j = x + w * y
        const k = x === 5 || (x >= 10 && x < 26 && y >= 2 && y < 30)
        mask[j] = +k
        const blend = x === 10 ? 0.5 : x === 11 ? 0.13 : 0
        const rgb = !k ? bg : x === 5 || x === 25 ? red : fg.map((a, i) => a + (bg[i] - a) * blend)
        rgba.set([...rgb, 255], j * 4)
      }
    const old = rgba.slice()
    const p = photoPixels({ w, h, rgba, mask }, { x: 5, y: 2, w: 21, h: 28 }).data
    assert.deepEqual(rgba, old)
    for (let i = 0; i < 3; i++) {
      for (let x of [10, 11]) assert.ok(Math.abs(p[4 * (w * 16 + x) + i] - fg[i]) < 13)
      for (let x of [5, 25]) assert.equal(p[4 * (w * 16 + x) + i], red[i])
    }
  })
test('hard surface charts retain perpendicular face normals with identical vertex positions', () => {
  const geometry = {
    position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1]),
    index: new Uint32Array([0, 1, 2, 3, 4, 5]),
    normal: new Float32Array(18),
  }
  for (let i = 0; i < 18; i += 3) geometry.normal.set([Math.SQRT1_2, 0, Math.SQRT1_2], i)
  const old = geometry.position.slice()
  planarNormals(geometry)
  assert.deepEqual(geometry.position, old)
  assert.deepEqual([...geometry.normal.slice(0, 3)], [0, 0, 1])
  assert.deepEqual([...geometry.normal.slice(9, 12)], [1, 0, 0])
})
test('texture dilation does not turn transparent pixels into an opaque matte on one side', () => {
  const w = 24,
    h = 24,
    mask = new Uint8Array(w * h),
    rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 4; y < 20; y++)
    for (let x = 4; x < 20; x++) {
      const k = x + y * w
      mask[k] = 1
      rgba.set([x === 4 || x === 19 ? 190 : 40, 28, 30, 255], 4 * k)
    }
  const { data } = photoPixels({ w, h, mask, rgba }, { x: 4, y: 4, w: 16, h: 16 }, false)
  for (let y = 7; y < 17; y++) assert.equal(data[4 * (w * y + 4)], data[4 * (w * y + 19)])
})
test('orientation audit handles all eight axis transforms on front, side and plan pairs', () => {
  const w = 164,
    h = 92,
    mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      mask[x + w * y] = +(
        x < 32 ||
        (y > 68 && x < 123) ||
        (y > 19 && y < 45 && x > 79) ||
        (x < 100 && y < 30)
      )
    }
  const p = { w, h, mask, rgba: new Uint8ClampedArray(w * h * 4) }
  const opposite = orient(p, 4),
    underside = orient(p, 6)
  for (let code = 0; code < 8; code++) {
    const input = [p, orient(opposite, code), p, orient(opposite, code), p, orient(underside, code)]
    const { pairs } = audit(input)
    for (let { i, change } of pairs) {
      assert.deepEqual(
        orient(input[i + 1], change).mask,
        i === 4 ? underside.mask : opposite.mask,
        'pair ' + i + ' orientation ' + code
      )
    }
  }
})
test('symmetry, clipped masks and tiny captures prompt review without a false correction', () => {
  const p = { w: 60, h: 60, mask: new Uint8Array(60 * 60).fill(1) }
  const { pairs, notes } = audit(Array(6).fill(p))
  assert.ok(pairs.every((p) => p.change === 0))
  assert.ok(notes.some((s) => s.includes('touches the edge')))
  assert.ok(notes.some((s) => s.includes('Small subject')))
})
test('texture visibility uses surface area even if UV charts duplicate a vertex', () => {
  const mesh = {
    position: [0, 0, 0, 2, 0, 0, 0, 2, 0, 3, 0, 0, 4, 0, 0, 3, 1, 0],
    index: [0, 1, 2, 3, 4, 5],
  }
  const data = coverage(mesh, [1, 1, 1, 0, 0, 0], [0, 1, 2, 3, 4, 5, 0])
  assert.equal(data.good, 0.8)
  assert.equal(data.poor, 0.2)
  assert.deepEqual(data.colors.slice(0, 3), data.colors.slice(-3))
  assert.notDeepEqual(data.colors.slice(0, 3), data.colors.slice(9, 12))
})

test('4K texture filter preserves flat edges and avoids ringing', () => {
  const sample = detailSampler()
  const data = new Uint8Array(8 * 8 * 4)
  for (let i = 0; i < 64; i++) data.set([i % 8 < 4 ? 25 : 215, 90, 130, 255], 4 * i)
  const photo = { w: 8, h: 8, data, x: 0, y: 0, dx: 1, dy: 1 }
  const rgb = [0, 0, 0]
  for (let i = 0; i <= 70; i++) {
    const x = i / 10
    sample(photo, x, 3.7, rgb)
    assert.ok(rgb[0] >= 25 - 1e-10 && rgb[0] <= 215 + 1e-10)
    assert.ok(Math.abs(rgb[1] - 90) < 1e-8)
    if (x <= 3 || x >= 4) assert.equal(Math.round(rgb[0]), x <= 3 ? 25 : 215)
  }
})
test('Ultra preserves the requested grid length beyond the old cap', () => {
  const mesh = reconstruct(load('Rat'), { resolution: 320 })
  assert.equal(Math.max(...mesh.n), 320)
  assert.ok(mesh.index.length > 0)
})
