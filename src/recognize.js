import { bounds } from './images.js'

// Conservative preset suggestion, evaluated on actual silhouettes. The user
// can always switch back to Auto or another reconstruction mode before export.
function mask(photo, b, x, y) {
  const i = b.x + Math.min(b.w - 1, Math.max(0, Math.floor(b.w * x)))
  const j = b.y + Math.min(b.h - 1, Math.max(0, Math.floor(b.h * y)))
  return photo.mask[i + j * photo.w]
}
function groups(p, b, y) {
  let start = -1,
    groups = []
  for (let i = 0; i <= 120; i++) {
    if (i < 120 && mask(p, b, (i + 0.5) / 120, y)) {
      if (start < 0) start = i
    } else if (start >= 0) {
      if (i - start > 3) groups.push([start / 120, i / 120])
      start = -1
    }
  }
  return groups
}
function supports(p, b) {
  let hits = 0,
    far = 0
  for (const v of [0.91, 0.865, 0.8, 0.75, 0.7]) {
    const rows = groups(p, b, v).filter(([a, b]) => b - a > 0.05 && b - a < 0.49)
    if (rows.length < 2) continue
    const gap = rows.at(-1)[0] - rows[0][1]
    if (gap < 0.04) continue
    hits++
    far += (rows.at(-1)[1] + rows.at(-1)[0]) / 2
  }
  return hits >= 3 ? far / hits : 0
}
export function recommend(list) {
  if (list.length !== 6 || list.some((p) => !p || p.surface)) return 'auto'
  if (list.some((p) => p.anatomy)) return 'wildlife'
  let boxes
  try {
    boxes = list.map(bounds)
  } catch {
    return 'auto'
  }
  const [face, back, left, right, top, bottom] = boxes
  const aspect = face.w / face.h
  const fill = (b) => b.count / (b.w * b.h)
  const band = (i, v) => groups(list[i], boxes[i], v)
  const width = (i, v) => band(i, v).reduce((a, [l, r]) => a + r - l, 0)
  // A tapered horizontal subject with a compact, rounded end and
  // continuous plan. Avoid crossing tools, arches and broad flat bases.
  if (
    aspect > 2.15 &&
    aspect < 5 &&
    left.w / left.h > 0.7 &&
    left.w / left.h < 1.55 &&
    boxes.every((b) => fill(b) > 0.62 && fill(b) < 0.89) &&
    [0, 1, 4, 5].every(
      (i) => [0.36, 0.46, 0.56, 0.66].every((y) => band(i, y).length === 1) && width(i, 0.5) > 0.72
    ) &&
    [2, 3].every((i) => width(i, 0.48) > 0.88 && width(i, 0.1) < 0.86 && width(i, 0.9) < 0.86)
  )
    return 'organic'
  // Upright block avatar with square head, narrower feet and a cross in plan.
  if (
    aspect > 0.4 &&
    aspect < 0.54 &&
    Math.abs(left.w / left.h - 0.25) < 0.03 &&
    width(0, 0.4) > 0.96 &&
    width(0, 0.12) < 0.61 &&
    width(0, 0.82) < 0.61 &&
    width(2, 0.12) > 0.97 &&
    Math.abs(width(2, 0.7) - 0.5) < 0.04 &&
    width(4, 0.5) > 0.96 &&
    width(4, 0.1) < 0.61
  )
    return 'blocks'
  // An upright figure with a central head and two raised peripheral fans.
  if (
    aspect > 0.42 &&
    aspect < 1.85 &&
    width(0, 0.76) < 0.61 &&
    width(1, 0.76) < 0.61 &&
    top.w / top.h > 1.25 &&
    [0.095, 0.12, 0.15, 0.18, 0.21].filter((v) =>
      [0, 1].every((i) => {
        const row = band(i, v)
        return (
          row.length >= 3 &&
          row[0][0] < 0.19 &&
          row.at(-1)[1] > 0.81 &&
          row.some(([l, r]) => l < 0.5 && r > 0.5)
        )
      })
    ).length >= 2
  )
    return 'winged'
  // Broad rectilinear plan with either flaring eaves or repeated arches.
  if (
    aspect > 0.77 &&
    Math.min(fill(top), fill(bottom)) > 0.84 &&
    Math.min(fill(left), fill(right)) > 0.66
  ) {
    const piers = [0.78, 0.87, 0.94].every((y) => band(0, y).length >= 3 && band(1, y).length >= 3)
    const eaves = [0, 1].every(
      (i) =>
        width(i, 0.08) < 0.8 &&
        width(i, 0.78) > 0.69 &&
        Math.max(...[0.18, 0.23, 0.27, 0.32, 0.36, 0.42].map((y) => width(i, y))) >
          width(i, 0.78) + 0.055
    )
    if (piers || eaves) return 'building'
  }
  if (
    aspect < 0.91 ||
    aspect > 2.32 ||
    Math.abs(Math.log((aspect * back.h) / back.w)) > 0.2 ||
    Math.abs(Math.log(((top.w / top.h) * bottom.h) / bottom.w)) > 0.3 ||
    Math.max(left.w / left.h, right.w / right.h) > 1.2
  )
    return 'auto'
  const legs = supports(list[0], face)
  if (!legs || legs > 0.85 || (!supports(list[2], left) && !supports(list[3], right))) return 'auto'
  // A long free end above the legs, taper in plan view, and an open underside.
  let head = 0,
    rear = 0,
    span = 0
  for (let i = 0; i < 40; i++) {
    const y = (i + 0.5) / 40
    if (y > 0.68 && mask(list[0], face, 0.924, y)) return 'auto'
    head += mask(list[0], face, 0.92, y)
    rear += mask(list[0], face, 0.155, y)
    span += mask(list[4], top, 0.94, y)
  }
  return head > 2 && head < 22 && rear > 4 && span < 28 ? 'wildlife' : 'auto'
}
