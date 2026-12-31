import { recommend } from './recognize.js'
import { eyes } from './eyes.js'
import { landmarks, muzzleHeight } from './muzzle.js'
import { bounds, views } from './images.js'
// With an orthographic camera, opposite views have mirrored footprints.
// Adjacent cameras also share a border curve. Sample colors just inside
// the silhouette on that curve to break some front/back ambiguities.
const side = 40
const axis = [3, -3, -1, 1, 2, -2]
function describe(photo) {
  const b = bounds(photo),
    mask = new Uint8Array(side * side)
  const rgb = new Uint8Array(side * side * 3)
  for (let y = 0, j = 0; y < side; y++)
    for (let x = 0; x < side; x++, j++) {
      const k =
        b.x +
        Math.floor((b.w * (x + 0.5)) / side) +
        (b.y + Math.floor((b.h * (y + 0.5)) / side)) * photo.w
      mask[j] = photo.mask[k]
      for (let c = 0; c < 3; c++) rgb[3 * j + c] = photo.rgba[4 * k + c]
    }
  const borders = []
  for (let e = 0; e < 4; e++) {
    borders.push(
      Array.from({ length: side }, (_, t) => {
        let n = 0,
          r = 0,
          g = 0,
          b = 0
        for (let j = 0; j < side && n < 3; j++) {
          const d = e % 2 ? side - 1 - j : j
          const k = e < 2 ? d + side * t : t + side * d
          if (!mask[k]) continue
          n++
          r += rgb[k * 3]
          g += rgb[k * 3 + 1]
          b += rgb[k * 3 + 2]
        }
        return n ? [r / n, g / n, b / n] : null
      })
    )
  }
  return { mask, borders, box: b, aspect: Math.log(b.w / b.h) }
}
function border(item, view, adjacent) {
  const [, u, v] = views[view],
    dir = axis[adjacent]
  const alongU = Math.abs(u) === Math.abs(dir)
  const edge = (alongU ? 0 : 2) + Number((alongU ? u : v) === dir)
  const line = item.borders[edge]
  return (alongU ? v : u) > 0 ? line : line.slice().reverse()
}
function agreement(a, b, i, j) {
  if (i >> 1 === j >> 1) {
    let both = 0,
      total = 0
    for (let y = 0, k = 0; y < side; y++)
      for (let x = 0; x < side; x++, k++) {
        const p = a.mask[k],
          q = b.mask[i >= 4 ? x + (side - 1 - y) * side : side - 1 - x + y * side]
        both += p & q
        total += p | q
      }
    return 2 * (1 - both / Math.max(1, total)) + 0.92 * Math.abs(a.aspect - b.aspect)
  }
  const x = border(a, i, j),
    y = border(b, j, i)
  let error = 0,
    n = 0
  for (let t = 0; t < side; t++) {
    if (!x[t] || !y[t]) continue
    for (let c = 0; c < 3; c++) error += Math.min(100, Math.abs(x[t][c] - y[t][c]))
    n++
  }
  return n ? error / (n * 600) : 0.25
}
export function suggest(list, fixed = new Set()) {
  const data = list.map(describe)
  const order = [],
    cache = new Map()
  let best = Infinity,
    winner
  function fill(score, used) {
    const i = order.length
    if (score >= best) return
    if (i === 6) {
      const r = order.map((k) => data[k].aspect)
      score += 0.65 * Math.abs(r[0] + r[1] - r[2] - r[3] - r[4] - r[5])
      if (score < best) {
        best = score
        winner = order.slice()
      }
      return
    }
    for (let a = 0; a < 6; a++) {
      if (used & (1 << a)) continue
      if ((fixed.has(i) || fixed.has(a)) && a !== i) continue
      let value = score + (a === i ? 0 : 0.0001)
      for (let j = 0; j < i; j++) {
        const b = order[j],
          key = ((a * 6 + b) * 6 + i) * 6 + j
        if (!cache.has(key)) cache.set(key, agreement(data[a], data[b], i, j))
        value += cache.get(key)
      }
      order.push(a)
      fill(value, used | (1 << a))
      order.pop()
    }
  }
  fill(0, 0)
  const result = winner.map((i) => list[i])
  if (!fixed.has(2) && !fixed.has(3) && recommend(result) === 'wildlife') {
    const boxes = winner.map((i) => data[i].box)
    const tip = muzzleHeight(result, boxes)
    const score = (p, b) => (tip ? eyes(p, b, landmarks(p, b, tip), tip)?.best.score || 0 : 0)
    const swap = (a) => [a[0], a[1], a[3], a[2], a[4], a[5]]
    if (score(swap(result), swap(boxes)) > Math.max(85, score(result, boxes) + 8)) return swap(result)
  }
  return result
}
// A complicated background can dominate a plain color key. Show the
// mask review first so an opaque photograph can be isolated before meshing.
export function needsReview({ w, h, rgba, mask, surface }) {
  if (surface) return false
  let hits = 0,
    n = 0
  for (let t = 0; t < 100; t++) {
    const x = Math.floor((t * w) / 100),
      y = Math.floor((t * h) / 100)
    for (const i of [x, x + (h - 1) * w, w * y, w * y + w - 1]) {
      if (rgba[i * 4 + 3] < 128) return false
      hits += mask[i]
      n++
    }
  }
  return hits / n > 0.2
}
