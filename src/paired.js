// Fit multiple parallel rounded solids when one projection shows separate
// lobes and the perpendicular elevation gives a shared thickness profile.
// This also handles translated copies without merging the gaps between them.
import { spans } from './sections.js'
function parts(data, start, w) {
  const runs = []
  for (let x = 0; x < w; x++) {
    if (data[start + x] <= 0) continue
    const left = x
    while (x + 1 < w && data[start + x + 1] > 0) x++
    if (x > left + 1) runs.push([0.5 * (left + x), 0.5 * (x - left + 1)])
  }
  return runs
}
export function parallelSections(pairs, n) {
  const [front, side, plan] = pairs
  const [width, height, depth] = n
  if (Math.min(...n) < 16) return
  for (const along of [2, 1]) {
    const p = along === 2 ? plan : front,
      cap = along === 2 ? front : plan
    const h = n[along],
      d = cap.h
    if (width < 1.48 * d || h < 0.92 * d) continue
    const depthSpans = spans(side, along, n)
    const groups = Array.from({ length: h }, (_, i) => parts(p.data, i * width, width))
    const votes = new Array(7).fill(0)
    for (let i = 0; i < h; i++) {
      const part = groups[i],
        [, r, multi] = depthSpans[i]
      if (multi || part.length < 2 || part.length > 6 || r < 3.5) continue
      if (part.every(([, rx]) => rx > r * 0.58 && rx < r * 1.5)) votes[part.length]++
    }
    const count = votes.indexOf(Math.max(...votes))
    if (count < 2 || votes[count] < h * 0.28) continue
    const rows = groups.filter((a) => a.length === count)
    const centers = Array.from(
      { length: count },
      (_, i) => rows.map((a) => a[i][0]).sort((a, b) => a - b)[rows.length >> 1]
    )
    if (centers[0] > 0.33 * width || centers.at(-1) < 0.67 * width) continue
    const broad = spans(cap, 0, n)
    // Test the end-view curvature at both sides of each proposed lobe.
    const half = centers.map((x, i) => {
      let k = Math.round(x)
      if (broad[k][1] < d * 0.38) return null
      let l = k,
        r = k
      while (l > 0 && broad[l - 1][1] > d * 0.25) l--
      while (r < width - 1 && broad[r + 1][1] > d * 0.25) r++
      return (r - l + 1) / 2
    })
    if (half.some((r) => r === null)) continue
    let rounded = 0
    for (let i = 0; i < count; i++) {
      const x = centers[i]
      const limit = i === 0 ? x + 0.5 : i === count - 1 ? width - x - 0.5 : half[i]
      const a = broad[Math.round(x)][1]
      if ([-0.88, 0.88].some((t) => (broad[Math.round(x + t * limit)]?.[1] ?? 0) < a * 0.86)) rounded++
    }
    if (rounded < count * 0.7) continue
    const profiles = groups.map((row, k) => {
      const [cy, ry, split] = depthSpans[k]
      if (split || ry < 1.5) return null
      const fits = centers.map((c) =>
        row.find(([x, r]) => Math.abs(x - c) < r * 0.65 && r < (width / count) * 0.5)
      )
      if (fits.every(Boolean) && new Set(fits).size === count) return { cy, ry, fits }
      if (count !== 2 || row.length !== 1) return null
      // An intervening bridge can make the two barrel silhouettes touch.
      const [x, r] = row[0]
      const radii = [centers[0] - (x - r), x + r - centers[1]]
      if (radii.some((t) => t < ry * 0.6 || t > ry * 1.45)) return null
      return { cy, ry, fits: centers.map((c, i) => [c, radii[i]]), bridge: true }
    })
    return (x, y, z) => {
      const row = profiles[along === 2 ? z : y]
      if (!row) return Infinity
      const { cy, ry, fits, bridge } = row
      const cross = (along === 2 ? y : z) - cy
      let best = -Infinity
      for (const [cx, rx] of fits) {
        const d = 1 - Math.sqrt(((x - cx) / rx) ** 2 + (cross / ry) ** 2)
        best = Math.max(best, d * Math.min(rx, ry))
      }
      if (bridge && x >= centers[0] && x <= centers[1])
        best = Math.max(
          best,
          Math.min(ry * 0.69, broad[x][1]) - Math.abs((along === 2 ? y : z) - broad[x][0])
        )
      return best
    }
  }
}
