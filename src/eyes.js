// Locate a matched pair of small dark eyelid contours around a pupil.
// A single isolated contrast peak may be a stripe or a tuft of fur. Check
// both sides of the head, scale and location, then confirm in profile.
function sampler(photo, b, reverse) {
  const { w, rgba, mask } = photo
  const lum = new Uint8Array(w * photo.h)
  for (let y = b.y; y < b.y + b.h * 0.65; y++)
    for (let x = b.x; x < b.x + b.w; x++) {
      const k = x + w * y
      if (mask[k])
        lum[k] = 1 + (((rgba[k * 4] * 3 + rgba[k * 4 + 1] * 5 + rgba[k * 4 + 2] * 2) * 0.0996) | 0)
    }
  return (u, v) => {
    if (u < 0 || u > 1 || v < 0 || v > 0.65) return 0
    const x = b.x + (reverse ? 1 - u : u) * b.w - 0.5,
      y = b.y + v * b.h - 0.5
    const i = Math.floor(x) + Math.floor(y) * w,
      dx = x - Math.floor(x),
      dy = y - Math.floor(y)
    if (!lum[i] || !lum[i + 1] || !lum[i + w] || !lum[i + w + 1]) return 0
    return (
      (lum[i] * (1 - dx) + lum[i + 1] * dx) * (1 - dy) +
      (lum[i + w] * (1 - dx) + lum[i + 1 + w] * dx) * dy
    )
  }
}
const directions = Array.from({ length: 14 }, (_, i) => [
  Math.cos((i * Math.PI) / 7) * 1.16,
  Math.sin((i * Math.PI) / 7) * 0.88,
])
function evaluate(read, u, v, rx, ry) {
  const mid = read(u, v)
  if (!mid || mid > 187) return -200
  let light = 0,
    rim = 0,
    agreement = 0,
    sharp = 0,
    count = 0,
    hue = 0
  for (const [dx, dy] of directions) {
    const x = dx * rx,
      y = dy * ry
    const core = read(u + x * 0.51, v + y * 0.51)
    const a = read(u + x * 0.84, v + y * 0.84),
      b = read(u + x * 1.1, v + y * 1.1)
    const edge = read(u + x * 1.46, v + y * 1.46),
      outside = read(u + x * 1.96, v + y * 1.96)
    if (!outside || !edge || !a || !b || !core) continue
    const dark = Math.min(a, b)
    const strength = 0.42 * edge + 0.58 * outside - dark
    light += strength
    rim += dark
    sharp += Math.min(60, core - dark) * 0.72 + Math.min(80, core - mid) * 0.28
    if (strength > 16) agreement++
    if (core - dark > 12) hue++
    count++
  }
  if (count < 12 || agreement < 5) return -150
  return (light * 0.86 + sharp * 1.08 - rim * 0.38) / count + 2.45 * agreement + hue * 1.9
}
function bestInView(read, b, x, y, scale, width, height) {
  const ratio = b.h / b.w
  let best = null
  for (const factor of [0.76, 1, 1.23]) {
    const r = scale * factor
    const step = Math.max(0.00135, 0.192 * r)
    const sx = Math.ceil(width / (step * ratio)),
      sy = Math.ceil(height / step)
    for (let i = -sx; i <= sx; i++)
      for (let j = -sy; j <= sy; j++) {
        const u = x + i * step * ratio,
          v = y + j * step
        const score =
          evaluate(read, u, v, r * ratio, r) -
          (20 * Math.abs(u - x)) / width -
          (14 * Math.abs(y - v)) / height -
          20 * Math.abs(factor - 1)
        if (!best || score > best.score) best = { x: u, y: v, r, score }
      }
  }
  return best
}
export function eyes(photos, boxes, nose, tip) {
  const b = boxes[3],
    face = sampler(photos[3], b, false)
  const ratio = b.h / b.w
  const anchor = nose?.y || tip
  if (!anchor || anchor < 0.115 || anchor > 0.57) return
  const center = nose?.x ?? 0.5
  const spacing = nose ? nose.radius * 1.56 : 0.128
  const up = Math.min(0.104, 0.42 * anchor)
  let best
  for (const r of [0.0069, 0.0088, 0.0111, 0.0138, 0.0165, 0.0203]) {
    const step = Math.max(0.002, r * 0.275)
    for (let y = Math.max(0.055, anchor - up - 0.066); y < anchor - up + 0.06; y += step) {
      for (
        let space = Math.max(0.055, spacing - 0.073);
        space < Math.min(0.23, spacing + 0.086);
        space += step * ratio
      ) {
        const a = evaluate(face, center - space, y, r * ratio, r)
        if (a < 15) continue
        const d = evaluate(face, center + space, y, r * ratio, r)
        if (d < 15) continue
        const score =
          Math.min(a, d) * 0.63 +
          Math.max(a, d) * 0.37 -
          240 * Math.abs(spacing - space) -
          304 * Math.abs(y - anchor + up)
        if (!best || score > best.score) best = { score, r, y, space }
      }
    }
  }
  if (!best) return
  const { space, r, y } = best
  const left = bestInView(face, b, center - space, y, r, 0.025, 0.012)
  const right = bestInView(face, b, center + space, y, r, 0.025, 0.012)
  const height = (left.y + right.y) * 0.5
  const sy = height + (nose ? tip - nose.y : 0)
  const side = photos
    .slice(0, 2)
    .map((p, i) => bestInView(sampler(p, boxes[i], !!i), boxes[i], 0.903, sy, r, 0.071, 0.048))
  if (
    best.score < 66 ||
    Math.min(left.score, right.score) < 73 ||
    Math.min(...side.map((s) => s.score)) < 50
  )
    return
  if (
    Math.abs(left.y - right.y) > 0.012 ||
    Math.abs(side[0].x - side[1].x) > 0.03 ||
    Math.abs(side[0].y - side[1].y) > 0.02
  )
    return
  return { best, left, right, side }
}

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
// Use the intersection with the transverse skull surface. An apparent
// difference of a few pixels is enough to project two eyes on one cheek.
export function fitEyes(g, [nx, ny, nz], marks, tip) {
  if (!marks) return
  const { left, right, side } = marks
  const x = (side[0].x + side[1].x) * nx * 0.5,
    y = (side[0].y + side[1].y) * ny * 0.5,
    z = (right.x - left.x) * 0.5 * nz
  const radius = (left.r + right.r) * 0.5 * ny
  const rows = g.sections[0].rows
  let at = 0
  for (let i = 0; i < rows.length - 1; i++) {
    const [a, l, h, , r] = rows[i],
      [b, ll, hh, , rr] = rows[i + 1]
    if (b < x - 0.043 * nx || a > x + 0.06 * nx) continue
    for (let f = 0; f <= 1; f += 0.2) {
      const low = l * (1 - f) + ll * f,
        high = h * (1 - f) + hh * f
      const vertical = (2 * y - low - high) / Math.max(0.001, high - low)
      const horizontal = z / Math.max(0.01, r * (1 - f) + rr * f)
      if (vertical * vertical + horizontal * horizontal < 1) at = a * (1 - f) + b * f
    }
  }
  if (Math.abs(at - x) > 0.05 * nx || at < 0.77 * nx || z < nz * 0.05 || radius < 0.35) return
  g.eyes = { x: at, y, z, radius, side, face: [left, right] }
  const snout = nx - at
  // A short, broad muzzle may have a pale nose that fails the dark nose test.
  // Constrain the two upper lip pads and jaw to the measured side silhouette.
  if (!g.nose && tip && snout < z * 2.34 && snout > 0.78 * z && tip * ny > y + radius * 2.5) {
    const h = tip * ny
    const bottom = Math.max(...rows.filter((row) => row[0] > at).map((row) => row[2]))
    const thickness = bottom - h
    if (thickness > z * 0.55 && thickness < z * 2.05) {
      const pad = Math.min(z * 0.66, thickness * 0.64)
      g.details.push({
        center: [nx - snout * 0.68, h + thickness * 0.21, z * 0.61],
        radii: [0.52 * snout, pad * 0.98, pad],
        mirror: true,
        blend: pad * 0.66,
      })
      g.details.push({
        center: [nx - snout * 0.38, h - 0.52 * radius, 0],
        radii: [0.37 * snout, z * 0.41, z * 0.49],
        blend: radius,
      })
      g.details.push({
        center: [nx - snout * 0.64, h + thickness * 0.72, 0],
        radii: [0.45 * snout, 0.27 * thickness, z * 0.88],
        blend: radius * 1.7,
      })
    }
  }
  if (radius < 1.23) return
  // Measured brow and orbital cup. Keep the profile continuous behind the iris.
  const r = radius
  g.details.push({
    mirror: true,
    center: [at - r * 2.45, y - r * 1.31, z - r * 0.63],
    radii: [1.89 * r, 1.21 * r, 2.46 * r],
    blend: r * 2.23,
  })
  g.details.push({
    mirror: true,
    center: [at + r * 0.79, y, z + r * 0.43],
    radii: [1.59 * r, 1.3 * r, 1.6 * r],
    blend: r * 0.46,
    subtract: true,
  })
  g.details.push({
    mirror: true,
    center: [at - r * 0.9, y, z - r * 0.42],
    radii: [1.21 * r, 1.18 * r, 1.29 * r],
    blend: r * 0.38,
  })
}
// Correspondence constraints for one head-on camera and two opposing
// profiles. Anchor each eye locally, feather back to normal projection
// outside the orbit and suppress images wrapping around the far cheek.
export function alignFace(e, c, [nx, ny, nz], coords, i, priority) {
  const x = c[0] * nx,
    y = (1 - c[1]) * ny,
    z = Math.abs(c[2] - 0.5) * nz
  const r = e.radius
  const dx = x - e.x,
    dy = y - e.y,
    dz = z - e.z
  if (Math.abs(dy) > 9 * r || Math.abs(dx) > 11 * r || Math.abs(dz) > 9 * r) return
  const side = c[2] > 0.5 ? 0 : 1,
    sign = side ? -1 : 1
  const d = Math.sqrt((dx / (r * 1.35)) ** 2 + (dy / r) ** 2 + (dz / (r * 1.1)) ** 2)
  const fade = 1 - smooth((d - 2) / 5.5)
  if (!fade) return
  const mark = e.face[side],
    profile = e.side[side]
  const q = i + side * 2
  coords[q] += (side ? 1 - profile.x - dx / nx - coords[q] : profile.x + dx / nx - coords[q]) * fade
  coords[q + 1] += (profile.y + dy / ny - coords[q + 1]) * fade
  coords[i + 6] += (mark.x - (sign * dz) / nz - coords[i + 6]) * fade
  coords[i + 7] += (mark.y + dy / ny - coords[i + 7]) * fade
  const core = 1 - smooth((d - 1.6) / 2.05)
  priority[3] += core * 16
}
