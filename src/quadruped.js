// Estimate a standing quadruped directly from six masks. The profile must
// show the animal facing right, with space below the belly. Coordinates are
// in sampled grid units. No species mesh, 3D joints or pre-fit points.
const limit = (x, min, max) => Math.max(min, Math.min(max, x))
const smooth = (t) => {
  t = limit(t, 0, 1)
  return t * t * (3 - 2 * t)
}
function filter(rows, r = 2) {
  return rows.map((row, i) => {
    const v = row.slice()
    for (let k = 1; k < 5; k++) {
      let sum = 0,
        n = 0
      for (let j = Math.max(0, i - r); j <= Math.min(rows.length - 1, i + r); j++) {
        const w = r + 1 - Math.abs(i - j)
        n += w
        sum += rows[j][k] * w
      }
      v[k] = sum / n
    }
    return v
  })
}
// Smooth the SDF prior to measuring runs. Tiny changes across single hairs
// should not turn the whole animal into disjoint extrusions.
export function tidyPlane({ w, h, data }, iterations = 2) {
  let d = data.slice(),
    swap = d.slice()
  for (let pass = 0; pass < iterations; pass++) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = x + y * w
        swap[k] =
          (4 * d[k] +
            d[x ? k - 1 : k] +
            d[x < w - 1 ? k + 1 : k] +
            d[y ? k - w : k] +
            d[y < h - 1 ? k + w : k]) /
          8
      }
    ;[d, swap] = [swap, d]
  }
  return { w, h, data: d }
}
function runs(pair, axis, j, gap = 1) {
  const { w, h, data } = pair
  const n = axis ? h : w,
    step = axis ? w : 1,
    zero = axis ? j : w * j
  const intervals = []
  for (let i = 0; i < n; i++) {
    if (data[zero + i * step] <= 0) continue
    let a = i
    while (i + 1 < n && data[zero + (i + 1) * step] > 0) i++
    const last = intervals.at(-1)
    if (last && a - last[1] <= gap) last[1] = i + 1
    else intervals.push([a, i + 1])
  }
  return intervals.filter(([a, b]) => b - a >= 1.4)
}
const mid = ([a, b]) => (a + b) / 2
const len = ([a, b]) => b - a
const largest = (rows) => rows.sort((a, b) => len(b) - len(a))[0]
function closest(list, center, max) {
  let best = null,
    score = 1e6
  for (const p of list) {
    const dist = Math.abs(mid(p) - center) - len(p) * 0.12
    if (dist < score && dist < max) {
      best = p
      score = dist
    }
  }
  return best
}
function splitLegs(pair, y) {
  const candidates = runs(pair, 0, y, Math.max(1, Math.round(pair.w * 0.015)))
  let best,
    score = 0
  for (const a of candidates)
    for (const b of candidates) {
      const gap = b[0] - a[1]
      if (gap < pair.w * 0.04) continue
      const quality = Math.min(len(a), len(b)) * 2 + Math.max(len(a), len(b)) * 0.25 + gap * 0.06
      if (quality > score) {
        best = [a, b]
        score = quality
      }
    }
  return best
}
function findLegs(pair) {
  let best,
    quality = 0
  for (let y = Math.round(pair.h * 0.025); y <= pair.h * 0.21; y++) {
    const v = splitLegs(pair, y)
    if (!v) continue
    const score = Math.min(...v.map(len)) * (1 - Math.abs(y / pair.h - 0.13))
    if (score > quality) {
      quality = score
      best = v
    }
  }
  return best
}
// Long-legged profiles have thin, staggered shins and, in the end views,
// sometimes a third strip of tail between them. Follow both OUTER supports.
// Estimate the fore/aft offset from the difference between the merged width
// in broadside and the actual ankle diameter in the two end views.
function longSupports(xy, zy, feet, belly, widths, roof, nz) {
  const { w: nx, h: ny } = xy
  if (ny < nx * 0.752 || belly < ny * 0.29 || belly > ny * 0.62) return
  const divide = (feet[0][1] + feet[1][0]) * 0.5
  const profile = []
  let central = 0,
    spaced = 0
  for (let y = 0; y < belly; y++) {
    const end = runs(zy, 0, y, 0)
    const pair = end.length >= 2 && mid(end[0]) < nz * 0.43 && mid(end.at(-1)) > nz * 0.57
    if (pair) spaced++
    if (pair && end.length >= 3 && end.some((i) => Math.abs(mid(i) - nz * 0.5) < nz * 0.1)) central++
    profile.push({ end: pair ? [end[0], end.at(-1)] : null, side: runs(xy, 0, y, 0) })
  }
  if (spaced < belly * 0.37) return
  const sections = [],
    separation = []
  // A hanging tail can merge with a hind leg. Infer its thickness from
  // the top-down profile and track the extreme left edge toward the rump.
  let tailWidth = 0
  const foot = feet[0]
  // A bushy tail also appears as its own narrow run just above the
  // heel before it overlaps the leg. The head-on view can hide it.
  const detached = profile
    .slice(0, Math.ceil(belly * 0.7))
    .filter(
      ({ side }) =>
        side.length >= 3 &&
        side[0][0] < foot[0] * 0.63 &&
        side[0][1] < foot[0] * 1.11 &&
        len(side[0]) > nx * 0.012
    ).length
  if ((central > belly * 0.12 || detached >= Math.max(1, belly * 0.035)) && foot[0] > 0.033 * nx) {
    const estimates = []
    for (let j = 1; j < Math.min(nx * 0.073, foot[0]); j++) if (widths[j]) estimates.push(widths[j] * 2)
    tailWidth = limit(
      (estimates.sort((a, b) => a - b)[estimates.length >> 1] || nx * 0.055) * 1.1,
      nx * 0.025,
      nx * 0.114
    )
    const tail = []
    let base = -1
    for (let y = 0; y < ny * 0.84; y++) {
      const side = runs(xy, 0, y, 0)[0]
      if (!side) continue
      const [a, b] = side
      if (base < 0) {
        if (a > foot[0] * 0.63 || b - a < nx * 0.018) continue
        base = y
      }
      if (a > foot[0] + 0.045 * nx || (tail.length && a - tail.at(-1)[1] > 0.04 * nx)) break
      const width = Math.min(tailWidth, b - a)
      const taper = 0.28 + 0.72 * Math.sqrt(smooth((y - base + 1) / (0.057 * ny)))
      const end = a + width
      tail.push([ny - y - 0.5, a + width * (1 - taper), end, 0, Math.max(1, width * 0.44 * taper)])
      if (y < belly) separation[y] = Math.min(b - 0.25, a + width * 0.95)
    }
    if (tail.length > 4) {
      const q = tail.at(-1)
      tail.push([q[0] - 0.018 * ny, q[1] + 0.025 * nx, q[2] + 0.03 * nx, 0, q[4] * 0.7])
      sections.push({
        axis: 'y',
        rows: filter(tail, Math.max(1, Math.floor(ny * 0.014))).reverse(),
        blend: nx * 0.02,
      })
    } else tailWidth = 0
  }
  for (let j = 0; j < 2; j++) {
    const leg = mid(feet[j]),
      gap = ny * 0.03
    let joint = Math.round(leg)
    let score = -Infinity
    for (
      let x = Math.round(leg - 0.036 * nx);
      x <= Math.min(nx - 1, leg + (j ? 0.053 : 0.155) * nx);
      x++
    ) {
      if (!roof[x]) continue
      const value = widths[x] - 0.085 * Math.abs(x - leg - (j ? 0 : nx * 0.085))
      if (value > score) {
        score = value
        joint = x
      }
    }
    const jointTop = limit(roof[joint] || ny * 0.65, belly + 0.105 * ny, belly + 0.33 * ny)
    const peak = belly + (jointTop - belly) * 0.75
    let x0 = feet[j][0],
      x1 = feet[j][1],
      zRadius = nz * 0.059,
      zCenter = nz * 0.255
    const heel = profile
      .slice(0, Math.max(3, Math.round(ny * 0.055)))
      .flatMap((v) => (v.end ? v.end.map(len) : []))
      .sort((a, b) => b - a)
    const paw = (heel[Math.floor(heel.length * 0.18)] || 0) * 0.48
    let midX = leg
    const records = []
    for (let y = 0; y <= peak; y++) {
      const band = profile[y]
      if (band?.end && y < belly * 0.86) {
        const [l, r] = band.end
        const radius = (len(l) + len(r)) * 0.25
        if (radius < nz * 0.132) {
          zRadius = radius
          zCenter = (mid(r) - mid(l)) * 0.5
        }
      }
      const footRadius = Math.max(zRadius, Math.min(nz * 0.115, paw) * (1 - smooth(y / (ny * 0.09))))
      let candidates = band?.side.filter(
        (row) =>
          mid(row) > divide === !!j &&
          len(row) < nx * (separation[y] ? 0.335 : 0.265) &&
          Math.abs(mid(row) - midX) < nx * 0.149
      )
      if (candidates?.length) {
        if (
          !j &&
          separation[y] &&
          candidates.length > 1 &&
          candidates[0][1] < separation[y] + nx * 0.017
        )
          candidates.shift()
        const minimum = Math.max(...candidates.map(len)) * 0.24
        candidates = candidates.filter((part) => len(part) >= minimum)
        let a = candidates[0][0],
          b = candidates.at(-1)[1]
        if (!j && separation[y]) a = Math.max(a, separation[y])
        if (b - a > nx * 0.018 && b - a < nx * 0.208 && Math.abs((a + b) * 0.5 - midX) < nx * 0.072) {
          x0 = a
          x1 = b
          midX = (a + b) * 0.5
        }
      }
      const f = smooth((y - belly * 0.65) / (peak - belly * 0.65))
      const width = (x1 - x0) * 0.5
      const toe = 1 - smooth((y - ny * 0.031) / (0.057 * ny))
      const r = limit(
        Math.min(width, Math.max(width * (0.59 + 0.155 * toe), footRadius * (1.14 + 0.26 * toe))),
        nx * 0.011,
        nx * 0.068
      )
      const shift = Math.max(0, width - r) * (1 - f)
      const grow = smooth((y - belly * 0.54) / (peak - belly * 0.54))
      const cap = Math.sqrt(Math.max(0.03, 1 - smooth((y - peak + ny * 0.1) / (0.105 * ny)) ** 2))
      const cx = midX * (1 - f) + joint * f
      const radius = limit((jointTop - belly) * 0.4, nx * 0.075, nx * 0.121)
      const rx = (r * (1 - grow) + radius * grow) * cap
      const rz = (footRadius * (1 - grow) + nz * 0.205 * grow) * cap
      const cz = zCenter * (1 - grow) + nz * 0.223 * grow
      records.push([ny - y - 0.5, cx - rx, cx + rx, cz, rz, shift])
    }
    for (const sign of [1, -1]) {
      const outline = records.map(([y, a, b, c, r, shift]) => {
        const d = (j ? 1 : -1) * shift * sign
        return [y, a + d, b + d, c * sign, r]
      })
      const rows = filter(outline, Math.max(2, Math.round(0.019 * ny))).reverse()
      const bottom = rows.at(-1)
      bottom[0] = ny
      const q = rows[0]
      rows.unshift([q[0] - 1, joint - 1, joint + 1, q[3], 1])
      sections.push({ axis: 'y', rows, blend: gap })
    }
  }
  return { sections, tailWidth }
}

export function estimateAnimal(pairs, [nx, ny, nz], nose) {
  if (nx < ny * 0.9 || nx < nz * 1.15) return null
  const [xy, zy, xz] = pairs.map((q) => tidyPlane(q, 4))
  const feet = findLegs(xy),
    ends = findLegs(zy)
  if (!feet || !ends) return null
  const rear = mid(feet[0]),
    front = mid(feet[1]),
    step = Math.max(1, Math.round(nx / 180))
  if (front - rear < nx * 0.2 || front > nx * 0.89 || rear > nx * 0.52) return null
  const top = new Float32Array(nx),
    lower = new Float32Array(nx),
    widths = new Float32Array(nx)
  const centers = new Float32Array(nx)
  for (let x = 0; x < nx; x++) {
    const vertical = largest(runs(xy, 1, x, 2))
    const across = largest(runs(xz, 1, x, 3))
    if (!vertical || !across) continue
    lower[x] = vertical[0]
    top[x] = vertical[1]
    widths[x] = len(across) / 2
    centers[x] = mid(across) - nz * 0.5
  }
  let belly = 0
  for (let x = feet[0][1]; x < feet[1][0]; x++) belly = Math.max(belly, lower[x])
  if (belly < ny * 0.13 || belly > ny * 0.68) return null
  const tailCandidates = runs(xy, 0, Math.floor(belly * 0.6), 1)
  const tail = tailCandidates.find((t) => t[1] < feet[0][0] + 0.03 * nx && len(t) < 0.115 * nx)
  const tall = longSupports(xy, zy, feet, belly, widths, top, nz)
  const torso = []
  // Local peaks in both profile and plan can indicate the ears above a
  // narrower skull. Require a paired protrusion before separating them.
  const details = [],
    ears = []
  const half = Math.max(3, Math.round(nx * 0.058))
  let ear = -1,
    evidence = 0.045
  for (let x = Math.round(Math.max(front + 0.13 * nx, 0.77 * nx)); x < 0.925 * nx; x++) {
    const rise = (top[x] - 0.5 * (top[x - half] + top[x + half])) / ny
    const swell = (widths[x] - 0.5 * (widths[x - half] + widths[x + half])) / nz
    const value = swell + rise * 0.55
    if (swell > 0.024 && rise > -0.02 && value > evidence) {
      ear = x
      evidence = value
    }
  }
  // When the ears rise clear of the back, measure the space between
  // them from the two end views. Remove their silhouette from the skull
  // and form a separate, tapered loft for each ear.
  if (ear > 0) {
    let peak = ear
    for (let x = ear - half; x < Math.min(nx, ear + half); x++) if (top[x] > top[peak]) peak = x
    const cap = ny - top[peak]
    const prongs = []
    if (cap < ny * 0.039) {
      for (let k = 0; k < ny * 0.124; k++) {
        const list = runs(zy, 0, ny - 1 - k, 0)
        if (list.length < 2) {
          if (prongs.length >= 2 || k > ny * 0.039) break
          continue
        }
        const a = list[0],
          b = list.at(-1)
        if (mid(a) > nz * 0.435 || mid(b) < nz * 0.565 || b[0] - a[1] < nz * 0.085) continue
        prongs.push({ k, offset: (mid(b) - mid(a)) * 0.5, r: (len(a) + len(b)) * 0.25 })
      }
    }
    if (prongs.length >= Math.max(1, Math.floor(ny * 0.013))) {
      const end = prongs.at(-1).k + 1
      const topZ = prongs[0].offset,
        rootZ = prongs.at(-1).offset
      const z = limit((topZ + rootZ) * 0.5, nz * 0.112, nz * 0.34)
      const span = limit(end * 1.94, ny * 0.089, ny * 0.164)
      const r = limit(Math.max(...prongs.map((a) => a.r)), nz * 0.057, nz * 0.123)
      const rx = limit(r * 0.93, nx * 0.018, nx * 0.032)
      const x = peak * 0.64 + ear * 0.36
      const rows = []
      for (const [f, center, halfWidth, across] of [
        [0, 0.25, 0.13, 0.19],
        [0.12, 0.3, 0.52, 0.61],
        [0.37, 0.06, 0.78, 0.94],
        [0.64, -0.39, 0.99, 1.12],
        [0.88, -0.87, 0.94, 0.9],
        [1.17, -1.24, 0.38, 0.48],
      ]) {
        rows.push([
          cap * 0.41 + span * f,
          x + rx * (center - halfWidth),
          x + rx * (center + halfWidth),
          z * (1 - 0.21 * f),
          r * across,
        ])
      }
      ears.push({ axis: 'y', rows, mirror: true, blend: 1.15 * rx })
      details.push({
        center: [x + rx * 0.84, cap * 0.41 + span * 0.47, z * 0.942],
        radii: [rx * 0.66, span * 0.33, r * 0.76],
        blend: rx * 0.3,
        mirror: true,
        subtract: true,
      })
      const crown = ny - Math.max(cap + ny * 0.039, end * 0.98)
      for (let j = Math.max(0, peak - half * 2); j <= Math.min(nx - 1, peak + half); j++) {
        const v = 1 - smooth(Math.abs(j - peak) / (half * 1.61))
        if (top[j] > crown) top[j] -= (top[j] - crown) * v
        const w = 1 - smooth(Math.abs(j - ear) / half)
        widths[j] = Math.max(nz * 0.17, widths[j] - Math.min(evidence * nz * 0.76, widths[j] * 0.35) * w)
      }
    }
  }
  if (ear > 0 && !ears.length) {
    const prominence = limit((top[ear] - 0.5 * (top[ear - half] + top[ear + half])) / ny, 0.027, 0.105)
    const lift = limit((ny - top[ear] - ny * 0.044) * 0.07, 0, 0.012 * ny)
    const x = ear + nx * 0.002,
      y = ny - top[ear] + ny * 0.051 - lift
    const offset = limit(widths[ear] * 0.77, nz * 0.167, nz * 0.3)
    const h = ny * (prominence * 0.51 + 0.03) + lift * 0.12
    details.push({
      center: [x, y + h * 0.35, offset],
      radii: [nx * 0.021, h, nz * 0.076],
      mirror: true,
      blend: nx * 0.012,
    })
    details.push({
      center: [x + nx * 0.023, y + h * 0.25, offset],
      radii: [nx * 0.013, h * 0.65, nz * 0.054],
      mirror: true,
      subtract: true,
      blend: nx * 0.003,
    })
    for (let j = ear - half; j <= ear + half; j++) {
      const v = 1 - smooth(Math.abs(j - ear) / half)
      top[j] -= prominence * 0.64 * ny * v
      widths[j] = Math.max(nz * 0.18, widths[j] - evidence * nz * 0.82 * v)
    }
  }
  let begin = 0
  if (tall?.tailWidth) {
    begin = Math.round(tall.tailWidth * 0.87)
    for (let x = begin; x < rear + nx * 0.12; x++) {
      const run = runs(xy, 1, x, 0).at(-1)
      if (run && run[1] > belly) top[x] = run[1]
    }
  } else if (tail) {
    begin = Math.max(0, Math.round(mid(tail) + len(tail) * 0.36))
    while (begin < rear && widths[begin] < nz * 0.125) begin++
  }
  for (let x = begin; x < nx; x += step) {
    const hi = top[x]
    if (!hi || widths[x] < 1) continue
    // Bridge the underside of the trunk across the occluding limbs. Blend
    // toward the measured profile between legs and at the base of the neck.
    const rearRise = Math.max(0, (rear - x) / Math.max(1, rear - begin))
    const chestRise = smooth((x - front - nx * 0.025) / (nx * 0.115))
    const stomach = belly * 0.95 + ny * (0.19 * rearRise ** 2 + (tall ? 0.038 : 0.145) * chestRise)
    let lo = Math.max(lower[x], stomach)
    if (x > front + 0.1 * nx && !tall) lo = lower[x]

    lo = Math.min(hi - 1, lo)
    if (tall && x > front && x < nx * 0.815)
      widths[x] = Math.max(widths[x], Math.min(nz * 0.225, (hi - lo) * 0.24))
    const radius = Math.max(1, widths[x]) * Math.min(1, Math.sqrt((x - begin + 2) / (0.08 * nx)))
    torso.push([x + 0.5, ny - hi, ny - lo, centers[x] * 0.36, radius])
  }
  if (torso.length < 10) return null
  const body = filter(torso, Math.max(2, Math.round((nx * 0.017) / step)))
  // Close both ends of the loft in strictly increasing station order.
  // The top and underside often disagree on the last few pixels of a
  // snout. Extend the taper to the measured broadside tip when necessary.
  if (nose) {
    const r = limit(nose.radius * nz, ny * 0.02, ny * 0.055),
      last = body.at(-1)
    const length = nx - 0.35 * r - last[0]
    if (length > 0 && length < 0.105 * nx) {
      const y = ny * nose.target
      for (let j = 1; j <= 3; j++) {
        const f = j / 3
        body.push([
          last[0] + length * f,
          (1 - f) * last[1] + f * (y - 0.68 * r),
          (1 - f) * last[2] + f * (y + 0.85 * r),
          last[3] * (1 - f),
          last[4] * (1 - f) + r * 0.82 * f,
        ])
      }
    }
  }
  for (const atStart of [true, false]) {
    const row = atStart ? body[0] : body.at(-1)
    const avg = (row[1] + row[2]) * 0.5
    const point = [row[0] + (atStart ? -0.48 : 0.48), avg - 0.7, avg + 0.7, row[3], 1]
    if (atStart) body.unshift(point)
    else body.push(point)
  }
  const sections = [{ axis: 'x', rows: body, blend: 0 }, ...ears]
  if (tall) sections.push(...tall.sections)
  else
    for (let j = 0; j < 2; j++) {
      const rows = [],
        foot = feet[j],
        legX = mid(foot),
        otherWidth = len(feet[1 - j])
      let last = foot
      const legTop = Math.min(ny * 0.86, belly + ny * 0.36)
      const legWidth = Math.min(len(foot), otherWidth * 1.4)
      let lastZ = ends
      for (let y = 0; y < legTop; y += step) {
        const newSlice = closest(runs(xy, 0, y, Math.round(nx * 0.014)), mid(last), nx * 0.1)
        const end = splitLegs(zy, y)
        if (
          newSlice &&
          len(newSlice) < Math.max(len(foot) * 1.32, nx * 0.21) &&
          len(newSlice) > len(last) * 0.35 &&
          y < belly
        )
          last = newSlice
        if (end && y < belly) lastZ = end
        const hip = smooth((y - belly * 0.54) / Math.max(1, ny * 0.41))
        const cap = Math.sqrt(Math.max(0.015, 1 - smooth((y - legTop + ny * 0.16) / (ny * 0.16)) ** 2))
        const zMid = (mid(lastZ[1]) - mid(lastZ[0])) / 2
        let radiusZ = (len(lastZ[0]) + len(lastZ[1])) * 0.25
        const radiusX = limit(len(last) * 0.5, legWidth * 0.24, Math.max(legWidth * 0.69, ny * 0.1))
        // In a staggered stance the profile contains the silhouette of two feet
        // partially covering one another. The end views constrain their diameter.
        const offset =
          Math.min(legWidth * 0.23, Math.max(0, (radiusX - radiusZ * 1.3) * 0.88)) * (1 - hip)
        const mx = (1 - hip) * (mid(last) - offset) + hip * (legX - (j ? 1 : -1) * 0.012 * nx)
        const rx = (radiusX - offset + (legWidth * 0.557 - radiusX) * hip) * cap
        radiusZ = (radiusZ * (1 - hip) + Math.max(radiusZ, nz * 0.213) * hip) * cap
        const mz = zMid * (1 - hip) + nz * 0.226 * hip
        rows.push([ny - y - 0.5, mx - rx, mx + rx, mz, radiusZ, offset])
      }
      if (rows.length < 4) return null
      const shift = rows.map((r) => r[5]).sort((a, b) => b - a)[Math.floor(rows.length * 0.14)]
      for (const far of shift > nx * 0.015 ? [false, true] : [false]) {
        const shaped = filter(
          rows.map(([a, b, c, d, e, o]) => (far ? [a, b + 2 * o, c + 2 * o, -d, e] : [a, b, c, d, e])),
          Math.max(2, Math.floor(ny * 0.025))
        ).reverse()
        const end = shaped.at(-1)
        end[0] = ny
        const first = shaped[0],
          midX = (first[1] + first[2]) * 0.5
        shaped.unshift([first[0] - 0.5, midX - 0.7, midX + 0.7, first[3], 0.7])
        sections.push({ axis: 'y', rows: shaped, mirror: shift <= nx * 0.015, blend: ny * 0.072 })
      }
    }
  if (tail && !tall?.tailWidth) {
    let last = tail,
      rows = []
    for (let y = 0; y < ny * 0.86; y += step) {
      const interval = closest(runs(xy, 0, y), mid(last), nx * 0.07)
      if (!interval || len(interval) > nx * 0.135) {
        if (rows.length) break
        continue
      }
      last = interval
      rows.push([ny - y - 0.5, interval[0], interval[1], 0, Math.max(1, len(interval) * 0.47)])
    }
    if (rows.length > 2) {
      // Follow the rump until the tail is embedded in it. A straight
      // extension ending just outside the rump produces a visible ledge.
      const e = rows.at(-1)
      const base = ny - e[0] - 0.5
      const attach = limit((rear - e[1]) * 0.6, ny * 0.095, ny * 0.205)
      for (let j = 1; j <= 6; j++) {
        const f = j / 6
        const support = runs(xy, 0, Math.min(Math.floor(ny - 1), Math.round(base + attach * f)), 0)[0]
        const start = Math.max(e[1] + f * f * (rear - e[1]) * 0.89, support?.[0] ?? e[1])
        const end = Math.max(start + e[4] * 1.52, e[2] + f * (rear - e[2]) * 0.97)
        rows.push([e[0] - attach * f, start, end, 0, e[4] * (1 + 0.52 * f)])
      }
      sections.push({ axis: 'y', rows: filter(rows, 1).reverse(), blend: ny * 0.038 })
    }
  }
  const headStart = front + (nx - front) * 0.67
  const zones = [
    {
      box: [0, nx, ny - belly * 0.78, ny * 0.914, 0, nz],
      fade: ny * 0.07,
      mix: [1, 1, 0.8, 1, 0, 0.04, 0.025],
    },
    { box: [0, nx, ny * 0.982, ny, 0, nz], fade: ny * 0.025, mix: [0.7, 0.7, 1, 1, 0.2, 5] },
    {
      box: [0, nx, ny - belly * 0.9, ny * 0.92, 0, nz * 0.18],
      fade: nz * 0.09,
      mix: [1, 1, 0.12, 0.12, 0.2, 1, 0.14],
    },
    {
      box: [headStart, nx, 0, ny * 0.86, 0, nz * 0.205],
      fade: ny * 0.08,
      mix: [0.25, 0.25, 0, 12, 0.08, 0.03],
    },
  ]
  if (tall) {
    zones.push({
      box: [0, nx * 0.15, ny * 0.345, ny, 0, nz * 0.24],
      fade: ny * 0.036,
      mix: [1, 1, 0.65, 0.05, 0.06, 0.04, 0.074],
    })
    zones.push({
      box: [0, nx * 0.8, ny * 0.55, ny * 0.978, 0, nz],
      fade: ny * 0.023,
      mix: [1, 1, 0.57, 0.84, 0.015, 0.03, 0.021],
    })
  }
  if (nose) {
    const h = ny * nose.target
    const r = limit(nose.radius * nz, ny * 0.02, ny * 0.055)
    const shift = nose.y - nose.target
    const off = nose.x - 0.5
    // Keep the texture registration local to the head. Align the central
    // head-on view to the two observable broadside snout tips.
    zones.push({
      box: [nx * 0.84, nx, 0, Math.min(ny, h + ny * 0.105), 0, nz * 0.26],
      fade: ny * 0.095,
      adjust: [3, 1, 1, off, shift],
    })
    zones.push({
      box: [nx * 0.9, nx, h - 0.155 * ny, h + 0.078 * ny, 0, r * 1.39],
      fade: r * 0.92,
      mix: [0.12, 0.12, 0, 4, 0.06, 0.05],
    })
    // The neck directly behind a protruding head has very little usable
    // head-on coverage. Favor each corresponding flank to avoid projecting
    // the outline of the face twice around the collar.
    zones.push({
      box: [nx * 0.62, nx * 0.785, h - 0.09 * ny, h + 0.04 * ny, nz * 0.18, nz * 0.49],
      fade: nx * 0.06,
      mix: [1, 1, 1, 0.39, 0.48, 0.28, 0.014],
    })
    zones.push({
      box: [nx * 0.72, nx * 0.855, h + 0.036 * ny, h + 0.095 * ny, nz * 0.12, nz * 0.33],
      fade: ny * 0.05,
      mix: [1.4, 1.4, 0.2, 0.55, 0.04, 0.03, 0.01],
    })
    zones.push({
      box: [nx * 0.818, nx * 0.92, 0, h - 0.14 * ny, 0.135 * nz, 0.4 * nz],
      fade: r * 1.45,
      mix: [2.5, 2.5, 1, 1, 0.21, 0.02, 0.03],
    })
    // A thin muzzle gets the width actually seen by the head-on camera.
    for (const row of body)
      if (row[0] > 0.89 * nx) {
        const f = smooth((row[0] - 0.89 * nx) / (0.083 * nx))
        row[3] *= 1 - f
        if (row[0] < nx * 0.982) row[4] = Math.max(row[4], r * f * 1.06)
      }
    details.push({
      center: [nx - 0.65 * r, h, 0],
      radii: [r * 0.68, r * 0.73, r * 0.95],
      blend: r * 0.29,
    })
  }
  return { frame: [0, 0, nx, ny, nz], sections, zones, details, estimated: true, nose }
}
