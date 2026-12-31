// Recover cross sections from opposing silhouettes. Measure fractional
// crossings so a smoothly tapering radius is not quantized to whole voxels.
function crossings(line, length, at, step) {
  let start = length,
    end = -1,
    count = 0
  for (let j = 0; j < length; j++) {
    if (line[at + j * step] <= 0) continue
    start = Math.min(start, j)
    end = j
    count++
  }
  if (!count) return [0, 0, true]
  function edge(x, dir) {
    const n = x + dir
    if (n < 0 || n >= length) return x + dir * 0.5
    const a = line[at + x * step],
      b = line[at + n * step]
    return x + (dir * a) / Math.max(1e-6, a - b)
  }
  const a = edge(start, -1),
    b = edge(end, 1)
  return [(a + b) * 0.5, (b - a) * 0.5, count < end - start + 1 - Math.floor((end - start + 1) * 0.018)]
}
export function spans(p, axis, n) {
  const along = p.a === axis,
    slices = n[axis],
    len = along ? p.h : p.w
  const raw = Array.from({ length: slices }, (_, k) =>
    crossings(p.data, len, along ? k : k * p.w, along ? p.w : 1)
  )
  // Small, symmetric smoothing in smooth runs only. Do not blur the rim of
  // a bottle, a step, a split in the silhouette or the first/last few rows.
  return raw.map(([center, r, gap], k) => {
    if (k < 2 || k >= slices - 2 || gap || r <= 2) return raw[k]
    let sumC = 0,
      sumR = 0,
      weight = 0
    for (let i = -2; i <= 2; i++) {
      const [x, y, split] = raw[k + i]
      if (split || Math.abs(x - center) + Math.abs(y - r) > 2.1) return raw[k]
      const q = 3 - Math.abs(i)
      sumC += x * q
      sumR += y * q
      weight += q
    }
    return [sumC / weight, sumR / weight, gap]
  })
}
// A standing sculpture or vessel often lacks a circular top view: the
// shoulders, base, handles and head overlap. Test the curvature of both
// vertical profiles at a scale proportional to the mesh dimensions.
function evidence(p, n) {
  const profile = spans(p, 1, n),
    margin = Math.max(2, Math.round(n[1] * 0.038))
  let change = 0,
    curve = 0,
    split = 0,
    small = 0
  const length = n[1] - 2 * margin
  for (let i = margin; i < n[1] - margin; i++) {
    const [c, r, g] = profile[i]
    if (g) split++
    if (r < p.w * 0.07) small++
    for (const d of [-1, 1]) {
      const x = profile[i - margin],
        y = profile[i + margin]
      const l = x[0] + d * x[1],
        h = y[0] + d * y[1],
        mid = c + d * r
      if (Math.abs(l - h) > 0.016 * p.w) change++
      if (Math.abs(l + h - 2 * mid) > 0.012 * p.w) curve++
    }
  }
  return {
    change: change / (length * 2),
    curve: curve / (length * 2),
    split: split / length,
    small: small / length,
  }
}
export function sculpted(pairs, n) {
  if (n[1] < Math.max(n[0], n[2]) * 0.79 || Math.min(...n) < 12) return false
  const a = evidence(pairs[0], n),
    b = evidence(pairs[1], n)
  return (
    Math.min(a.change, b.change) > 0.37 &&
    Math.max(a.change, b.change) > 0.54 &&
    Math.min(a.curve, b.curve) > 0.215 &&
    Math.min(a.split, b.split) < 0.33 &&
    Math.max(a.small, b.small) < 0.34
  )
}
// On a split row, give each projection interval its own section. A gallery
// of columns stays open and a handle alongside a bowl remains distinct.
function intervals(p, y) {
  const list = [],
    at = y * p.w
  for (let i = 0; i < p.w; i++) {
    if (p.data[at + i] <= 0) continue
    const start = i
    while (i + 1 < p.w && p.data[at + i + 1] > 0) i++
    const end = i
    const a = p.data[at + start],
      b = p.data[at + end]
    const l = start - (start === 0 ? 0.5 : a / (a - p.data[at + start - 1]))
    const h = end + (end === p.w - 1 ? 0.5 : b / (b - p.data[at + end + 1]))
    list.push({ l, h, c: (l + h) * 0.5, r: (h - l) * 0.5 })
  }
  return list
}
function chordMap(p, opposite, n) {
  const ratio = new Float32Array(p.w * p.h),
    radius = ratio.slice(),
    cross = ratio.slice()
  const outer = spans(p, 1, n)
  for (let y = 0; y < p.h; y++) {
    const a = intervals(p, y),
      b = intervals(opposite, y)
    const limit = b.reduce((v, row) => Math.max(v, row.r), 0)
    for (const row of a) {
      const [c, r, multi] = outer[y]
      if (!multi && a.length === 1) {
        row.c = c
        row.r = r
      }
      const thin = row.r < limit * 0.5 && a.length > 1 && b.length === 1
      for (let x = Math.ceil(row.l); x <= Math.floor(row.h); x++) {
        const k = x + y * p.w
        ratio[k] = ((x - row.c) / Math.max(0.45, row.r)) ** 2
        radius[k] = row.r
        cross[k] = thin ? Math.min(limit, Math.max(row.r * 1.4, 1.8)) : 0
      }
    }
  }
  return { ratio, radius, cross }
}
export function sculpture(pairs, n) {
  const a = chordMap(pairs[0], pairs[1], n),
    b = chordMap(pairs[1], pairs[0], n)
  return (xy, zy) => {
    const r = a.radius[xy],
      s = b.radius[zy]
    if (!r || !s) return Infinity
    const m = a.cross[xy] || s,
      k = b.cross[zy] || r
    const f = Math.sqrt(a.ratio[xy] * (r / k) ** 2 + b.ratio[zy] * (s / m) ** 2)
    return (1.005 - f) * Math.max(1, Math.min(m, k))
  }
}
