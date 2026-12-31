// Detect a circular body from the plan view even when a handle or spout
// extends past the rim. Only accept it if the elevations confirm the same
// radius across many heights. Keep attachments in their own narrow plane.
import { spans } from './sections.js'
const median = (values) => values.sort((a, b) => a - b)[values.length >> 1]
export function attachedProfile(pairs, n) {
  const along = n[0] > n[2]
  const [long, short] = along ? [0, 2] : [2, 0]
  const w = n[long],
    h = n[short],
    r = h / 2
  if (w < h * 1.18 || w > h * 3.6 || h < 25 || n[1] < h * 0.62) return
  const plan = pairs[2],
    end = spans(plan, short, n)
  const centers = []
  for (let i = 0; i < h; i++) {
    const [c, half, split] = end[i]
    const t = Math.abs((i + 0.5) / r - 1)
    if (t < 0.35 || t > 0.92 || split || Math.abs(half / r - Math.sqrt(1 - t * t)) > 0.09) continue
    centers.push(c)
  }
  if (centers.length < h * 0.32) return
  const center = median(centers)
  if (centers.filter((c) => Math.abs(c - center) < r * 0.075).length < h * 0.29) return
  const main = spans(pairs[along ? 1 : 0], 1, n)
  const side = pairs[along ? 0 : 1]
  const narrow = spans(plan, long, n)
  const body = [],
    extensions = []
  let supported = 0,
    stable = 0
  for (let i = 0; i < w; i++) {
    const [c, width] = narrow[i]
    if (Math.abs(i - center) > r + 1 && width > 0.2) {
      extensions.push(width)
      if (Math.abs(c + 0.5 - r) < r * 0.13 && width < r * 0.32) stable++
    }
  }
  if (extensions.length < w * 0.09 || stable < extensions.length * 0.64) return
  const thickness = Math.max(1.25, median(extensions))
  for (let y = 0; y < n[1]; y++) {
    const [c, a, split] = main[y]
    if (split || a < r * 0.33 || Math.abs(c + 0.5 - r) > 0.11 * r) continue
    const mid = Math.round(center),
      at = y * w
    if (side.data[mid + at] <= 0) continue
    let l = mid,
      u = mid
    while (l > 0 && side.data[l - 1 + at] > 0) l--
    while (u < w - 1 && side.data[u + 1 + at] > 0) u++
    if (Math.min(center - l, u - center) < a * 0.75) continue
    if (Math.min(Math.abs(center - l + 0.5 - a), Math.abs(u - center + 0.5 - a)) < a * 0.11) supported++
    body[y] = { c, a, l, u }
  }
  if (supported < n[1] * 0.34) return
  const distance = (x, y, z) => {
    const row = body[y]
    if (!row) return Infinity
    const i = along ? x : z,
      j = along ? z : x
    const { c, a, l, u } = row,
      d = i - center
    const radius = Math.hypot(d, j - c)
    let dist = a - radius
    if (i < l || i > u || (d < 0 ? center - l : u - center) > a + 1) {
      const beyond = Math.max(0, Math.abs(d) - r)
      const half = beyond > 1 ? narrow[i][1] : thickness
      const band = Math.max(1.1, half) - Math.abs(j - (r - 0.5))
      dist = Math.max(dist, band)
    }
    return dist
  }
  distance.section = (y) => {
    const row = body[y]
    if (!row) return null
    return along ? [center, row.c, row.a] : [row.c, center, row.a]
  }
  return distance
}

// A sub-cell strand can miss the 50% occupancy threshold even in two
// matching pictures. Retain its local ridge only with two-sided evidence.
// A fully covered neighboring cell means this is an edge, not a strand.
export function recoverRidges(a, b, pair) {
  const { data, w, h } = pair,
    first = a.sdf,
    second = b.sdf
  for (let i = 0; i < data.length; i++) {
    if (first[i] < -0.401 || second[i] < -0.401 || data[i] > 0.3) continue
    const x = i % w
    for (const step of [1, w]) {
      if (step === 1 ? x === 0 || x === w - 1 : i < w || i >= data.length - w) continue
      if (Math.max(first[i - step], first[i + step], second[i - step], second[i + step]) > 0.025)
        continue
      const value = first[i] + second[i]
      if (value < first[i - step] + second[i - step] || value < first[i + step] + second[i + step])
        continue
      const across = step === 1 ? w : 1
      function continues(j) {
        for (let k = j - step; k <= j + step; k += step) {
          if (first[k] > -0.41 && second[k] > -0.41 && Math.max(first[k - step], first[k + step]) < 0.04)
            return true
        }
        return false
      }
      if (!continues(i - across) || !continues(i + across)) continue
      data[i] = Math.max(data[i], 0.38)
      break
    }
  }
}

// Keep a continuous path through narrow, curved extensions. The strand
// may otherwise only meet its neighbor at the corner of a grid cell and
// later be discarded as a collection of detached fragments.
export function connectStrands(pairs, planes, n) {
  const i = n[0] > n[2] ? 0 : 1
  const { w, h, data } = pairs[i],
    a = planes[i * 2].sdf,
    b = planes[i * 2 + 1].sdf
  const orig = data.slice()
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const j = x + w * y
      if (a[j] <= -0.5 || b[j] <= -0.5 || orig[j] >= 0.45) continue
      // Retain fractional coverage on both sides of a wire, leaving
      // broad silhouette boundaries at their original subpixel position.
      const isolated =
        (orig[j - 2 * w] < 0 && orig[j + 2 * w] < 0) ||
        (x > 1 && x < w - 2 && orig[j - 2] < 0 && orig[j + 2] < 0)
      if (!isolated) continue
      if (Math.max(orig[j - 1], orig[j + 1]) >= 0.95 || Math.max(orig[j - w], orig[j + w]) >= 0.95)
        continue
      if (Math.min(orig[j - 1], orig[j + 1]) > 0 && Math.min(orig[j - w], orig[j + w]) > 0) continue
      data[j] = Math.max(data[j], 0.43)
    }
}
