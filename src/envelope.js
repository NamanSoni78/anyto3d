import { spans } from './sections.js'
// Round the intersections between the six silhouettes while preserving
// the strongest support along each occupied camera ray. Empty regions
// stay empty. All passes use the same unmodified set of silhouettes.
function filter(a, b, n, step, r) {
  const mul = 1 / (2 * r + 1),
    span = step * n
  for (let base = 0; base < a.length; base += span) {
    for (let lane = 0; lane < step; lane++) {
      let sum = 0,
        at = base + lane
      for (let i = 0; i < r; i++) sum += a[at + i * step]
      for (let i = 0; i < n; i++, at += step) {
        if (i + r < n) sum += a[at + r * step]
        if (i > r) sum -= a[at - (r + 1) * step]
        b[at] = sum * mul
      }
    }
  }
}
export function roundEnvelope(field, [nx, ny, nz], radius, strength = 0.49, protect = 0) {
  const w = nx + 2,
    h = ny + 2,
    l = nz + 2,
    stride = w * h
  const r = Math.min(Math.floor(Math.min(w, h, l) / 3), Math.round(radius))
  if (r < 2) return false
  const a = new Float32Array(field.length),
    b = new Float32Array(field.length)
  for (let i = 0; i < field.length; i++) if (field[i] > 0) a[i] = 1
  filter(a, b, w, 1, r)
  filter(b, a, h, w, r)
  filter(a, b, l, stride, r)
  const s = Math.max(1, Math.round(r * 0.62))
  filter(b, a, w, 1, s)
  filter(a, b, h, w, s)
  filter(b, a, l, stride, s)
  const xy = new Float32Array(w * h),
    xz = new Float32Array(w * l),
    yz = new Float32Array(h * l)
  for (let z = 1; z <= nz; z++)
    for (let y = 1; y <= ny; y++) {
      const side = y + z * h
      for (let x = 1; x <= nx; x++) {
        const k = x + w * y + stride * z
        if (field[k] <= 0) continue
        const v = a[k]
        if (v > xy[x + w * y]) xy[x + w * y] = v
        if (v > xz[x + w * z]) xz[x + w * z] = v
        if (v > yz[side]) yz[side] = v
      }
    }
  for (let z = 1; z <= nz; z++)
    for (let y = 1; y <= ny; y++)
      for (let x = 1; x <= nx; x++) {
        const k = x + w * y + stride * z
        if (field[k] <= 0 || y <= protect) continue
        const peak = Math.min(xy[x + w * y], xz[x + w * z], yz[y + z * h])
        const cutoff = Math.min(strength, 0.855 * peak)
        const d = (a[k] - cutoff) * 2 * r
        field[k] = Math.min(field[k], d < 0 ? Math.min(-0.035, d) : Math.max(0.035, d))
      }
  return true
}

// Protect flat bases and right angles. Flat runs at the extremities
// in both vertical views are usually a base plate or a plinth.
export function supportShelf([front, side]) {
  const baseWidth = new Map()
  let h = 0
  for (let row = 0; row < front.h * 0.31; row++) {
    let straight = true
    for (const p of [front, side]) {
      let a = p.w,
        b = 0,
        hits = 0
      for (let x = 0; x < p.w; x++)
        if (p.data[x + p.w * row] > 0) {
          a = Math.min(a, x)
          b = x
          hits++
        }
      if (
        hits < p.w * 0.19 ||
        hits < b - a - 1 ||
        Math.abs(hits - baseWidth.get(p)) > Math.max(2, 0.15 * hits)
      )
        straight = false
      if (row === 0) baseWidth.set(p, hits)
    }
    if (!straight) break
    h++
  }
  return h >= 3 ? h : 0
}

// Recover a pot or foot beneath a complicated crown. Require a sustained
// match in diameter from both elevations, a taper and then a narrow stem.
export function pedestal(pairs, n) {
  const a = spans(pairs[0], 1, n),
    b = spans(pairs[1], 1, n)
  let count = 0,
    min = Infinity,
    max = 0
  for (let i = 0; i < n[1] * 0.69; i++) {
    const [, , split] = a[i],
      r = a[i][1],
      s = b[i][1]
    if (Math.min(r, s) < 0.28 * max) break
    if (split || b[i][2] || Math.abs(r - s) > Math.max(1, 0.11 * r)) return
    min = Math.min(min, r)
    max = Math.max(max, r)
    count++
  }
  if (count < n[1] * 0.14 || count > n[1] * 0.67 || min > 0.79 * max || max < 5) return
  return {
    count,
    field(x, y, z) {
      if (y >= count) return Infinity
      return (
        Math.min(a[y][1], b[y][1]) * (1 - Math.hypot((x - a[y][0]) / a[y][1], (z - b[y][0]) / b[y][1]))
      )
    },
  }
}
