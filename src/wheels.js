// Identify concentric tire/rim edges using agreement between orthographic
// silhouette chords and changes in the actual source image. The detector
// is intentionally conservative so it will not cut arbitrary objects.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const mean = (a) => a.reduce((u, v) => u + v, 0) / a.length
function row(p, y) {
  const runs = []
  for (let x = 0; x < p.w; x++) {
    if (p.data[x + y * p.w] <= 0) continue
    const a = x
    while (x < p.w && p.data[x + y * p.w] > 0) x++
    if (x - a >= p.w * 0.045) runs.push({ center: (x + a - 1) * 0.5, r: (x - a) * 0.5 })
  }
  return runs
}
function color(p, b, x, y) {
  if (x <= 0 || y <= 0 || x >= 1 || y >= 1) return -1
  const k = Math.floor(x * b.w + b.x) + p.w * Math.floor((1 - y) * b.h + b.y)
  return !p.mask[k] ? -1 : (p.rgba[k * 4] + p.rgba[k * 4 + 1] + p.rgba[k * 4 + 2]) / 3
}
function ring(p, b, x, y, r, w, h, reverse) {
  // Check for an inside edge around most of the circumference. A single
  // isolated line should not be enough to trigger a 3D part.
  let best = 0
  for (let m = 0; m < 8; m++) {
    let hits = 0,
      valid = 0
    const radius = 0.43 + m * 0.055
    for (let k = 0; k < 32; k++) {
      const a = ((k + 0.25) * Math.PI) / 16
      const u = r * Math.cos(a),
        v = r * Math.sin(a)
      const sample = (t) => {
        const dx = (x + 0.5 + u * t) / w,
          dy = (y + 0.5 + v * t) / h
        return color(p, b, reverse ? 1 - dx : dx, dy)
      }
      const at = sample(radius - 0.085),
        outside = sample(radius + 0.085)
      if (Math.min(at, outside) < 0) continue
      valid++
      if (Math.abs(at - outside) > 46) hits++
    }
    if (valid > 29) best = Math.max(best, hits / 32)
  }
  return best
}
export function detectWheels(pairs, photos, boxes, [nx, ny, nz]) {
  if (nx < ny * 1.26 || nx > ny * 4.3 || nz < ny * 0.42 || nz > ny * 1.56) return null
  // Derive a radius from chord length versus distance from the ground.
  const series = []
  for (let y = Math.max(1, Math.round(ny * 0.065)); y <= ny * 0.135; y++) {
    const faces = row(pairs[0], y),
      ends = row(pairs[1], y)
    if (faces.length !== 2 || ends.length !== 2) continue
    if (faces[1].center - faces[0].center < nx * 0.34 || ends[1].center - ends[0].center < nz * 0.48)
      continue
    series.push({ y, faces, ends })
  }
  if (series.length < Math.max(2, 0.045 * ny)) return null
  const wheels = []
  for (let j = 0; j < 2; j++) {
    const cx = mean(series.map((e) => e.faces[j].center))
    const r = mean(series.map((e) => (e.faces[j].r ** 2 + (e.y + 0.5) ** 2) / (2 * (e.y + 0.5))))
    if (r < ny * 0.1 || r > ny * 0.41 || Math.min(cx, nx - cx) < r * 0.92) return null
    const matches = photos.slice(0, 2).map((p, f) => ring(p, boxes[f], cx, r - 0.5, r, nx, ny, !!f))
    if (Math.max(...matches) < 0.6 || Math.min(...matches) < 0.31) return null
    wheels.push({ cx, r })
  }
  if (Math.abs(wheels[0].r / wheels[1].r - 1) > 0.21) return null
  const thickness = mean(series.map((e) => (e.ends[0].r + e.ends[1].r) * 0.5))
  const track = mean(series.map((e) => (e.ends[1].center - e.ends[0].center) * 0.5))
  const radius = mean(wheels.map((w) => w.r))
  if (thickness > radius * 0.74 || thickness < radius * 0.12) return null
  let spare = null
  for (const direction of [-1, 1]) {
    const slice = direction < 0 ? Math.round(nx * 0.017) : nx - 1 - Math.round(nx * 0.017)
    let lo = ny,
      hi = 0,
      left = nz,
      right = 0
    for (let y = 0; y < ny; y++)
      if (pairs[0].data[slice + nx * y] > 0) {
        lo = Math.min(lo, y)
        hi = Math.max(hi, y)
      }
    for (let z = 0; z < nz; z++)
      if (pairs[2].data[slice + nx * z] > 0) {
        left = Math.min(left, z)
        right = Math.max(right, z)
      }
    if (Math.min(hi - lo, right - left) < 1.4 * radius || Math.max(hi - lo, right - left) > 2.6 * radius)
      continue
    const cy = (hi + lo) / 2,
      cz = (right + left) / 2,
      face = direction < 0 ? 2 : 3
    let best = 0
    for (const h of [0, -0.12, 0.12])
      for (const k of [0, -0.13, 0.13]) {
        const score = ring(
          photos[face],
          boxes[face],
          cz + radius * h,
          cy + radius * k,
          radius,
          nz,
          ny,
          direction > 0
        )
        if (score < 0.67 || score <= best) continue
        best = score
        spare = { direction, cy, cz, r: radius }
      }
  }
  return { wheels, thickness, track, radius, spare }
}

function smoothMax(a, b, r) {
  const k = Math.max(0, r - Math.abs(a - b))
  return Math.max(a, b) + (k * k) / (4 * r)
}
export function wheelField(plan, [nx, ny, nz]) {
  const { track, thickness, radius, spare, wheels } = plan
  const mid = (nz - 1) * 0.5
  const half = Math.min(radius * 0.47, thickness * 1.15)
  const bevel = Math.max(0.6, half * 0.24)
  const axle = Math.max(1.1, radius * 0.15)
  return function (x, y, z, base) {
    const lateral = Math.abs(z - mid)
    if (spare) {
      const depth = spare.direction < 0 ? x : nx - x - 1
      if (depth < half * 1.97) {
        const gap = spare.r - Math.hypot(y - spare.cy, z - spare.cz)
        // Keep the bumper underneath a round projection.
        const side = spare.cy - spare.r - 0.75 - y
        if (depth < half * 1.48) base = Math.min(base, Math.max(gap, side))
        else base = Math.min(base, Math.max(gap, side, depth - half * 1.7))
      }
    }
    if (y > radius * 2.27 || x < wheels[0].cx - radius * 1.15 || x > wheels[1].cx + radius * 1.15)
      return base
    const dx = Math.min(Math.abs(x - wheels[0].cx), Math.abs(x - wheels[1].cx))
    if (dx > radius * 1.13) return base
    const d = Math.sqrt(dx * dx + (y - radius + 0.5) ** 2)
    const wheelWell = Math.min(radius * 1.095 - d, lateral - track + half * 1.28)
    const rim = Math.max(0, 1 - Math.abs(d / radius - 0.52) * 23) * 0.055 * radius
    const hub = Math.max(0, 1 - d / (radius * 0.37)) * 0.055 * radius
    const normal = Math.abs(lateral - track) - half - rim - hub + bevel
    const rad = d - radius + bevel
    const rounded =
      bevel - Math.min(Math.max(normal, rad), 0) - Math.hypot(Math.max(normal, 0), Math.max(rad, 0))
    const axleD = Math.min(axle - d, track - lateral)
    return Math.max(rounded, smoothMax(axleD, Math.min(base, -wheelWell), axle * 0.65))
  }
}
