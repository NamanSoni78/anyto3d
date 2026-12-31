// A guide consists of measured transverse sections in broadside pixel coordinates.
// X stations run along the spine. Y stations run down legs, tails and ears.
export function validateGuide(g) {
  const fail = () => {
    throw Error('Invalid anatomy.json. See samples/Tiger.json for the section format.')
  }
  const vector = (v, len) =>
    Array.isArray(v) && v.length === len && v.every((k) => Number.isFinite(k) && Math.abs(k) <= 10000)
  if (!vector(g?.frame, 5) || !Array.isArray(g.sections) || !g.sections.length || g.sections.length > 36)
    fail()
  const [l, t, r, b, w] = g.frame
  if (Math.min(r - l, b - t, w) < 1) fail()
  for (const part of g.sections) {
    if (
      !['x', 'y'].includes(part?.axis) ||
      !Number.isFinite(part.blend) ||
      part.blend < 0 ||
      part.blend > 1000 ||
      !Array.isArray(part.rows) ||
      part.rows.length < 2 ||
      part.rows.length > 128
    )
      fail()
    let last = -Infinity
    for (const row of part.rows) {
      if (!vector(row, 5) || row[0] - last < 0.001 || row[2] <= row[1] || row[4] <= 0) fail()
      last = row[0]
    }
  }
  if (
    g.coat !== undefined &&
    (!Array.isArray(g.coat) ||
      g.coat.length > 20 ||
      g.coat.some((v) => !vector(v, 7) || Math.min(...v.slice(3, 6)) <= 0 || v[6] < 0 || v[6] > 5))
  )
    fail()
  if (
    g.whiskers !== undefined &&
    (!Array.isArray(g.whiskers) ||
      g.whiskers.length > 6 ||
      g.whiskers.some((v) => !vector(v, 5) || !Number.isInteger(v[4]) || v[4] < 1 || v[4] > 30))
  )
    fail()
  if (g.details !== undefined) {
    if (!Array.isArray(g.details) || g.details.length > 60) fail()
    for (const d of g.details)
      if (
        !vector(d?.center, 3) ||
        !vector(d.radii, 3) ||
        d.radii.some((x) => x <= 0) ||
        (d.blend !== undefined && (!Number.isFinite(d.blend) || d.blend < 0 || d.blend > 100))
      )
        fail()
  }
  if (g.zones !== undefined) {
    if (!Array.isArray(g.zones) || g.zones.length > 32) fail()
    for (const z of g.zones) {
      if (!vector(z?.box, 6) || !Number.isFinite(z.fade) || z.fade <= 0) fail()
      if (z.mix && (!(vector(z.mix, 6) || vector(z.mix, 7)) || z.mix.some((t) => t < 0 || t > 100)))
        fail()
      if (
        z.adjust &&
        (!vector(z.adjust, 5) || !Number.isInteger(z.adjust[0]) || z.adjust[0] < 0 || z.adjust[0] > 5)
      )
        fail()
    }
  }
  return g
}
export function guideSize(g) {
  const [l, t, r, b, w] = validateGuide(g).frame
  return [r - l, b - t, w]
}
function spline(rows, i, x, j) {
  const a = rows[Math.max(0, i - 1)],
    b = rows[i],
    c = rows[i + 1],
    d = rows[Math.min(i + 2, rows.length - 1)]
  const width = c[0] - b[0],
    t = (x - b[0]) / width
  const m = (width * (c[j] - a[j])) / (c[0] - a[0]),
    n = (width * (d[j] - b[j])) / (d[0] - b[0])
  return b[j] + t * (m + t * (3 * (c[j] - b[j]) - 2 * m - n + t * (2 * (b[j] - c[j]) + m + n)))
}
export function anatomyField(g, [nx, ny, nz]) {
  const [left, top, right, bottom, width] = g.frame
  const dx = (right - left) / nx,
    dy = (bottom - top) / ny,
    dz = width / nz
  const out = new Float32Array(nx * ny * nz).fill(-1e5)
  for (const { axis, mirror, rows, blend } of g.sections) {
    const along = axis === 'x'
    for (let k = 0; k < (along ? nx : ny); k++) {
      const q = along ? left + (k + 0.5) * dx : bottom - (k + 0.5) * dy
      if (q < rows[0][0] || q > rows.at(-1)[0]) continue
      let i = 0
      while (rows[i + 1][0] < q) i++
      const [lo, hi, offset, radius] = [1, 2, 3, 4].map((j) => spline(rows, i, q, j))
      const mid = (hi + lo) / 2,
        r = Math.max(0.1, (hi - lo) / 2),
        s = Math.max(0.1, radius)
      for (let z = 0; z < nz; z++) {
        const depth = (z + 0.5) * dz - width / 2
        const h = (mirror ? Math.abs(depth) : depth) - offset
        if (Math.abs(h) > s + blend + dx * 3) continue
        const hh = (h / s) ** 2
        for (let j = 0; j < (along ? ny : nx); j++) {
          const u = along ? bottom - (j + 0.5) * dy : left + (j + 0.5) * dx
          const d = (1 - Math.sqrt(((u - mid) / r) ** 2 + hh)) * Math.min(r, s)
          const at = z * nx * ny + (along ? j * nx + k : k * nx + j)
          const old = out[at]
          const f = blend ? Math.max(0, blend - Math.abs(d - old)) : 0
          out[at] = Math.max(old, d) + (f ? (f * f) / (4 * blend) : 0)
        }
      }
    }
  }
  details(out, [nx, ny, nz], g)
  return out.map((d) => d / dx)
}
// Local landmark volumes refine joints, ear cups, noses, or narrow grooves.
// Work in a tight box to avoid evaluating each primitive for every cell.
function details(field, n, g) {
  const [nx, ny, nz] = n,
    [l, t, r, b, w] = g.frame
  const step = [(r - l) / nx, (b - t) / ny, w / nz]
  for (const { center, radii, mirror, blend = 0, subtract = false } of g.details || []) {
    for (const sign of mirror ? [1, -1] : [1]) {
      const c = [center[0] - l, b - center[1], w * 0.5 + center[2] * sign]
      const start = c.map((x, i) =>
        Math.max(0, Math.floor((x - radii[i] - blend - 2 * step[i]) / step[i]))
      )
      const end = c.map((x, i) =>
        Math.min(n[i], Math.ceil((x + radii[i] + blend + 2 * step[i]) / step[i]))
      )
      const k = subtract ? -1 : 1,
        m = Math.min(...radii)
      for (let z = start[2]; z < end[2]; z++)
        for (let y = start[1]; y < end[1]; y++) {
          const yz =
            (((y + 0.5) * step[1] - c[1]) / radii[1]) ** 2 +
            (((z + 0.5) * step[2] - c[2]) / radii[2]) ** 2
          for (let x = start[0]; x < end[0]; x++) {
            const i = x + nx * (y + ny * z),
              old = field[i] * k
            const q = (1 - Math.sqrt(yz + (((x + 0.5) * step[0] - c[0]) / radii[0]) ** 2)) * m
            // Outside a primitive the minimum-radius distance bound can grow
            // slowly. Restrict its influence to the actual soft union.
            if (q < -blend - 2 * step[0]) continue
            const f = blend ? Math.max(0, blend - Math.abs(q - old)) : 0
            field[i] = (Math.max(q, old) + (f ? (f * f) / (4 * blend) : 0)) * k
          }
        }
    }
  }
}
// Match a bounded surface displacement to measured contours. Projecting the
// prior along each axis keeps the correction local to each silhouette rim.
// Measurements from the same two views are averaged before combining axes.
export function fitAnatomy(field, n, planes, estimated) {
  const [nx, ny, nz] = n
  const reach = Math.max(1, Math.max(...n) * (estimated ? 0.009 : 0.019))
  const e = planes.filter((p, i) => i % 2 === 0).map((p) => new Float32Array(p.w * p.h).fill(-1e5))
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        const d = field[i]
        if (d < -reach * 2) continue
        const a = x + y * nx,
          b = z + y * nz,
          c = x + z * nx
        e[0][a] = Math.max(e[0][a], d)
        e[1][b] = Math.max(e[1][b], d)
        e[2][c] = Math.max(e[2][c], d)
      }
  const corr = e.map((p, j) => {
    const { w, h, sdf: a } = planes[j * 2],
      b = planes[j * 2 + 1].sdf
    let src = p.map((v, i) => {
      if (Math.abs(v) > reach * 2) return 0
      const diff = (a[i] + b[i]) * 0.5 - v
      const trust = reach / (reach + Math.abs(a[i] - b[i]))
      return Math.max(-reach, Math.min(reach, diff)) * Math.max(0, 1 - Math.abs(v) / (reach * 2)) * trust
    })
    let out = src.slice()
    for (let t = 0; t < 5; t++) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = x + y * w
          out[i] =
            (4 * src[i] +
              src[x ? i - 1 : i] +
              src[x < w - 1 ? i + 1 : i] +
              src[y ? i - w : i] +
              src[y < h - 1 ? i + w : i]) /
            8
        }
      ;[src, out] = [out, src]
    }
    return src
  })
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        if (Math.abs(field[i]) > reach * 1.5) continue
        const a = x + y * nx,
          b = z + y * nz,
          c = x + z * nx
        const d = 0.86 * corr[0][a] + 0.6 * corr[1][b] + 0.48 * corr[2][c]
        field[i] += Math.max(-reach, Math.min(reach, d)) * (estimated ? 0.46 : 0.72)
      }
  return field
}
