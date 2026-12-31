// Locate a high-contrast muzzle near the centerline of a head-on view. This
// estimate is used only on a standing animal with a clear, right-facing nose.
// The objective includes center-surround contrast and bilateral agreement.
export function muzzleHeight(photos, boxes) {
  function tip(p, b, reverse) {
    let y0 = b.h,
      y1 = -1,
      total = 0,
      weight = 0
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < Math.ceil(b.w * 0.015); x++) {
        if (!p.mask[b.x + (reverse ? x : b.w - x - 1) + (y + b.y) * p.w]) continue
        const a = 1 / (2 + x)
        y0 = Math.min(y, y0)
        y1 = Math.max(y, y1)
        total += a * (y + 0.5)
        weight += a
      }
    return y1 - y0 < b.h * 0.135 && weight ? total / (weight * b.h) : 0
  }
  const a = tip(photos[0], boxes[0], false),
    b = tip(photos[1], boxes[1], true)
  if (!a || !b || Math.abs(a - b) > 0.065) return
  const target = (a + b) * 0.5
  if (target < 0.065 || target > 0.65) return
  return target
}
export function landmarks(photos, boxes, target = muzzleHeight(photos, boxes)) {
  if (!target) return
  const p = photos[3],
    box = boxes[3],
    aspect = box.w / box.h
  const gray = (u, v) => {
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return -1
    const i = box.x + Math.floor(u * box.w) + (box.y + Math.floor(v * box.h)) * p.w
    if (!p.mask[i]) return -1
    return p.rgba[4 * i] * 0.36 + p.rgba[4 * i + 1] * 0.49 + p.rgba[4 * i + 2] * 0.15
  }
  const points = []
  for (let j = -6; j <= 6; j++)
    for (let k = -6; k <= 6; k++) {
      const distance = Math.hypot(k, j) / 4
      if (distance < 0.87 || (distance > 1.09 && distance < 1.57))
        points.push([k / 4, j / 4, distance < 1])
    }
  let best = 0,
    landmark
  for (let iy = -28; iy <= 28; iy++)
    for (let ix = -8; ix <= 8; ix++) {
      const x = 0.5 + ix * 0.005,
        y = target + iy * 0.004
      for (const radius of [0.036, 0.05, 0.069, 0.088]) {
        let center = 0,
          around = 0,
          inner = 0,
          outer = 0
        for (const [i, j, inside] of points) {
          const v = gray(x + i * radius, y + j * radius * aspect * 0.8)
          if (v < 0) continue
          if (inside) {
            center += v
            inner++
          } else {
            around += v
            outer++
          }
        }
        if (inner + outer < points.length * 0.92) continue
        const contrast = around / outer - center / inner
        const quality = contrast - Math.abs(iy) * 0.93 - Math.abs(ix) * 1.3
        if (quality > best && contrast > 26) {
          best = quality
          landmark = { x, y, target, radius, contrast }
        }
      }
    }
  if (best < 34 || landmark.radius < 0.043 || Math.abs(landmark.x - 0.5) > 0.03) return
  const { x, y, radius: r, contrast } = landmark
  // A dark nose is often connected to a much narrower lip line. Refine
  // its position using the area around it, emphasizing the widest rows.
  let weight = 0,
    sx = 0,
    sy = 0
  for (let j = -14; j <= 14; j++) {
    let w = 0,
      centroid = 0
    for (let k = -12; k <= 12; k++) {
      const u = x + (k * r) / 12,
        v = y + (j * r * aspect) / 12
      const L = gray(u, v)
      if (L < 0) continue
      const a = Math.max(0, 110 - L)
      w += a
      centroid += a * u
    }
    weight += w * w
    sx += w * centroid
    sy += w * w * (y + (j * r * aspect) / 12)
  }
  if (!weight) return
  return { x: sx / weight, y: sy / weight, target, radius: r, contrast }
}
