// A set of rails over a platform creates spurious duplicate posts when the
// front and side silhouettes are crossed. Look for a repeated pair of narrow
// supports in both vertical projections, then find the shared platform.
// A tall, thin panel tells us which edge carries the screen or backrest.
function rows({ w, h, data }) {
  return Array.from({ length: h }, (_, i) => {
    const base = i * w,
      parts = []
    let count = 0
    for (let j = 0; j < w; j++) {
      if (data[base + j] <= 0) continue
      const a = j
      while (j + 1 < w && data[base + j + 1] > 0) j++
      count += j + 1 - a
      parts.push({ start: a, end: j, width: j - a + 1 })
    }
    const start = parts[0]?.start ?? w,
      end = parts.at(-1)?.end ?? -1
    const pair =
      parts.length === 2 &&
      parts[0].width <= w * 0.245 &&
      parts[1].width <= w * 0.245 &&
      parts[1].start - parts[0].end > 0.32 * w &&
      start < w * 0.31 &&
      end > 0.69 * w
    return { parts, start, end, fill: count / w, span: Math.max(0, end + 1 - start) / w, pair }
  })
}
function median(list) {
  return list.sort((a, b) => a - b)[list.length >> 1]
}
export function frameField(pairs, [nx, ny, nz], profiles = []) {
  if (Math.min(nx, nz, ny) < 14 || ny < 0.65 * Math.max(nx, nz)) return
  const planes = [rows(pairs[0]), rows(pairs[1])]
  const dims = [nx, nz]
  const full = [],
    posts = []
  for (let y = 0; y < ny; y++) {
    if (planes.every((p) => p[y].fill >= 0.7)) full.push(y)
    if (planes.every((p) => p[y].pair) && y < ny * 0.62) posts.push(y)
  }
  if (posts.length < ny * 0.086 || !full.length) return
  const level = full.find(
    (y) =>
      y > posts[Math.floor(posts.length * 0.52)] &&
      planes.every((p) => p[y].fill > 0.83 || p[y].parts.length === 1)
  )
  if (!level || level < ny * 0.14) return
  const widths = planes.map((p) =>
    Math.max(1, median(posts.flatMap((y) => p[y].parts.map((r) => r.width))))
  )
  // Below a full platform a much thinner, braced frame can appear as a
  // second solid board from both sides. Require posts above and below it.
  const braces = new Map()
  for (let i = 0; i < full.length; i++) {
    const a = full[i]
    while (full[i + 1] === full[i] + 1) i++
    const b = full[i]
    if (a >= level || b - a + 1 > Math.max(...widths) * 0.9 || b - a + 1 > ny * 0.047) continue
    if (!posts.some((y) => y < a) || !posts.some((y) => y > b)) continue
    const before = posts.findLast((y) => y < a),
      after = posts.find((y) => y > b)
    if (after - before > 0.14 * ny) continue
    const ends = planes.map((p) =>
      [0, 1].map((side) => {
        const q = p[before].parts[side],
          r = p[after].parts[side]
        return [(q.start + q.end + r.start + r.end) * 0.25, (q.width + r.width) * 0.25]
      })
    )
    const along = (axis, t, s) => pairs[2].data[axis ? t + s * nx : s + t * nx]
    // A stretcher can run between the midpoints of two rails. Require
    // continuous support in plan view before placing it along an outside edge.
    const supported = ends.map((e, axis) =>
      e.every(([t, r]) => {
        const opposite = ends[1 - axis],
          start = Math.round(opposite[0][0]),
          end = Math.round(opposite[1][0])
        let hits = 0
        for (let s = start; s <= end; s++) {
          for (let j = Math.ceil(t - r * 0.74); j <= Math.floor(t + r * 0.74); j++)
            if (along(1 - axis, j, s) > 0) {
              hits++
              break
            }
        }
        return hits >= (end - start + 1) * 0.91
      })
    )
    const rail = { ends, supported, radius: Math.max(1, (b - a + 1) * 0.53) }
    for (let y = before + 1; y < after; y++) braces.set(y, rail)
  }
  // The upright screen may be aligned to either broadside.
  const rules = new Map()
  for (const axis of [0, 1]) {
    const A = planes[axis],
      B = planes[1 - axis],
      w = dims[axis],
      h = dims[1 - axis]
    const screen = []
    for (let y = level + 1; y < ny; y++) {
      if (A[y].span > 0.52 && B[y].span > 0 && B[y].span < 0.29) screen.push(y)
    }
    if (screen.length < 0.12 * ny) continue
    const first = screen[0]
    const edge = median(screen.map((y) => ((B[y].start + B[y].end + 1) * 0.5) / h))
    if (edge > 0.32 && edge < 0.68) continue
    const fromLow = edge < 0.5
    const screenWidth = screen.map((y) => Math.max(...B[y].parts.map((part) => part.width)))
    const panel = Math.min(0.25 * h, median(screenWidth))
    // If a thin, curved central slat projects alongside thicker upright
    // posts, the Cartesian product makes a second copy of each post.
    if (
      screen.filter((y) => B[y].parts.length > 1 && A[y].parts.length >= 3).length >
      screen.length * 0.15
    ) {
      for (const y of screen) {
        const a = A[y],
          b = B[y]
        if (b.parts.length <= 1) continue
        const main = b.parts.reduce((q, r) => (r.width > q.width ? r : q))
        rules.set(y, { axis, a, b, pad: 0, lo: main.start, hi: main.end })
      }
    }
    // Work down to the seat. Rows where the panel merges with an armrest
    // retain the projected outline of the panel and two side supports.
    for (let y = first - 1; y > level; y--) {
      const a = A[y],
        b = B[y]
      if (a.fill > 0.83 && b.fill > 0.83 && a.parts.length === 1 && b.parts.length === 1) break
      if (a.span < 0.53 || b.span < 0.46) continue
      const pad = Math.max(1.35, Math.min(w * 0.167, widths[axis] * 0.91))
      const near = fromLow ? b.parts[0] : b.parts.at(-1)
      const thickness = b.parts.length > 1 && near.width < h * 0.24 ? near.width : panel
      const order = fromLow ? b.parts : b.parts.slice().reverse()
      const next = order[1]
      const main =
        next &&
        near.width < panel * 0.6 &&
        next.width > near.width &&
        Math.abs(next.start - near.start) < h * 0.105
          ? next
          : near
      const lo = fromLow ? main.start : main.end - thickness + 1,
        hi = fromLow ? main.start + Math.max(thickness, Math.min(panel, main.width)) - 1 : main.end
      rules.set(y, { axis, a, b, pad, lo, hi })
    }
  }
  // A rail is not a circular section even if the platform above it is round.
  // Recover the whole top, including the lip where the apparent radius
  // changes quickly. Never allow a silhouette of the seat to clip the posts.
  const plate = profiles.find((r) => r.axis === 1)
  const disc =
    plate && level > ny * 0.64 && plate.slices.slice(level).filter(Boolean).length >= 0.33 * (ny - level)
  if (!braces.size && !rules.size && !plate) return
  for (const r of profiles) {
    for (let k = 0; k < r.slices.length; k++) {
      if (r.axis !== 1 || k < level) {
        r.slices[k] = null
        continue
      }
      if (!disc || r.slices[k]) continue
      const a = planes[0][k],
        b = planes[1][k]
      if (!a.span || !b.span) continue
      r.slices[k] = [
        (a.start + a.end) * 0.5,
        (b.start + b.end) * 0.5,
        nx * a.span * 0.5,
        nz * b.span * 0.5,
      ]
    }
  }
  if (disc) {
    for (let k = level - 1; k > ny * 0.5; k--) {
      const a = planes[0][k],
        b = planes[1][k]
      if (a.fill < 0.53 || b.fill < 0.53 || a.parts.length > 1 || b.parts.length > 1) break
      plate.slices[k] = [
        (a.start + a.end) * 0.5,
        (b.start + b.end) * 0.5,
        nx * a.span * 0.5,
        nz * b.span * 0.5,
      ]
    }
  }
  return (x, y, z) => {
    const r = rules.get(y)
    if (r) {
      const u = r.axis ? z : x,
        v = r.axis ? x : z
      const side = Math.min(u - r.a.start, r.a.end - u)
      return Math.max(r.pad - side - 0.5, Math.min(v - r.lo, r.hi - v) + 0.5)
    }
    const rail = braces.get(y)
    if (rail) {
      const { ends, supported, radius } = rail
      const [[a, b], [c, d]] = ends
      const dx = Math.min(Math.abs(x - a[0]), Math.abs(x - b[0]))
      const dz = Math.min(Math.abs(z - c[0]), Math.abs(z - d[0]))
      const corner = Math.min(Math.max(a[1], b[1]) - dx, Math.max(c[1], d[1]) - dz)
      const alongZ = supported[0] ? dx : Math.abs(x - (a[0] + b[0]) * 0.5)
      const alongX = supported[1] ? dz : Math.abs(z - (c[0] + d[0]) * 0.5)
      return Math.max(
        corner,
        Math.min(radius - alongX, x - a[0] + 0.5, b[0] - x + 0.5),
        Math.min(radius - alongZ, z - c[0] + 0.5, d[0] - z + 0.5)
      )
    }
    return Infinity
  }
}
