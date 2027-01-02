// Predictions are normalized separately. Compare only after mapping both
// passes back to the same pixel centers in the original reference.
function sample(map, x, y) {
  const { cols, rows, scale, x0, y0, data } = map
  const u = (x - x0) * scale - 0.5,
    v = (y - y0) * scale - 0.5
  let sum = 0,
    weight = 0
  for (let a = Math.floor(u); a <= u + 1; a++)
    for (let b = Math.floor(v); b <= v + 1; b++) {
      if (a < 0 || a >= cols || b < 0 || b >= rows) continue
      const value = data[a + b * cols]
      if (!value) continue
      const t = (1 - Math.abs(a - u)) * (1 - Math.abs(b - v))
      weight += t
      sum += t * value
    }
  return weight > 0.01 ? sum / weight : 0
}
export function combineDepth({ w, mask }, normal, flipped) {
  const gradient = new Uint8Array(mask.length),
    certainty = new Uint8Array(mask.length)
  for (let k = 0; k < mask.length; k++) {
    if (!mask[k]) continue
    const x = (k % w) + 0.5,
      y = Math.floor(k / w) + 0.5
    const a = sample(normal, x, y),
      b = sample(flipped, w - x, y)
    gradient[k] = a && b ? Math.round((a + b) / 2) : Math.round(a || b || 1)
    // A missing second observation gives no reliability estimate. Keep
    // the depth for inspection but suppress its geometric influence.
    if (a && b) certainty[k] = Math.round(255 / (1 + ((a - b) / 38) ** 2))
  }
  return { gradient, certainty }
}
