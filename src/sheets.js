// The six panels need not be pixel-perfect squares. Search for the least
// occupied gutter near each expected divider, separately for the two strips.
import { cutout } from './images.js'
export const sheetOrder = [0, 1, 3, 2, 4, 5]
export function splitSheet({ w, h, rgba }, order = sheetOrder) {
  if (w < 150 || h < 100 || w * h > 36_000_000 || w / h < 1 || w / h > 2.6)
    throw Error('Use a landscape sheet with three columns and two rows, up to 36 MP.')
  if (order.length !== 6 || !order.every((k, i) => order.indexOf(i) >= 0))
    throw Error('Invalid panel order.')
  // Read only the outer corners. Lines along the cell boundaries can have
  // more contrast than a subject such as a white roof against white sky.
  const corners = []
  for (let dy = 0; dy < 6; dy++)
    for (let dx = 0; dx < 6; dx++)
      for (const y of [dy, h - 1 - dy]) for (const x of [dx, w - 1 - dx]) corners.push((x + w * y) * 4)
  const bg = [0, 1, 2].map(
    (c) => corners.map((i) => rgba[i + c]).sort((a, b) => a - b)[corners.length >> 1]
  )
  function occupied(i) {
    return (
      rgba[i + 3] > 100 &&
      Math.abs(rgba[i] - bg[0]) + Math.abs(rgba[i + 1] - bg[1]) + Math.abs(rgba[i + 2] - bg[2]) > 61
    )
  }
  function divide(target, margin, from, to, row = false) {
    let best = Infinity,
      at = Math.round(target)
    for (let i = Math.floor(target - margin); i <= Math.ceil(target + margin); i++) {
      let hits = 0
      for (let j = from; j < to; j++) if (occupied(4 * (row ? j + i * w : i + j * w))) hits++
      const cost = hits + 0.012 * Math.abs(i - target)
      if (cost < best) {
        best = cost
        at = i
      }
    }
    return at
  }
  const middle = divide(h / 2, 0.09 * h, 0, w, true),
    list = []
  for (const row of [0, 1]) {
    const y = row ? middle : 0,
      end = row ? h : middle
    const cuts = [0, divide(w / 3, w * 0.05, y, end), divide((2 * w) / 3, w * 0.05, y, end), w]
    for (let col = 0; col < 3; col++) {
      const x = cuts[col],
        width = cuts[col + 1] - x,
        height = end - y
      const pixels = new Uint8ClampedArray(width * height * 4)
      for (let j = 0; j < height; j++) {
        const at = 4 * ((y + j) * w + x)
        pixels.set(rgba.subarray(at, at + width * 4), j * width * 4)
      }
      const p = { w: width, h: height, rgba: pixels, mode: 'auto', threshold: 25 }
      p.mask = cutout(p, p.mode, p.threshold)
      list[order[col + row * 3]] = p
    }
  }
  return list
}
// Only offer automatic splitting when the grid lines are mostly empty and
// every cell contains a distinct subject. A single ordinary photo stays intact.
export function looksLikeSheet({ w, h, mask }) {
  if (w < 360 || h < 220 || w / h < 1.22 || w / h > 1.88) return false
  function gutter(at, max, vertical, from = 0, to = vertical ? h : w) {
    const length = to - from
    let best = length,
      line = -1
    for (let k = Math.round(at - max); k <= Math.round(at + max); k++) {
      let count = 0
      for (let j = from; j < to; j += 2) count += mask[vertical ? k + j * w : j + k * w]
      if (count >= length * 0.012) continue
      const cost = count + 0.006 * Math.abs(k - at)
      if (cost < best) {
        best = cost
        line = k
      }
    }
    return line
  }
  // Image generators often vary the column boundaries between rows.
  const middle = gutter(h / 2, h * 0.075, false)
  if (middle < 0) return false
  for (const [start, end] of [
    [0, middle],
    [middle, h],
  ])
    for (const divider of [w / 3, (2 * w) / 3])
      if (gutter(divider, w * 0.05, true, start, end) < 0) return false
  for (let cell = 0; cell < 6; cell++) {
    let hits = 0
    for (let y = 2; y < 28; y++)
      for (let x = 2; x < 28; x++) {
        const u = Math.floor((((cell % 3) + x / 30) * w) / 3)
        const v = Math.floor(((Math.floor(cell / 3) + y / 30) * h) / 2)
        hits += mask[u + v * w]
      }
    if (hits < 30 || hits > 668) return false
  }
  return true
}
