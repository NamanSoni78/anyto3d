// A deterministic distribution over surface area, not over the vertices.
// Thin, tapered fibers sample their root color from the baked photographs.
const clamp = (x) => Math.min(1, Math.max(0, x))
const ease = (x) => {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
// Local structure tensor on the actual body atlas. Follow coherent strands,
// preserving the anatomical flow when an edge looks like a painted marking.
function comb(atlas, uv, p, a, b, c, sx, sy, tx, ty, tz) {
  const { width: w, height: h, pixels, shadow } = atlas
  const x = Math.floor(sx * w),
    y = Math.floor((1 - sy) * h)
  if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) return
  const gray = (i) => 0.25 * pixels[4 * i] + 0.63 * pixels[4 * i + 1] + 0.12 * pixels[4 * i + 2]
  let xx = 0,
    xy = 0,
    yy = 0
  for (let j = -2; j <= 2; j++)
    for (let k = -2; k <= 2; k++) {
      const m = x + k + (y + j) * w
      if (!shadow[m]) return
      const u = gray(m + 1) - gray(m - 1),
        v = gray(m - w) - gray(m + w)
      xx += u * u
      xy += u * v
      yy += v * v
    }
  const confidence = Math.hypot(xx - yy, 2 * xy) / (xx + yy + 260)
  if (confidence < 0.28 || xx + yy > 65000) return
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy)
  const u = -Math.sin(angle) / w,
    v = Math.cos(angle) / h
  const du = uv[2 * b] - uv[2 * a],
    dv = uv[2 * b + 1] - uv[2 * a + 1],
    dx = uv[2 * c] - uv[2 * a],
    dy = uv[2 * c + 1] - uv[2 * a + 1]
  const l = u * dy - v * dx,
    r = v * du - u * dv
  const d = (i) => l * (p[3 * b + i] - p[3 * a + i]) + r * (p[3 * c + i] - p[3 * a + i])
  const i = d(0),
    j = d(1),
    k = d(2),
    length = Math.hypot(i, j, k)
  if (length < 1e-18) return
  const m = (0.65 * confidence * Math.sign(i * tx + j * ty + k * tz)) / length
  return [tx + m * i, ty + m * j, tz + m * k]
}
export function groom(g, mesh, style, resolution, atlas = null) {
  const { position: p, normal: n, index, uv } = g
  const target = resolution >= 200 ? 86000 : resolution >= 128 ? 47000 : 18000
  const area = new Float64Array(index.length / 3)
  let total = 0,
    seed = 3021
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3,
      b = index[t + 1] * 3,
      c = index[t + 2] * 3
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      z = p[b + 2] - p[a + 2]
    const i = p[c] - p[a],
      j = p[c + 1] - p[a + 1],
      k = p[c + 2] - p[a + 2]
    total += Math.hypot(y * k - z * j, z * i - x * k, x * j - y * i)
    area[t / 3] = total
  }
  if (!total) return
  const pos = new Float32Array(target * 9),
    norm = new Float32Array(target * 9),
    tex = new Float32Array(target * 6)
  const { size, guide } = mesh
  const flow = style === 'long' ? 1.97 : 1
  let tri = 0,
    count = 0
  for (let i = 0; i < target; i++) {
    const point = ((i + random()) / target) * total
    while (tri + 1 < area.length && area[tri] < point) tri++
    const j = tri * 3,
      a = index[j],
      b = index[j + 1],
      c = index[j + 2]
    const root = Math.sqrt(random()),
      u = 1 - root,
      v = random() * root,
      w = root - v
    const value = (attr, ch, k) => attr[a * ch + k] * u + attr[b * ch + k] * v + attr[c * ch + k] * w
    const x = value(p, 3, 0),
      y = value(p, 3, 1),
      z = value(p, 3, 2)
    const X = x / size[0] + 0.5,
      Y = y / size[1] + 0.5,
      Z = z / size[2] + 0.5
    if (Y < 0.012) continue
    const head = ease((X - 0.78) * 8),
      ankle = ease((0.22 - Y) * 5),
      back = ease((Y - 0.4) * 3)
    const underside = ease((0.52 - Y) * 7) * ease((Y - 0.28) * 8)
    let length =
      (0.0045 + 0.0038 * random()) * (1 - 0.31 * ankle) * (1 - 0.77 * head) * (1 + 0.4 * underside)
    if (guide?.coat) {
      const [l, t, r, b, d] = guide.frame
      for (const [px, py, pz, dx, dy, dz, factor] of guide.coat) {
        const q =
          ((l + (r - l) * X - px) / dx) ** 2 +
          ((b - (b - t) * Y - py) / dy) ** 2 +
          ((d * Math.abs(Z - 0.5) - pz) / dz) ** 2
        if (q < 1) length *= 1 + (factor - 1) * ease((1 - q) * 2)
      }
    }
    if (length < 0.0011) continue
    length *= flow
    const nx = value(n, 3, 0),
      ny = value(n, 3, 1),
      nz = value(n, 3, 2)
    const ear = head * ease((Y - 0.86) * 10)
    const dx = -0.23 - 0.78 * back + random() * 0.45,
      dy = -1 + 0.8 * back + ear * 0.95 + random() * 0.35,
      dz = (random() - 0.5) * 0.69
    const dot = dx * nx + dy * ny + dz * nz
    let tx = dx - dot * nx,
      ty = dy - dot * ny,
      tz = dz - dot * nz
    if (atlas) {
      const flow = comb(atlas, uv, p, a, b, c, value(uv, 2, 0), value(uv, 2, 1), tx, ty, tz)
      if (flow) [tx, ty, tz] = flow
    }
    const len = Math.hypot(tx, ty, tz) || 1
    tx /= len
    ty /= len
    tz /= len
    const width = (0.00027 + random() * 0.00041) * Math.min(1, 150 * length)
    const bx = (ny * tz - nz * ty) * width,
      by = (nz * tx - nx * tz) * width,
      bz = (nx * ty - ny * tx) * width
    const lift = length * (0.19 + random() * 0.5),
      inset = Math.min(length * 0.085, 0.00038)
    const start = count * 9,
      base = count * 6
    // Roots sit just under the skin. A shared UV locks each fiber to its
    // marking, including whisker pads, stripes, and changes in coat color.
    pos[start] = x - bx - inset * nx
    pos[start + 1] = y - by - inset * ny
    pos[start + 2] = z - bz - inset * nz
    pos[start + 3] = x + tx * length + nx * lift
    pos[start + 4] = y + ty * length + ny * lift
    pos[start + 5] = z + tz * length + nz * lift
    pos[start + 6] = x + bx - inset * nx
    pos[start + 7] = y + by - inset * ny
    pos[start + 8] = z + bz - inset * nz
    const sx = value(uv, 2, 0),
      sy = value(uv, 2, 1)
    const bend = (random() - 0.45) * 0.5
    const normalScale = 1 / Math.hypot(nx + bend * tx, ny + bend * ty, nz + bend * tz)
    if (!Number.isFinite(normalScale)) continue
    for (let k = 0; k < 3; k++) {
      norm[start + k * 3] = (nx + bend * tx) * normalScale
      norm[start + k * 3 + 1] = (ny + bend * ty) * normalScale
      norm[start + k * 3 + 2] = (nz + bend * tz) * normalScale
      tex[base + k * 2] = sx
      tex[base + k * 2 + 1] = sy
    }
    count++
  }
  return {
    position: pos.slice(0, count * 9),
    normal: norm.slice(0, count * 9),
    uv: tex.slice(0, count * 6),
  }
}

// Each optional whisker fan is a set of curved tapered triangular tubes.
// Its root is measured on the muzzle in the same units as the guide.
export function whiskers(mesh) {
  const g = mesh.guide
  if (!g?.whiskers) return
  const [l, t, r, b, d] = g.frame,
    [sx, sy, sz] = mesh.size
  const position = [],
    index = []
  for (const [mx, my, mz, reach, number] of g.whiskers)
    for (const sign of [-1, 1]) {
      for (let j = 0; j < number; j++) {
        const t0 = (j + 0.5) / number,
          arc = (t0 - 0.48) * 1.12
        const radius = ((0.13 + 0.04 * Math.cos(j * 8.3)) * sx) / (r - l)
        const rootX = mx + Math.sin(j * 11) * 3.3,
          rootY = my + Math.sin(j * 5) * 2.7,
          rootZ = mz - 1.2
        for (let k = 0; k <= 8; k++) {
          const a = k / 8,
            rad = radius * (1 - 0.89 * a)
          const x = rootX + reach * (0.3 + 0.12 * Math.sin(j * 9)) * Math.sin(2.7 * a) - 0.17 * reach * a
          const y = rootY + reach * ((arc - 0.36) * a + 0.52 * a * a)
          const z = sign * (rootZ + reach * a * (0.96 + 0.09 * Math.sin(6.8 * j)))
          const start = position.length / 3
          for (let h = 0; h < 3; h++) {
            const angle = (h * 2 * Math.PI) / 3
            position.push(
              ((x - l) / (r - l) - 0.5) * sx + rad * Math.sin(angle),
              (0.5 - (y - t) / (b - t)) * sy + rad * Math.cos(angle),
              (z / d) * sz
            )
          }
          if (!k) continue
          for (let h = 0; h < 3; h++) {
            const u = start + h,
              v = start + ((h + 1) % 3)
            index.push(u - 3, v - 3, u, v - 3, v, u)
          }
        }
      }
    }
  return { position: new Float32Array(position), index: new Uint32Array(index) }
}
