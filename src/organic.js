// For every pixel measure its location inside its own continuous run.
// A gap splits a run, so a second leg gets its own cross section.
function runs(pair, along) {
  const { w, h, data } = pair
  const result = new Float32Array(w * h),
    radius = new Float32Array(w * h)
  const step = along ? 1 : w,
    length = along ? w : h
  for (let row = 0; row < (along ? h : w); row++) {
    const base = along ? row * w : row
    let k = 0
    while (k < length) {
      if (data[base + k * step] <= 0) {
        k++
        continue
      }
      const start = k
      while (k < length && data[base + k * step] > 0) k++
      const r = (k - start) * 0.5
      for (let i = start; i < k; i++) {
        const j = base + i * step
        result[j] = ((i + 0.5 - start) / r - 1) ** 2
        radius[j] = r
      }
    }
  }
  return { result, radius }
}
export function organic(pairs, n) {
  const [xy, zy, xz] = pairs
  const horizontal = runs(xy, true),
    lateral = runs(zy, true)
  const vertical = runs(xy, false),
    plan = runs(xz, false)
  const across = n[0] >= n[2]
  const height = across ? vertical : runs(zy, false),
    width = across ? plan : runs(xz, true)
  function section(a, i, b, j) {
    const r = a.radius[i],
      s = b.radius[j],
      min = Math.min(r, s)
    if (min <= 2) return Infinity
    const v = Math.sqrt(a.result[i] + b.result[j])
    return (1.038 - v) * min
  }
  return (front, side, top) => {
    const long = section(height, across ? front : side, width, top)
    const upright = section(horizontal, front, lateral, side)
    // Favor transverse slices on the torso, horizontal slices on tall appendages.
    const r = height.radius[across ? front : side],
      s = width.radius[top]
    if (r > s * 1.6 || !Number.isFinite(long)) return upright
    return long
  }
}
