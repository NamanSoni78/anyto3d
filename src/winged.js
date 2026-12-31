// Separate overlapping fans and a central upright figure. When both plan
// views show the same sweep at different depths, don't intersect them away.
function runs(p, row, vertical = false) {
  const list = [],
    length = vertical ? p.h : p.w,
    step = vertical ? p.w : 1,
    start = vertical ? row : row * p.w
  for (let k = 0; k < length; k++) {
    if (p.data[start + k * step] <= 0) continue
    const l = k
    while (k + 1 < length && p.data[start + (k + 1) * step] > 0) k++
    const r = (k - l + 1) * 0.5
    list.push({ l, h: k, c: (k + l) * 0.5, r })
  }
  return list
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
const median = (a) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]
export function wingField(pairs, planes, [w, h, d], photos, boxes) {
  const detail = [0, 1].map((i) => relief(photos[i], boxes[i], w, h, i))
  const mid = (w - 1) * 0.5
  const front = pairs[0],
    side = pairs[1]
  const top = { ...planes[4], data: planes[4].sdf },
    bottom = { ...planes[5], data: planes[5].sdf }
  const trunk = []
  for (let y = Math.floor(h * 0.12); y < Math.floor(h * 0.5); y++) {
    const core = runs(front, y).find((r) => r.l <= mid && r.h >= mid)
    if (core) trunk.push(core.r)
  }
  const radius = clamp(median(trunk) || w * 0.17, w * 0.07, w * 0.28)
  const plan = Array.from({ length: w }, (_, x) => {
    const longest = (p) => runs(p, x, true).sort((a, b) => b.r - a.r)[0]
    const a = longest(top),
      b = longest(bottom)
    if (!a && !b) return null
    const t = a || b,
      u = b || a
    // Over an entire height the plan includes the sweep as well as thickness.
    // Fit a shallow foil inside that envelope, tapering at its free edges.
    return {
      c: t.c + clamp(u.c - t.c, -d * 0.13, d * 0.13) * 0.42,
      r: Math.min(t.r * 0.76 + u.r * 0.24, d * 0.22),
    }
  })
  const rows = []
  for (let y = 0; y < h; y++) {
    const face = runs(front, y),
      profile = runs(side, y)
    const core = face.find((r) => r.l <= mid && r.h >= mid)
    const outer = y > h * 0.36 && face.some((v) => Math.abs(v.c - mid) + v.r > radius * 1.42)
    const split = outer && profile.length > 1 && profile[0].c < d * 0.46
    const neck = core && face.length > 1
    const rear = profile[0],
      near = profile.filter((r) => !split || r !== rear).sort((a, b) => b.r - a.r)[0]
    let body = null
    if (core && near && (!outer || near.h > d * 0.46)) {
      const rx = Math.min(core.r, outer ? radius * 1.1 : core.r)
      const cx = outer ? mid : core.c
      const rz = outer ? Math.min(near.r, rx * (neck ? 1.31 : 1.06)) : near.r
      const cz = near.h + 0.5 - rz
      body = { cx, rx, cz, rz }
    }
    const extent = face.reduce((a, v) => Math.max(a, Math.abs(v.c - mid) + v.r), 0)
    const separate =
      core && face.length >= 3 && core.r < radius * 0.92 ? Math.max(mid - core.l, core.h - mid) + 1.2 : 0
    rows.push({ body, rear, split, extent, separate })
  }
  // A chin can appear as a separate, tiny last interval for one scanline.
  // Filter local jumps in the central profile to keep the neck attached.
  const raw = rows.map((r) => r.body)
  for (let i = 1; i < h - 1; i++) {
    const v = raw[i],
      a = raw[i - 1],
      b = raw[i + 1]
    if (!v || !a || !b) continue
    const clean = { ...v }
    for (const key of ['cx', 'cz', 'rx', 'rz']) {
      const value = median([a[key], v[key], b[key]])
      clean[key] = 0.68 * value + 0.16 * (a[key] + b[key])
    }
    rows[i].body = clean
  }
  return (x, y, z) => {
    const { body, rear, split, extent, separate } = rows[y]
    const xy = x + y * w
    if (!rear || front.data[xy] < -1.5) return -2
    let solid = -2
    if (body) {
      const { cx, rx, cz, rz } = body
      solid = (1 - Math.hypot((x - cx) / rx, (z - cz) / rz)) * Math.min(rx, rz)
    }
    const dist = Math.abs(x - mid)
    const fan = plan[x]
    if (fan && y > h * 0.43 && extent > radius * 1.08 && dist > radius * 0.23) {
      const root = clamp((radius * 1.62 - dist) / radius, 0, 1)
      const center = split ? rear.c : rear.l - 0.5 + Math.min(rear.r, d * 0.165)
      const c = fan.c * (1 - root) + center * root
      const taper = clamp(front.data[xy] / (d * 0.13), 0.06, 1)
      const r = Math.max(
        1.05,
        Math.min(fan.r, d * (0.125 + 0.062 * root)) * (0.53 + 0.47 * Math.sqrt(taper))
      )
      const inner = separate || radius * (0.4 + 0.58 * clamp((y / h - 0.74) / 0.065, 0, 1))
      const wing = Math.min(
        dist - inner,
        r - Math.abs(z - c),
        side.data[z + y * d] + 1,
        extent - radius * 1.08,
        (y - h * 0.43) * 0.9
      )
      solid = Math.max(solid, wing)
    }
    const elevation = (body && dist < body.rx ? body.cz : fan?.c) ?? d * 0.5
    const emboss = detail[z < elevation ? 1 : 0][xy] * clamp((front.data[xy] - 1) / 3, 0, 1)
    return Math.min(front.data[xy], solid + emboss)
  }
}
// A bounded high-pass of the two elevations adds shallow grooves to
// otherwise smooth bronze and stone. Keep edges and flat lighting neutral.
function relief(photo, box, w, h, back) {
  const value = new Float32Array(w * h)
  const sample = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w,
        v = 1 - (y + 0.5) / h
      const k =
        box.x + Math.floor((back ? 1 - u : u) * box.w) + (box.y + Math.floor(v * box.h)) * photo.w
      const i = k * 4
      sample[x + y * w] = photo.mask[k]
        ? (photo.rgba[i] + 2 * photo.rgba[i + 1] + photo.rgba[i + 2]) * 0.25
        : -1
    }
  const radius = Math.max(2, Math.round(h * 0.022))
  for (let k = 0; k < sample.length; k++) {
    if (sample[k] < 0) continue
    let a = 0,
      b = 0,
      c = 0,
      count = 0
    const x = k % w,
      y = Math.floor(k / w)
    for (let j = Math.max(-radius, -y); j <= Math.min(radius, h - 1 - y); j++)
      for (let i = Math.max(-radius, -x); i <= Math.min(radius, w - 1 - x); i++) {
        const v = sample[k + i + j * w]
        if (v < 0) continue
        c += v
        count++
        if (i * i + j * j <= 2) {
          a += v
          b++
        }
      }
    value[k] = clamp((a / b - c / count) / 48, -1, 1) * h * 0.004
  }
  return value
}
