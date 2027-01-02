import { carveLocal, cutTracker } from '../src/gradient.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { readFileSync as read } from 'node:fs'
import { zipSync, unzipSync } from 'fflate'
import { unpack } from '../src/archive.js'
import { cutout, views, transform } from '../src/images.js'
import { mapPixels, decodeMap, setType } from '../src/map-codec.js'
import { combineDepth } from '../src/paired-depth.js'
import { encodeLayer, layerHit } from '../src/layers.js'
import { reconstruct } from '../src/reconstruct.js'
import { bakeSurface } from '../src/bake.js'
function decode(bytes) {
  const { data: rgba, width: w, height: h } = PNG.sync.read(Buffer.from(bytes))
  return { w, h, rgba }
}
function load(name, kind) {
  const files = unzipSync(read('samples/' + name + '.zip'))
  return views.map(([v]) => {
    const p = decode(files[v + '.png'])
    p.mask = cutout(p)
    return Object.assign(p, decodeMap(p, decode(files[v + '.' + kind + '.png']), kind))
  })
}
for (const [source, kind] of [
  ['SupercarG2', 'g2'],
  ['SupercarLayers', 'layers'],
]) {
  test(kind + ' round trips as 12 images and transforms every field', async () => {
    const files = await unpack(new Blob([read('samples/' + source + '.zip')]))
    assert.ok(files.every((f) => f.mapKind === kind))
    const ps = load(source, kind)
    assert.equal(setType(ps), kind)
    const p = ps[0]
    const rotated = Array.from({ length: 4 }).reduce((v) => transform(v), p)
    const pixels = mapPixels(p)
    assert.deepEqual(mapPixels(rotated), pixels)
    assert.deepEqual(mapPixels(transform(transform(p, true), true)), pixels)
    assert.deepEqual(mapPixels({ ...p, ...decodeMap(p, { ...p, rgba: pixels }, kind) }), pixels)
  })
}
test('ZIP rejects duplicate filenames and incomplete mixed channel sets', async () => {
  const files = unzipSync(read('samples/SupercarG2.zip'))
  const zip = () => unpack(new Blob([zipSync(files, { level: 0 })]))
  files['other/front.png'] = files['Front.png']
  await assert.rejects(zip(), /Duplicate/)
  delete files['other/front.png']
  files['Front.layers.png'] = files['Front.g2.png']
  delete files['Front.g2.png']
  await assert.rejects(zip(), /identical/)
  delete files['Front.layers.png']
  await assert.rejects(zip(), /Front.g2.png/)
})
test('rejects dimensions, silhouette drift, malformed layers and translucent channel data', () => {
  const p = { w: 2, h: 1, mask: Uint8Array.of(1, 0) }
  const img = { w: 2, h: 1, rgba: Uint8Array.of(112, 220, 31, 255, 0, 0, 0, 255) }
  assert.throws(() => decodeMap(p, img, 'layers'), /layer order/)
  assert.throws(() => decodeMap(p, { ...img, w: 1 }, 'g2'), /dimensions/)
  assert.throws(
    () => decodeMap(p, { ...img, rgba: img.rgba.slice().reverse() }, 'g2'),
    /opaque|background|alignment/
  )
  img.rgba[4] = 13
  assert.throws(() => decodeMap(p, img, 'g2'), /alignment/)
  img.rgba[3] = 120
  assert.throws(() => decodeMap(p, img, 'g2'), /opaque/)
})
test('paired inference reverses the mirror and discounts disagreement and missing coverage', () => {
  const p = { w: 4, mask: Uint8Array.of(1, 1, 1, 0) }
  const map = (...data) => ({ cols: 4, rows: 1, data, x0: 0, y0: 0, scale: 1 })
  const { gradient, certainty } = combineDepth(p, map(120, 160, 81, 150), map(100, 0, 40, 120))
  assert.deepEqual([...gradient], [120, 100, 81, 0])
  assert.equal(certainty[0], 255)
  assert.ok(certainty[1] < 50)
  assert.equal(certainty[2] + certainty[3], 0)
})
test('the fractional channel preserves sub-code differences where there is no gap', () => {
  for (let d = 0; d <= 5000; d++)
    assert.ok(Math.abs(layerHit(...encodeLayer(d / 5000)) - d / 5000) < 1 / 64000)
})
test('measured intervals recover a sealed cavity hidden from all six first hits', () => {
  const w = 64,
    h = w
  const ps = views.map(() => {
    const mask = new Uint8Array(w * h).fill(1),
      surface = new Uint8Array(w * h).fill(255)
    const layerG = new Uint8Array(w * h),
      layerB = layerG.slice()
    for (let y = 16; y < 48; y++)
      for (let x = 16; x < 48; x++) {
        const [, g, b] = encodeLayer(1, 0.75, 0.25)
        layerG[y * w + x] = g
        layerB[y * w + x] = b
      }
    return { w, h, mask, rgba: new Uint8ClampedArray(w * h * 4), surface, layerG, layerB }
  })
  const filled = reconstruct(
    ps.map(({ layerG, layerB, ...p }) => p),
    { resolution: 64 }
  )
  const hollow = reconstruct(ps, {
    resolution: 64,
    inspect(f, n, w, s) {
      assert.ok(f[33 + 33 * w + 33 * s] < 0)
      assert.ok(f[33 + 33 * w + 10 * s] > 0)
    },
  })
  assert.equal(hollow.volume / filled.volume, 0.875)
  assert.ok(hollow.gapCount > 0)
  assert.ok(hollow.scores.every((v) => v === 1))
})
test('zero confidence leaves the geometry intact, material hints affect the baked finish separately', () => {
  const p = load('SupercarG2', 'g2')
  p.forEach((x) => {
    x.certainty.fill(0)
    x.roughness.fill(82)
  })
  const a = reconstruct(p, { resolution: 88, gradient: true, shading: true })
  assert.equal(a.gradientViews, 0)
  assert.equal(a.volume, reconstruct(p, { resolution: 88 }).volume)
  const out = bakeSurface(a, p, { resolution: 88, refine: false, balance: false })
  assert.ok(out.material.includes(82))
  assert.equal(
    out.material.some((v) => v && v !== 82),
    false
  )
  const auto = bakeSurface(a, p, {
    resolution: 88,
    refine: false,
    balance: false,
    roughnessHints: false,
  })
  assert.ok(!auto.material || auto.material.some((v) => v > 0 && v !== 82))
})

test('local estimates only remove material accessible from a surface, all projections agree', () => {
  const n = [9, 9, 9],
    w = 11,
    stride = w * w
  const field = new Float32Array(11 ** 3).fill(-0.5)
  const at = (x, y, z) => 1 + x + w * (1 + y) + stride * (1 + z)
  for (let z = 0; z < 9; z++)
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) field[at(x, y, z)] = 1
  const votes = new Uint8Array(field.length)
  const right = 1 << 3,
    top = 1 << 4
  for (let x = 5; x <= 8; x++) for (let y = 6; y <= 8; y++) votes[at(x, y, 3)] = right | top
  votes[at(2, 2, 2)] = right | top // hidden inside the body
  votes[at(7, 5, 3)] = right | top // protected by an uncut surface to the right
  votes[at(8, 8, 8)] = top // visible from two cameras, confirmed by only one
  const t = cutTracker(n, w, stride, 729)
  carveLocal(field, votes, w, stride, t)
  assert.equal(t.data.cells, 12)
  assert.equal(field[at(2, 2, 2)], 1)
  assert.equal(field[at(7, 5, 3)], 1)
  assert.equal(field[at(8, 8, 8)], 1)
  assert.equal(field[at(5, 6, 3)], -0.5)
  for (const p of t.data.planes)
    assert.equal(
      p.counts.reduce((s, n) => s + n, 0),
      12
    )
  assert.equal(t.data.planes[1].counts[3 + 6 * 9], 4)
})

test('the paired coupe uses consistent local maps and retains the mirror supports across grid sizes', () => {
  const p = load('SprintG2', 'g2')
  for (const resolution of [160, 240, 320]) {
    const m = reconstruct(p, { resolution, gradient: true })
    assert.equal(m.gradientViews, 5)
    assert.ok(m.wheels.mirrors)
    assert.ok(m.gradientCuts.cells > 0 && m.gradientCuts.cells < m.gradientCuts.initial * 0.05)
    for (const v of m.gradientCuts.planes)
      assert.equal(
        v.counts.reduce((s, n) => s + n, 0),
        m.gradientCuts.cells
      )
    assert.ok(Math.min(...m.scores) > 0.85)
    // Tiny cavities can collapse when smoothed, leaving invalid tangent frames.
    const visited = new Int32Array(m.position.length / 3).map((_, i) => i)
    const root = (i) => {
      while (visited[i] !== i) {
        visited[i] = visited[visited[i]]
        i = visited[i]
      }
      return i
    }
    for (let i = 0; i < m.index.length; i += 3) {
      const a = root(m.index[i])
      visited[root(m.index[i + 1])] = a
      visited[root(m.index[i + 2])] = a
    }
    assert.ok(
      visited.every((_, i) => root(i) === root(0)),
      'disconnected surface at ' + resolution
    )
  }
})
