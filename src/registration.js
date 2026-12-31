// Opposite cameras sometimes disagree about a thin part (an antenna, chimney,
// or paw). Match corresponding silhouette intervals on the same scanline.
// Leave ambiguous rows, intentionally separate parts, and large changes alone.
function intervals(d, offset, w) {
  const edges = []
  for (let x = 0; x < w; x++) {
    if (d[offset + x] <= 0) continue
    const a = x
    while (x + 1 < w && d[offset + x + 1] > 0) x++
    if (x === a && w >= 64) continue
    edges.push([a, x])
  }
  return edges
}
export function alignIntervals(a, b, out) {
  const { w, h, sdf } = a
  const shifts = [new Float32Array(w * h), new Float32Array(w * h)]
  for (let y = 0; y < h; y++) {
    const at = y * w,
      left = intervals(sdf, at, w),
      right = intervals(b.sdf, at, w)
    if (!left.length || left.length !== right.length || left.length > 10) continue
    for (let r = 0; r < left.length; r++) {
      const [x1, x2] = left[r],
        [u1, u2] = right[r]
      const sw = x2 - x1 + 1,
        tw = u2 - u1 + 1
      const offset = (u1 + u2 - x1 - x2) * 0.5
      if (
        Math.max(sw, tw) > 0.36 * w ||
        Math.max(sw, tw) > Math.min(sw, tw) * 1.6 + 2 ||
        Math.abs(offset) > w * 0.105 ||
        Math.abs(offset) < 0.6
      )
        continue
      const lo = Math.min(x1, u1),
        hi = Math.max(x2, u2)
      if (
        (r && lo <= Math.max(left[r - 1][1], right[r - 1][1])) ||
        (r < left.length - 1 && hi >= Math.min(left[r + 1][0], right[r + 1][0]))
      )
        continue
      // A narrow feature can be disconnected by strict intersection. Keep
      // the midpoint of its two observations and remember its image offset.
      const start = (x1 + u1) * 0.5,
        end = (x2 + u2) * 0.5
      for (let x = lo; x <= hi; x++) {
        const k = at + x
        const t = Math.max(0, Math.min(1, (x - start) / Math.max(1, end - start)))
        const shift = (x1 - u1 + (x2 - u2 - x1 + u1) * t) * 0.5
        const d = Math.min(x - start + 0.5, end + 0.5 - x)
        const l = at + Math.max(0, Math.min(w - 1, Math.round(x + shift)))
        const m = at + Math.max(0, Math.min(w - 1, Math.round(x - shift)))
        const limit = Math.max(0.45, (sdf[l] + b.sdf[m]) * 0.5)
        out[k] = Math.max(out[k], Math.min(limit, d))
        shifts[0][k] = shift
        shifts[1][k] = -shift
      }
    }
  }
  return shifts
}
// IoU with an inscribed ellipse. Require agreement from both original
// photographs, independent of small pinholes or antialiasing on the rim.
export function ellipseFit({ w, h, mask }) {
  let both = 0,
    total = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const disk = ((x + 0.5) / w - 0.5) ** 2 + ((y + 0.5) / h - 0.5) ** 2 <= 0.25
      if (disk && mask[x + y * w]) both++
      if (disk || mask[x + y * w]) total++
    }
  return both / Math.max(total, 1)
}
// Ignore only negligible sampling fragments. A tunable upper bound prevents
// a large shell from erasing small, deliberately separate objects.
export function cleanField(field, w, s, volume, attached = false) {
  const count = attached
    ? Math.floor(volume * 0.0015)
    : Math.min(100, Math.max(Math.min(3, Math.floor(volume * 0.0005)), Math.floor(volume * 0.00006)))
  if (count < 2) return 0
  const mark = new Uint8Array(field.length),
    stack = new Uint32Array(volume + 1)
  let removed = 0
  function visit(k, tail) {
    if (!mark[k] && field[k] > 0) {
      mark[k] = 1
      stack[tail++] = k
    }
    return tail
  }
  for (let i = 0; i < field.length; i++) {
    if (mark[i] || field[i] <= 0) continue
    let tail = visit(i, 0)
    for (let head = 0; head < tail; head++) {
      const k = stack[head]
      tail = visit(k + 1, tail)
      tail = visit(k - 1, tail)
      tail = visit(k + w, tail)
      tail = visit(k - w, tail)
      tail = visit(k + s, tail)
      tail = visit(k - s, tail)
    }
    if (tail <= count) {
      for (let j = 0; j < tail; j++) field[stack[j]] = -0.5
      removed += tail
    }
  }
  return removed
}
