import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { views, cutout } from '../src/images.js'
import { suggest } from '../src/match.js'
import { recommend } from '../src/recognize.js'
import { looksLikeSheet, splitSheet } from '../src/sheets.js'
import { reconstruct } from '../src/reconstruct.js'
import { refineMask } from '../src/isolate.js'
import { frameField } from '../src/frame.js'
function photo(raw) {
  const { width: w, height: h, data: rgba } = PNG.sync.read(Buffer.from(raw))
  const p = { w, h, rgba }
  p.mask = cutout(p)
  return p
}
function components(mesh) {
  const { index, position } = mesh
  const parent = new Int32Array(position.length / 3).map((_, i) => i)
  function root(k) {
    while (k !== parent[k]) {
      parent[k] = parent[parent[k]]
      k = parent[k]
    }
    return k
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i])
    parent[root(index[i + 1])] = a
    parent[root(index[i + 2])] = a
  }
  return new Set(parent.map((_, i) => root(i))).size
}
for (const id of ['Tiger', 'Grizzly', 'Horse', 'Wolf'])
  test(id + ' from six color views alone', () => {
    const files = unzipSync(read('samples/' + id + '.zip'))
    const photos = views.map(([key]) => photo(files[key + '.png']))
    assert.equal(recommend(photos), 'wildlife')
    const suggested = suggest([3, 1, 5, 2, 0, 4].map((i) => photos[i]))
    for (let i = 0; i < 6; i++) assert.equal(photos.indexOf(suggested[i]) >> 1, i >> 1)
    if (id !== 'Horse') assert.equal(photos.indexOf(suggested[3]), 3)
    const m = reconstruct(photos, { shape: 'wildlife', resolution: 160 })
    assert.equal(m.guide?.estimated, true)
    assert.equal(components(m), 1)
    assert.ok(m.position.every(Number.isFinite))
    assert.ok(m.scores.reduce((a, b) => a + b) / 6 > 0.85)
    if (id !== 'Horse') assert.ok(m.guide.eyes?.radius > 0)
    for (const { rows } of m.guide.sections)
      for (let k = 1; k < rows.length; k++)
        assert.ok(rows[k][0] > rows[k - 1][0] && rows[k][1] < rows[k][2] && rows[k][4] > 0)
  })
test('asymmetric panel boundaries on a single sheet', () => {
  const p = photo(read('samples/Wolf-sheet.png'))
  assert.equal(looksLikeSheet(p), true)
  const parts = splitSheet(p)
  assert.equal(recommend(parts), 'wildlife')
  assert.equal(parts.length, 6)
  assert.equal(looksLikeSheet(parts[0]), false)
})
test('an open vessel has a floor and thicker walls increase the volume', () => {
  const disk = new Uint8Array(96 * 96)
  const square = disk.map(() => 1)
  for (let i = 0; i < disk.length; i++)
    disk[i] = +(Math.hypot((i % 96) - 47.5, Math.floor(i / 96) - 47.5) < 48)
  const views = [square, square, square, square, disk, disk].map((mask) => ({
    mask,
    w: 96,
    h: 96,
    rgba: new Uint8Array(96 * 96 * 4),
  }))
  const vessel = (wall) => reconstruct(views, { shape: 'vessel', resolution: 88, wall })
  const thin = vessel(0.04),
    thick = vessel(0.12)
  const center = 44 + 44 * 88
  assert.ok(thin.depth[2][0][center] > 0 && thin.depth[2][0][center] < 7)
  assert.ok(thick.volume > thin.volume * 1.6)
  assert.equal(components(thin), 1)
})
test('crossed outlines leave empty space below a braced platform', () => {
  const vertical = {
    w: 80,
    h: 100,
    data: new Float32Array(8000).map((_, i) => {
      const x = i % 80,
        y = Math.floor(i / 80)
      return x < 8 || x > 71 || y >= 88 || (y >= 19 && y <= 21) ? 1 : -1
    }),
  }
  const plan = { w: 80, h: 80, data: new Float32Array(6400).fill(1) }
  const frame = frameField([vertical, vertical, plan], [80, 100, 80])
  assert.ok(frame(40, 20, 40) < 0 && frame(4, 20, 40) > 0 && frame(40, 92, 40) > 0)
})
test('cutout refinement respects alpha and rejects empty predictions', () => {
  const p = { w: 32, h: 32, rgba: new Uint8Array(32 * 32 * 4).fill(255) }
  const m = new Float32Array(320 * 320)
  p.rgba[(16 + 16 * 32) * 4 + 3] = 0
  assert.throws(() => refineMask(p, m), /separate/)
  const result = refineMask(
    p,
    m.map((_, j) => +(j % 320 >= 140))
  )
  assert.equal(result[16 + 16 * 32], 0)
  assert.equal(result[30 + 16 * 32], 1)
  assert.equal(result[3 + 16 * 32], 0)
})
import { skinViews } from '../src/skin.js'
import { unwrap } from '../src/texture.js'
import { bounds } from '../src/images.js'
function sampleSet(id) {
  const files = unzipSync(read('samples/' + id + '.zip'))
  return views.map(([name]) => photo(files[name + '.png']))
}
for (const [id, shape] of [
  ['Angel', 'winged'],
  ['Villa', 'building'],
  ['Arch', 'building'],
  ['Zebra', 'wildlife'],
]) {
  test(id + ' is connected across all resolutions and preserves defining features', () => {
    const p = sampleSet(id)
    assert.equal(recommend(p), shape)
    for (const resolution of [88, 160, 240]) {
      const mesh = reconstruct(p, { shape, resolution })
      const [a, b] = mesh.n
      const height = (x, y) => mesh.depth[0][0][Math.floor(x * a) + Math.floor(y * b) * a]
      assert.equal(components(mesh), 1)
      assert.ok(mesh.position.every(Number.isFinite))
      assert.ok(mesh.scores[0] > (id === 'Zebra' ? 0.86 : 0.93))
      if (id === 'Angel') {
        assert.ok(height(0.13, 0.85) > 0 && height(0.87, 0.85) > 0 && height(0.5, 0.86) > 0)
        assert.ok(Math.min(...mesh.scores) > 0.65)
      }
      if (id === 'Arch') {
        for (const x of [0.19, 0.5, 0.81]) assert.equal(height(x, 0.17), -1)
        for (const x of [0.06, 0.3, 0.69, 0.94]) assert.ok(height(x, 0.17) > 0)
      }
      if (id === 'Villa' && resolution >= 160) {
        assert.ok(height(0.5, 0.61) < height(0.36, 0.61))
        assert.ok(height(0.06, 0.75) > 0 && height(0.06, 0.35) < 0)
      }
      if (id === 'Zebra') assert.ok(mesh.guide?.estimated)
    }
  })
}
test('a speck outside a cutout cannot stretch the zebra underside', () => {
  const r = photo(read('samples/Zebra-sheet.png'))
  const f = splitSheet(r)[5]
  f.mask = cutout(f, 'edge', 24)
  assert.ok(bounds(f).w / bounds(f).h > 2.9)
})
test('classic, slim, mirrored legacy and HD skin layouts preserve square corners and colors', () => {
  const p = photo(read('samples/Ranger-skin.png'))
  for (const [legacy, slim] of [
    [false, false],
    [true, false],
    [false, true],
  ]) {
    const list = skinViews({ ...p, h: legacy ? 32 : 64 }, slim)
    assert.equal(recommend(list), 'blocks')
    const mesh = reconstruct(list, { resolution: 88, shape: 'blocks' })
    assert.deepEqual(mesh.n, [slim ? 14 : 16, 32, 8])
    assert.ok(mesh.scores.every((v) => v === 1))
    const g = unwrap(mesh)
    assert.ok(g.normal.every((x) => [0, 1, -1].includes(x)))
    assert.equal(g.index.length / 3, 44)
    assert.ok(g.uv.every((t) => t >= 0 && t <= 1))
    const f = list[0],
      b = bounds(f),
      idx = 4 * (b.x + (slim ? 3 : 4) * 8 + b.y * f.w)
    assert.deepEqual(
      [...f.rgba.slice(idx, idx + 4)],
      [...p.rgba.slice(4 * (8 * 64 + 8), 4 * (8 * 64 + 9))]
    )
  }
  const large = skinViews({ w: 128, h: 128, rgba: new Uint8Array(128 * 128 * 4).fill(255) })
  assert.equal(large.length, 6)
  assert.throws(() => skinViews({ ...p, w: 65 }), /PNG skin/)
})
test('building detection leaves a vehicle and a round object in Auto', () => {
  assert.equal(recommend(sampleSet('Expedition')), 'auto')
  const sphere = Array.from({ length: 6 }, () => ({
    w: 80,
    h: 80,
    mask: Uint8Array.from(
      { length: 6400 },
      (_, i) => +(Math.hypot((i % 80) - 39.5, Math.floor(i / 80) - 39.5) < 40)
    ),
  }))
  assert.equal(recommend(sphere), 'auto')
})
