import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconstruct, dimensions } from '../src/reconstruct.js'
import { unwrap } from '../src/texture.js'
import { cutout, bounds, transform } from '../src/images.js'

function image(w, h, contains, bg = 255, fg = 40) {
  const fn = contains
  contains = (x, y) =>
    x * w > 4 &&
    y * h > 4 &&
    x * w < w - 4 &&
    y * h < h - 4 &&
    fn((x * w - 4) / (w - 8), (y * h - 4) / (h - 8))
  w += 8
  h += 8
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4
      rgba.fill(contains((i + 0.5) / w, (j + 0.5) / h) ? fg : bg, k, k + 3)
      rgba[k + 3] = 255
    }
  const p = { w, h, rgba }
  return { ...p, mask: cutout(p) }
}
const full = (w, h) => image(w, h, () => true)
const disk = image(140, 140, (x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.45)
const six = (a, b, c) => [
  a,
  transform(a, true),
  b,
  transform(b, true),
  c,
  transform(transform(transform(c), true)),
]
function checkMesh({ position: p, index }) {
  const edges = new Map()
  let volume = 0
  for (let j = 0; j < index.length; j += 3) {
    const [a, b, c] = index.slice(j, j + 3)
    for (const [i, k] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = Math.min(i, k) * p.length + Math.max(i, k)
      const e = edges.get(key) || [0, 0]
      e[0]++
      e[1] += i < k ? 1 : -1
      edges.set(key, e)
    }
    for (let t = 0; t < 3; t++) {
      const u = (t + 1) % 3,
        v = (t + 2) % 3
      volume += (p[a * 3 + t] * (p[b * 3 + u] * p[c * 3 + v] - p[b * 3 + v] * p[c * 3 + u])) / 6
    }
  }
  assert.ok(volume > 0)
  for (const [count, direction] of edges.values()) {
    assert.equal(count, 2, 'every edge shared')
    assert.equal(direction, 0, 'consistent winding')
  }
  return volume
}
test('alpha, global background, connected background and transforms', () => {
  const p = image(48, 48, (x, y) => {
    let d = Math.hypot(x - 0.5, y - 0.5)
    return d > 0.1 && d < 0.35
  })
  assert.equal(p.mask[28 * 56 + 28], 0)
  assert.equal(cutout(p, 'edge')[28 * 56 + 28], 1)
  for (let i = 0; i < 56 * 56; i++) p.rgba[4 * i + 3] = p.mask[i] * 255
  assert.deepEqual(cutout(p), p.mask)
  assert.deepEqual(transform(transform(transform(transform(p)))).rgba, p.rgba)
  assert.deepEqual(transform(transform(p, true), true).mask, p.mask)
})
test('independent photo scale preserves box dimensions and all six UV tiles', () => {
  const p = six(full(120, 60), full(40, 80), full(200, 50))
  assert.deepEqual(dimensions(p.map(bounds)), [1, 0.5, 0.25])
  const mesh = reconstruct(p, { resolution: 64 })
  assert.ok(Math.abs(checkMesh(mesh) - 0.125) < 0.002)
  assert.deepEqual(mesh.scores, Array(6).fill(1))
  const { uv, normal } = unwrap(mesh)
  const hits = new Set()
  for (let i = 0; i < uv.length / 2; i++) {
    const u = uv[2 * i],
      v = 1 - uv[2 * i + 1]
    assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1)
    const tile = Math.floor(3 * u) + 3 * Math.floor(v * 2)
    for (let a = 0; a < 3; a++) {
      const n = normal[i * 3 + a]
      if (Math.abs(n) > 0.99) {
        assert.equal(
          tile,
          [
            [3, 2],
            [4, 5],
            [0, 1],
          ][a][+(n < 0)]
        )
        hits.add(tile)
      }
    }
  }
  assert.equal(hits.size, 6)
})
test('ball uses elliptical sections, improves on intersecting three cylinders', () => {
  const p = six(disk, disk, disk)
  const mesh = reconstruct(p, { resolution: 80 })
  const hard = reconstruct(p, { resolution: 80, shape: 'hard' })
  const volume = checkMesh(mesh)
  assert.ok(Math.abs(volume - Math.PI / 6) < 0.015, 'sphere volume ' + volume)
  assert.ok(hard.volume > volume + 0.03)
  assert.ok(Math.min(...mesh.scores) > 0.975)
})
test('two through arches remain open in a bridge', () => {
  const front = image(
    180,
    90,
    (x, y) => y < 0.35 || Math.min(Math.abs(x - 0.26), Math.abs(x - 0.74)) > 0.17
  )
  const p = six(front, full(54, 90), full(180, 54))
  const mesh = reconstruct(p, { resolution: 100 })
  const center = 26 + 15 * 100
  assert.equal(mesh.depth[0][0][center], -1)
  assert.ok(mesh.depth[0][0][50 + 15 * 100] > 0)
  assert.ok(Math.abs(checkMesh(mesh) - 0.15 * (1 - 0.68 * 0.65)) < 0.004)
})
test('house with gabled roof', () => {
  const front = image(140, 100, (x, y) => y >= Math.abs(x - 0.5) * 0.72)
  const mesh = reconstruct(six(front, full(70, 100), full(140, 70)), { resolution: 84 })
  assert.ok(Math.abs(checkMesh(mesh) - ((0.5 * 100) / 140) * 0.82) < 0.009)
  assert.ok(Math.min(...mesh.scores) > 0.96)
})
test('asymmetric silhouettes use consistent side and plan orientations', () => {
  const left = image(100, 100, (x, y) => y > 0.5 || x > 0.5)
  const p = six(full(100, 100), left, full(100, 100))
  const m = reconstruct(p, { resolution: 50 })
  assert.equal(m.depth[1][0][4 + 40 * 50], -1)
  assert.ok(m.depth[1][0][45 + 40 * 50] > 0)
  assert.ok(Math.abs(checkMesh(m) - 0.75) < 0.005)
  const bad = reconstruct([...p.slice(0, 3), left, ...p.slice(4)], { resolution: 50 })
  assert.ok(bad.volume < m.volume - 0.2)
})
test('bad input fails with actionable errors', () => {
  assert.throws(() => reconstruct([disk]), /six views/)
  assert.throws(() => reconstruct([...Array(5).fill(disk), image(12, 12, () => false)]), /Bottom/)
})
import { guidedMask } from '../src/guided.js'
test('guided strokes distinguish the subject from a similar background object', () => {
  const p = image(
    140,
    100,
    (x, y) => y > 0.2 && y < 0.8 && ((x > 0.1 && x < 0.4) || (x > 0.58 && x < 0.9))
  )
  const seeds = new Uint8Array(p.w * p.h)
  seeds[50 * p.w + 30] = 1
  seeds[50 * p.w + 110] = 2
  const mask = guidedMask(p, seeds)
  assert.equal(mask[43 * p.w + 40], 1)
  assert.equal(mask[43 * p.w + 100], 0)
  assert.equal(mask[43 * p.w + 80], 0)
  assert.equal(mask[0], 0)
})

// Render orthographic masks of a synthetic quadruped. Ground truth lets us
// measure the extra material invisible to a silhouette-only comparison.
function projectedObject(sizes, contains) {
  const [width, height, depth] = sizes
  const xy = new Uint8Array(width * height),
    zy = new Uint8Array(depth * height),
    xz = new Uint8Array(width * depth)
  let voxels = 0
  for (let x = 0; x < width; x++)
    for (let y = 0; y < height; y++)
      for (let z = 0; z < depth; z++) {
        if (!contains(x, y, z)) continue
        xy[y * width + x] = zy[y * depth + z] = xz[z * width + x] = 1
        voxels++
      }
  const view = (w, h, arr) => image(w, h, (u, v) => arr[Math.floor(u * w) + Math.floor(v * h) * w])
  return {
    photos: six(view(width, height, xy), view(depth, height, zy), view(width, depth, xz)),
    voxels,
  }
}
test('static quadruped silhouettes, four feet and known volume', (t) => {
  const { photos, voxels } = projectedObject([100, 80, 40], (x, y, z) => {
    const oval = (u, v, w, a, b, c) => ((x - u) / a) ** 2 + ((y - v) / b) ** 2 + ((z - w) / c) ** 2 <= 1
    const leg =
      (Math.abs(x - 18) < 6 || Math.abs(x - 71) < 6) &&
      (Math.abs(z - 9) < 5 || Math.abs(z - 31) < 5) &&
      y >= 40
    const body = oval(43, 39, 20, 43, 19, 20)
    const head = oval(81, 19, 20, 18, 17, 15)
    return body || head || leg
  })
  const m = reconstruct(photos, { resolution: 100 })
  const at = (x, z) => m.depth[2][1][x + z * m.n[0]]
  for (const x of [18, 71]) for (const z of [9, 31]) assert.ok(at(x, z) < 2)
  assert.ok(at(46, 20) > 15)
  const volume = checkMesh(m)
  const ratio = volume / (voxels / 100 ** 3)
  t.diagnostic('Reconstructed / true volume = ' + ratio.toFixed(3))
  assert.ok(ratio > 0.95 && ratio < 1.5)
  assert.ok(Math.min(...m.scores) > 0.94)
})
test('stepped monument keeps each terrace', () => {
  const { photos } = projectedObject([80, 100, 80], (x, y, z) => {
    const r = y < 55 ? 10 : y < 74 ? 22 : y < 88 ? 32 : 40
    return Math.max(Math.abs(x - 39.5), Math.abs(z - 39.5)) < r
  })
  const mesh = reconstruct(photos, { resolution: 100 })
  for (const [x, height] of [
    [40, 99],
    [55, 44],
    [69, 25],
    [78, 11],
  ])
    assert.equal(mesh.depth[2][0][x + 40 * 80], height)
  checkMesh(mesh)
})

test('a painted recess removes local thickness without piercing the back', () => {
  const p = six(full(64, 64), full(64, 64), full(64, 64))
  const origin = reconstruct(p, { resolution: 64 })
  p[0] = {
    ...p[0],
    depth: p[0].mask.map((_, j) => (Math.hypot((j % 72) - 36, Math.floor(j / 72) - 36) < 11 ? 128 : 0)),
  }
  const m = reconstruct(p, { resolution: 64 })
  assert.equal(m.depth[0][0][32 * 64 + 32], 31)
  assert.equal(m.depth[0][1][32 * 64 + 32], 0)
  assert.equal(m.depth[0][0][10 * 64 + 10], 63)
  assert.ok(checkMesh(m) < origin.volume - 0.02)
  assert.deepEqual(m.scores, origin.scores)
})

for (const [name, contains, thickness] of [
  [
    'perforated mounting plate',
    (x, y) => ![0.2, 0.5, 0.8].some((u) => [0.25, 0.75].some((v) => Math.hypot(x - u, y - v) < 0.095)),
    10,
  ],
  ['comb with thin teeth', (x, y) => y > 0.78 || (x * 12) % 1 < 0.39, 18],
  ['diagonal brace', (x, y) => Math.min(x, y, 1 - x, 1 - y) < 0.06 || Math.abs(x - y) < 0.055, 14],
  [
    'open annular gasket',
    (x, y) => {
      const d = Math.hypot(x - 0.5, y - 0.5)
      return d < 0.5 && d > 0.43
    },
    9,
  ],
])
  test('preserve edges · ' + name, () => {
    const view = image(144, 144, contains)
    const mesh = reconstruct(six(view, full(thickness, 144), full(144, thickness)), {
      shape: 'hard',
      resolution: 112,
    })
    assert.ok(Math.min(...mesh.scores) > 0.935, mesh.scores.join(', '))
    checkMesh(mesh)
  })
