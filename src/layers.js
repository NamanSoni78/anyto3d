// Calibrated opaque RGB, near = high. On a continuous ray G carries a
// fractional first-hit code. On a split ray G and B bracket an empty span.
export function layerHit(r, g, b) {
  return (r - 1 + (b ? 0 : g / 255)) / 254
}
export function encodeLayer(first, exit, next) {
  if (first == null) return [0, 0, 0]
  const z = 254 * first
  if (exit != null && next != null) {
    const g = 1 + Math.round(254 * exit),
      b = 1 + Math.round(254 * next)
    if (g > b) return [1 + Math.round(z), g, b]
  }
  return [1 + Math.floor(z), Math.round(255 * (z - Math.floor(z))), 0]
}
// The front and rear cameras can see different gaps along one ray. Clip
// each measured gap to the occupied span, retaining both outermost shells.
export function cutLayers(field, planes, pairs, n, w, stride) {
  const steps = [1, w, stride]
  let gaps = 0
  for (let i = 0; i < 6; i++) {
    const { gapNear, gapFar, w: cols, a, b } = planes[i]
    if (!gapNear) continue
    const [hi, lo] = pairs[i >> 1].depth
    const positive = [true, false, false, true, true, false][i]
    const axis = [2, 0, 1][i >> 1],
      L = n[axis]
    for (let k = 0; k < hi.length; k++) {
      if (!gapNear[k] || hi[k] - lo[k] < 2) continue
      const low = positive ? gapFar[k] : L - gapNear[k]
      const high = positive ? gapNear[k] : L - gapFar[k]
      if (low < lo[k] - 0.6 || high > hi[k] + 1.6 || high - low < 0.8) continue
      const base = 1 + w + stride + (k % cols) * steps[a] + Math.floor(k / cols) * steps[b]
      let carved = false
      for (
        let j = Math.max(lo[k] + 1, Math.floor(low));
        j <= Math.min(hi[k] - 1, Math.ceil(high));
        j++
      ) {
        const t = base + j * steps[axis]
        const d = Math.max(low - j - 0.5, j + 0.5 - high)
        if (d < 0 && field[t] > 0) {
          field[t] = Math.min(-0.035, d)
          carved = true
        }
      }
      if (carved) gaps++
    }
  }
  return gaps
}
