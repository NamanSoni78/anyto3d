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
    if (x - a >= Math.max(2, p.w * 0.027)) runs.push({ center: (x + a - 1) * 0.5, r: (x - a) * 0.5 })
  }
  return runs
}
function color(p, b, x, y) {
  if (x <= 0 || y <= 0 || x >= 1 || y >= 1) return -1
  const k = Math.floor(x * b.w + b.x) + p.w * Math.floor((1 - y) * b.h + b.y)
  return !p.mask[k] ? -1 : (p.rgba[k * 4] + p.rgba[k * 4 + 1] + p.rgba[k * 4 + 2]) / 3
}
function ring(p, b, x, y, r, w, h, reverse, contrast = 46) {
  // Check for an inside edge around most of the circumference. A single
  // isolated line should not be enough to trigger a 3D part.
  let best = 0
  for (let m = 0; m < 7; m++) {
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
      if (Math.abs(at - outside) > contrast) hits++
    }
    if (valid > 29) best = Math.max(best, hits / 32)
  }
  return best
}
// Orient the measurements along the wheelbase. Keep the mesh, photo
// assignments and painted edits in the original world coordinates.
export function detectWheels(pairs, photos, boxes, n, manual = false) {
  const swap = n[2] > n[0]
  if (!swap) return fitWheels(pairs, photos, boxes, n, manual, false)
  const [nx, ny, nz] = n
  if (nz < ny * 1.25 || nx > ny * 1.95) return null
  const reorder = (a) => [a[2], a[3], a[1], a[0]]
  const data = new Float32Array(nx * nz)
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) data[z + nz * x] = pairs[2].data[x + nx * z]
  return fitWheels(
    [pairs[1], pairs[0], { data }],
    reorder(photos),
    reorder(boxes),
    [nz, ny, nx],
    manual,
    true
  )
}
function median(values) {
  values.sort((a, b) => a - b)
  return values[values.length >> 1]
}
function fitWheels(pairs, photos, boxes, [nx, ny, nz], manual, swap) {
  if (nx < ny * 1.25 || nx > ny * 5.4 || nz < ny * 0.42 || nz > ny * 1.95 || nx < nz * 1.25) return null
  // Low-clearance vehicles often show two separate contact patches
  // for just a few scan lines. Group them before the chassis merges in.
  const groups = [[], [], [], []]
  for (let y = Math.max(1, Math.floor(ny * 0.027)); y <= ny * 0.145; y++) {
    const faces = row(pairs[0], y),
      ends = row(pairs[1], y)
    if (faces.length < 2 || faces.length > 3 || ends.length !== 2) continue
    if (faces.at(-1).center - faces[0].center < nx * 0.34 || ends[1].center - ends[0].center < nz * 0.48)
      continue
    groups[faces.length].push({ y, faces, ends })
  }
  const series = groups[3].length > groups[2].length ? groups[3] : groups[2]
  if (series.length < Math.max(2, Math.floor(ny * 0.024))) return null
  const wheels = []
  for (let j = 0; j < series[0].faces.length; j++) {
    const cx = median(series.map((e) => e.faces[j].center))
    if (series.some((e) => Math.abs(e.faces[j].center - cx) > Math.max(1.75, 0.018 * nx))) return null
    const upper = series.filter((e) => e.y >= Math.round(ny * 0.065) && e.y <= ny * 0.135)
    const stable = upper.length >= Math.max(2, 0.04 * ny)
    const estimate = median(
      (stable ? upper : series).map((e) => (e.faces[j].r ** 2 + (e.y + 0.5) ** 2) / (2 * (e.y + 0.5)))
    )
    if (estimate < ny * 0.085 || estimate > ny * 0.44) return null
    // Refine radius against the two photographed rims. A penalty for
    // departing from the ground estimate prevents fitting a fender.
    let best = -Infinity,
      r = estimate
    for (let k = -4; k <= 4; k++) {
      if (manual && Math.abs(k) > 1) continue
      const trial = estimate * (1 + 0.04 * k)
      const matches = photos
        .slice(0, 2)
        .map((p, f) => ring(p, boxes[f], cx, trial - 0.5, trial, nx, ny, !!f, manual ? 15 : 32))
      const score = mean(matches) - Math.abs(k) * (stable ? 0.095 : 0.032)
      if (!manual && (Math.max(...matches) < 0.59 || Math.min(...matches) < 0.31)) continue
      if (score > best) {
        best = score
        r = trial
      }
    }
    if (!Number.isFinite(best) || Math.min(cx + 0.5, nx - 0.5 - cx) < 0.9 * r) return null
    if (j && (Math.abs(wheels[0].r / r - 1) > 0.24 || cx - wheels[j - 1].cx < 1.86 * r)) return null
    wheels.push({ cx, r })
  }
  const thickness = mean(series.map((e) => (e.ends[0].r + e.ends[1].r) * 0.5))
  let track = mean(series.map((e) => (e.ends[1].center - e.ends[0].center) * 0.5))
  const radius = mean(wheels.map((w) => w.r))
  if (thickness > radius * 0.74 || thickness < radius * 0.12) return null
  // A pair of mirrors can be wider than both fenders. Fitting the axle
  // to that bounding box pushes the tires outside the body. Use the plan
  // at each axle, then bound isolated lateral peaks to the mirror band.
  const mid = (nz - 1) / 2
  const widths = new Float32Array(nx)
  for (let x = 0; x < nx; x++) {
    let lo = nz,
      hi = 0
    for (let z = 0; z < nz; z++)
      if (pairs[2].data[x + nx * z] > 0) {
        lo = Math.min(lo, z)
        hi = z
      }
    widths[x] = Math.max(0, Math.min(mid - lo, hi - mid) + 0.5)
  }
  const reach = Math.max(2, Math.round(0.062 * nx))
  const band = new Float32Array(nx)
  let peaks = 0
  for (let x = reach; x < nx - reach; x++) {
    if (x < wheels[0].cx + radius || x > wheels.at(-1).cx - radius) continue
    const typical = median(Array.from(widths.subarray(x - reach, x + reach + 1)))
    if (typical > nz * 0.32 && widths[x] - typical > Math.max(1.5, 0.032 * nz)) {
      peaks++
      band[x] = typical
    }
  }
  let mirrors = null
  if (peaks > 0 && peaks < 0.095 * nx) {
    // Extend to the shoulders of the peak so a narrow strip of mirror
    // doesn't remain attached to the sill.
    for (let x = 0; x < nx; x++)
      if (band[x]) {
        let a = x,
          b = x
        while (b + 1 < nx && band[b + 1]) b++
        const pad = Math.ceil(nx * 0.017)
        a = Math.max(0, a - pad)
        b = Math.min(nx - 1, b + pad)
        for (let j = a; j <= b; j++)
          band[j] = widths[a] + ((widths[b] - widths[a]) * (j - a)) / Math.max(1, b - a)
        x = b
      }
    const distances = wheels.map((w) => widths[Math.round(w.cx)])
    const cap = mean(distances)
    if (cap > nz * 0.35) track = Math.min(track, cap - thickness * 0.85)
    // Recover the mirror height from the abrupt rise in the end outline
    // around the transition between the belt line and the windows.
    let center = ny * 0.68,
      best = 0
    for (let y = Math.floor(ny * 0.51); y < ny * 0.86; y++) {
      const a = row(pairs[1], y),
        b = row(pairs[1], y + Math.ceil(0.06 * ny))
      if (!a.length || !b.length) continue
      const drop = mean([
        a.at(-1).center + a.at(-1).r - b.at(-1).center - b.at(-1).r,
        b[0].center - b[0].r - a[0].center + a[0].r,
      ])
      if (drop > best) {
        best = drop
        center = y - ny * 0.04
      }
    }
    mirrors = { band, center }
  }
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
          direction > 0 !== swap
        )
        if (score < 0.67 || score <= best) continue
        best = score
        spare = { direction, cy, cz, r: radius }
      }
  }
  return { wheels, thickness, track, radius, spare, swap, mirrors }
}

function smoothMax(a, b, r) {
  const k = Math.max(0, r - Math.abs(a - b))
  return Math.max(a, b) + (k * k) / (4 * r)
}
export function wheelField(plan, [nx, ny, nz]) {
  if (plan.swap) {
    const rotated = wheelField({ ...plan, swap: false }, [nz, ny, nx])
    return (x, y, z, d) => rotated(z, y, x, d)
  }
  const { track, thickness, radius, spare, wheels } = plan
  const mid = (nz - 1) * 0.5
  const half = Math.min(radius * 0.49, thickness * 1.1, nz / 2 - track)
  const bevel = Math.max(0.6, half * 0.24)
  const axle = Math.max(1.1, radius * 0.15)
  return function (x, y, z, base) {
    const lateral = Math.abs(z - mid)
    if (plan.mirrors?.band[x]) {
      const { band, center } = plan.mirrors
      const shoulder = band[x] - lateral
      const height = ny * 0.063 - Math.abs(y - center)
      base = Math.min(base, smoothMax(shoulder, height, 1.3))
    }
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
    if (y > radius * 2.27 || x < wheels[0].cx - radius * 1.15 || x > wheels.at(-1).cx + radius * 1.15)
      return base
    let dx = Infinity
    for (const wheel of wheels) dx = Math.min(dx, Math.abs(x - wheel.cx))
    if (dx > radius * 1.13) return base
    const d = Math.sqrt(dx * dx + (y - radius + 0.5) ** 2)
    const wheelWell = Math.min(radius * 1.095 - d, lateral - track + half * 1.28)
    const rim = Math.max(0, 1 - Math.abs(d / radius - 0.52) * 23) * 0.055 * radius
    const hub = Math.max(0, 1 - d / (radius * 0.37)) * 0.055 * radius
    const recess =
      clamp((0.55 * radius - d) / (0.15 * radius), 0, 1) * Math.min(0.33 * half, 0.105 * radius)
    const normal = Math.abs(lateral - track) - half - rim - hub + bevel + recess
    const rad = d - radius + bevel
    const rounded =
      bevel - Math.min(Math.max(normal, rad), 0) - Math.hypot(Math.max(normal, 0), Math.max(rad, 0))
    const axleD = Math.min(axle - d, track - lateral)
    return Math.max(rounded, smoothMax(axleD, Math.min(base, -wheelWell), axle * 0.65))
  }
}

// Compute independent distances to the roof, ends and flanks. Combining
// the two elevation distance fields directly would also bevel flat roofs.
export function bodyPanel(pairs, n) {
  const [nx, ny, nz] = n
  const roof = new Int32Array(nx),
    left = new Int32Array(ny).fill(nx),
    right = new Int32Array(ny)
  const near = new Int32Array(ny).fill(nz),
    far = new Int32Array(ny)
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++)
      if (pairs[0].data[x + nx * y] > 0) {
        roof[x] = y
        left[y] = Math.min(x, left[y])
        right[y] = x
      }
    for (let z = 0; z < nz; z++)
      if (pairs[1].data[z + nz * y] > 0) {
        near[y] = Math.min(z, near[y])
        far[y] = z
      }
  }
  return (x, y, z, d) => {
    const across = Math.min(z - near[y], far[y] - z) + 0.5
    const along = Math.min(x - left[y], right[y] - x) + 0.5
    const top = roof[x] - y + 0.5
    const radius = ny * (y > ny * 0.5 ? 0.125 : 0.063)
    const corner = (a, b, r) => r - Math.hypot(Math.max(0, r - a), Math.max(0, r - b))
    // Crown the top at each station along the car, including the bonnet.
    if (across < radius && top < radius) d = Math.min(d, corner(across, top, radius))
    if (across < radius && along < radius) d = Math.min(d, corner(across, along, radius))
    return d
  }
}

// Keep tire rubber matte. Reduce roughness on smooth upper side panels
// where the source shows tinted glass, and give the rims more reflection.
export function vehicleFinish(mesh) {
  const { position, n, size, wheels } = mesh
  const values = new Float32Array(position.length / 3)
  const longitudinal = wheels?.swap ? 2 : 0,
    lateral = 2 - longitudinal
  for (let i = 0; i < values.length; i++) {
    const x = (position[i * 3 + longitudinal] / size[longitudinal] + 0.5) * n[longitudinal] - 0.5
    const y = (position[i * 3 + 1] / size[1] + 0.5) * n[1]
    const z = Math.abs(position[i * 3 + lateral] / size[lateral]) * n[lateral]
    values[i] = y < n[1] * 0.18 ? 230 : 146
    if (y > n[1] * 0.58 && y < n[1] * 0.92 && z > n[lateral] * 0.33) values[i] = 95
    if (!wheels || z < wheels.track - wheels.thickness * 1.25) continue
    for (const w of wheels.wheels) {
      const d = Math.hypot(x - w.cx, y - wheels.radius) / wheels.radius
      if (d < 1.08) values[i] = d < 0.57 ? 106 : 255
    }
  }
  return values
}
