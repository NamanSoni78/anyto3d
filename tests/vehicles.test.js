import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconstruct } from '../src/reconstruct.js'
import { transform } from '../src/images.js'
import { vehicleFinish } from '../src/wheels.js'

function picture(width, height, sample) {
  const w = width + 8,
    h = height + 8
  const mask = new Uint8Array(w * h),
    rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = x + 4 + w * (height + 3 - y)
      const value = sample(x + 0.5, y + 0.5)
      if (value === null) continue
      mask[k] = 1
      rgba.set([value, value, value, 255], 4 * k)
    }
  return { w, h, rgba, mask }
}
// Known axle locations, ride heights and wheel diameters in image pixels.
function vehicle({ length, height, width, axles, radius, clearance, rim = 185, swap = false, roof }) {
  const track = 0.37 * width,
    half = 0.34 * radius
  const profile = picture(length, height, (x, y) => {
    for (const cx of axles) {
      const d = Math.hypot(x - cx, y - radius)
      if (d < radius) return d < radius * 0.58 ? rim : 24
    }
    const hood = height * 0.54
    const top =
      hood +
      (height - hood) * Math.max(0, Math.min(1, (x / length - roof[0]) * 6, (roof[1] - x / length) * 6))
    return y > clearance && y <= top ? 130 : null
  })
  const end = picture(width, height, (x, y) => {
    const side = Math.abs(x - width / 2)
    if (y < 2 * radius && Math.abs(side - track) < half) return 24
    return y > clearance && side <= width / 2 - Math.max(0, y - height * 0.62) * 0.31 ? 130 : null
  })
  const plan = picture(length, width, () => 130)
  const mirror = (p) => transform(p, true)
  const fromAbove = swap ? transform(plan) : plan
  const front = swap ? end : profile,
    left = swap ? profile : end
  return [front, mirror(front), left, mirror(left), fromAbove, transform(transform(mirror(fromAbove)))]
}
for (const [name, options] of Object.entries({
  sedan: {
    length: 448,
    height: 146,
    width: 185,
    axles: [82, 362],
    radius: 33,
    clearance: 15,
    roof: [0.15, 0.83],
  },
  coupe: {
    length: 460,
    height: 120,
    width: 194,
    axles: [83, 374],
    radius: 34,
    clearance: 9,
    roof: [0.18, 0.79],
  },
  pickup: {
    length: 520,
    height: 182,
    width: 206,
    axles: [92, 419],
    radius: 40,
    clearance: 28,
    roof: [0.35, 0.85],
    swap: true,
  },
  van: {
    length: 485,
    height: 218,
    width: 198,
    axles: [95, 405],
    radius: 36,
    clearance: 24,
    roof: [0, 0.94],
    rim: 32,
  },
  truck: {
    length: 635,
    height: 232,
    width: 219,
    axles: [95, 193, 530],
    radius: 41,
    clearance: 34,
    roof: [0, 0.98],
  },
})) {
  test(name + ' has the expected axle locations, tread, hubs and clearance', () => {
    const photos = vehicle(options)
    const m = reconstruct(photos, { resolution: 240, shape: name === 'van' ? 'vehicle' : 'auto' })
    assert.ok(m.wheels)
    assert.equal(m.wheels.swap, !!options.swap)
    assert.equal(m.wheels.wheels.length, options.axles.length)
    const scale = 240 / options.length
    m.wheels.wheels.forEach(({ cx, r }, i) => {
      assert.ok(Math.abs(cx + 0.5 - options.axles[i] * scale) < 2)
      assert.ok(Math.abs(r - options.radius * scale) < 2)
    })
    assert.ok(Math.min(...m.scores) > 0.91, m.scores.join(','))
    const finish = vehicleFinish(m)
    assert.ok(finish.includes(255) && finish.includes(106))
    if (name === 'van') assert.equal(reconstruct(photos, { resolution: 240 }).wheels, null)
  })
}
