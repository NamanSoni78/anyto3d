// Relative inverse depth from a single photo is ambiguous up to scale and
// offset, and often contains a slant across an otherwise flat object.
// Compare local depth differences to the measured hull. Only carve detail
// supported by nearby visible surfaces. Never use these as metric depths.
import { views } from './images.js'
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
export function resample(map, box, i, w, h) {
  const { cols, rows, data, x0, y0, scale } = map
  const values = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w,
        v = (y + 0.5) / h
      const px = (box.x + box.w * (views[i][1] > 0 ? u : 1 - u) - x0) * scale - 0.5
      const py = (box.y + box.h * (views[i][2] > 0 ? v : 1 - v) - y0) * scale - 0.5
      const a = Math.floor(px),
        b = Math.floor(py)
      let sum = 0,
        weight = 0
      for (let j = 0; j <= 1; j++)
        for (let k = 0; k <= 1; k++) {
          if (a + j < 0 || a + j >= cols || b + k < 0 || b + k >= rows) continue
          const d = data[a + j + (b + k) * cols]
          if (!d) continue
          const factor = (1 - Math.abs(px - a - j)) * (1 - Math.abs(py - b - k))
          sum += factor * d
          weight += factor
        }
      if (weight > 0.001) values[x + y * w] = sum / weight / 255
    }
  return values
}
function regularize(d, w, h, rounds) {
  let source = d.slice(),
    dest = d.slice()
  for (let round = 0; round < rounds; round++) {
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = x + y * w
        if (!source[i]) continue
        let sum = source[i] * 2,
          weight = 2
        for (let j = 0; j < 4; j++) {
          const k = j === 0 ? i - 1 : j === 1 ? i + 1 : j === 2 ? i - w : i + w
          if (!source[k]) continue
          sum += source[k]
          weight++
        }
        dest[i] = sum / weight
      }
    ;[source, dest] = [dest, source]
  }
  return source
}
// Estimate a scale from reliable, co-visible pairs while tolerating a view
// with little depth variation. Absolute offsets cancel in the differences.
export function inferRecess(map, box, i, plane, pair, n, strength) {
  const { w, h, sdf } = plane,
    [high, low] = pair.depth
  const isMax = [true, false, false, true, true, false][i]
  const front = isMax ? high : low,
    sign = isMax ? 1 : -1
  const longest = Math.max(...n),
    thickness = n[[2, 2, 0, 0, 1, 1][i]]
  const depth = regularize(resample(map, box, i, w, h), w, h, 3)
  const out = new Float32Array(w * h),
    rad = Math.max(2, Math.round(longest * 0.035))
  let x2 = 0,
    xy = 0
  for (let k = 0; k < depth.length; k += 3) {
    if (high[k] < 0 || sdf[k] < 2 || !depth[k]) continue
    for (let t = 1; t <= 2; t++) {
      const l = k + rad * (t === 1 ? 1 : w)
      if ((t === 1 && (k % w) + rad >= w) || l >= depth.length || sdf[l] < 2 || high[l] < 0 || !depth[l])
        continue
      const y = sign * (front[k] - front[l]),
        x = depth[k] - depth[l]
      if (Math.abs(y) > rad * 1.35 || Math.abs(x) < 0.025) continue
      x2 += x * x
      xy += x * y
    }
  }
  const scale = clamp(xy / Math.max(0.01, x2), 0.09 * thickness, 0.46 * thickness)
  const radius = Math.min(longest * 0.145, Math.max(w, h) * 0.2)
  const kernel = []
  for (let ring = 1; ring <= 3; ring++)
    for (let i = 0; i < 12; i++) {
      const a = ((i + ring * 0.38) * Math.PI) / 6,
        d = (radius * ring) / 3
      kernel.push({ x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d), r: d })
    }
  const cap = Math.min(0.055 * longest, 0.18 * thickness)
  const opposed = new Float32Array(6)
  const slopes = new Float32Array(6)
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++, k++) {
      const length = high[k] - low[k] + 1
      if (sdf[k] < 0.96 || !depth[k] || length < 4) continue
      let sum = 0,
        total = 0,
        highPass = 0,
        concavity = 0,
        pairs = 0,
        curvature = 0
      for (let s = 0; s < kernel.length; s++) {
        const d = kernel[s],
          opposite = s % 12
        if (opposite < 6) opposed[opposite] = NaN
        if (x + d.x < 0 || x + d.x >= w || y + d.y < 0 || y + d.y >= h) continue
        const j = k + d.x + d.y * w
        if (!depth[j] || high[j] < 0 || sdf[j] < 1) continue
        const dist = sign * (front[j] - front[k])
        // Different object or opposite side of a discontinuity.
        if (Math.abs(dist) > d.r * 0.82 + 1) continue
        const amount = (depth[j] - depth[k]) * scale
        const positive = clamp(Math.min(amount, amount - dist) - 0.16, 0, cap)
        // Opposite samples cancel a linear slant. A smooth convex surface
        // often has a large one-sided gradient but no hollow between the
        // samples. Only trust a hollow which is not already in the mesh.
        if (opposite < 6) {
          opposed[opposite] = amount
          slopes[opposite] = dist
        } else if (Number.isFinite(opposed[opposite - 6])) {
          const shift = (amount + opposed[opposite - 6]) * 0.5
          const prior = (dist + slopes[opposite - 6]) * 0.5
          const hollow = clamp(shift - Math.max(0, prior) - 0.19, 0, cap)
          curvature += hollow
          concavity = Math.max(concavity, hollow)
          pairs++
        }
        total++
        sum += positive
        highPass = Math.max(highPass, positive)
      }
      if (total < 3) continue
      const fade = clamp((sdf[k] - 0.8) / (rad * 0.72 + 0.3), 0, 1)
      const recess = (sum / total) * 1.35 + highPass * 0.36
      const hollow = (curvature / Math.max(1, pairs)) * 1.28 + concavity * 0.58
      const amount = Math.min(recess, 0.18 * recess + 1.15 * hollow) * strength * fade
      out[k] = Math.min(length * 0.23, amount, cap) + 1e-7
    }
  const blurred = regularize(out, w, h, 3)
  for (let k = 0; k < out.length; k++) {
    const thickness = high[k] - low[k] + 1
    out[k] = thickness >= 4 && out[k] > 0 ? Math.min(0.23, blurred[k] / thickness) : 0
  }
  return out
}
