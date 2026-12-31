// Project connected, similarly oriented triangles into independent UV charts.
// A different island for each projection solves the overlap between e.g. a
// foreleg, a hind leg and the torso hidden behind both in one source photo.
export function makeNormals({ position: p, index }) {
  const normals = new Float32Array(p.length),
    face = new Uint8Array(index.length / 3)
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3
    let best = -1
    for (let j = 0; j < 3; j++) {
      const u = (j + 1) % 3,
        v = (j + 2) % 3
      const f =
        (p[b + u] - p[a + u]) * (p[c + v] - p[a + v]) - (p[b + v] - p[a + v]) * (p[c + u] - p[a + u])
      normals[a + j] += f
      normals[b + j] += f
      normals[c + j] += f
      if (Math.abs(f) > best) {
        best = Math.abs(f)
        face[i / 3] = 2 * j + +(f < 0)
      }
    }
  }
  for (let j = 0; j < p.length; j += 3) {
    const d = Math.hypot(normals[j], normals[j + 1], normals[j + 2]) || 1
    normals[j] /= d
    normals[j + 1] /= d
    normals[j + 2] /= d
  }
  return { normals, face }
}
// Smooth on geometry connectivity only, keeping separate surfaces independent.
export function diffuse(index, values, channels, passes = 1, rate = 0.58) {
  const src = new Float32Array(values.length),
    count = new Uint16Array(values.length / channels)
  for (let i = 0; i < index.length; i++) count[index[i]]++
  for (let pass = 0; pass < passes; pass++) {
    src.fill(0)
    for (let i = 0; i < index.length; i++) {
      const j = index[i] * channels,
        k = index[i % 3 === 2 ? i - 2 : i + 1] * channels
      for (let c = 0; c < channels; c++) src[j + c] += values[k + c]
    }
    for (let i = 0; i < count.length; i++) {
      if (!count[i]) continue
      for (let j = i * channels; j < (i + 1) * channels; j++)
        values[j] += rate * (src[j] / count[i] - values[j])
    }
  }
}
function islands({ position: p, index }, { normals, face }) {
  const first = new Int32Array(p.length / 3).fill(-1),
    next = new Int32Array(index.length)
  for (let i = 0; i < index.length; i++) {
    next[i] = first[index[i]]
    first[index[i]] = i
  }
  // Prefer smooth normals but reject any projection that would fold a triangle
  // over at a sharp corner. This keeps triangulated rounded patches compact.
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3
    let best = 0,
      dir = face[i / 3],
      g = dir >> 1
    const u = (g + 1) % 3,
      v = (g + 2) % 3
    const area = Math.abs(
      (p[b + u] - p[a + u]) * (p[c + v] - p[a + v]) - (p[b + v] - p[a + v]) * (p[c + u] - p[a + u])
    )
    for (let j = 0; j < 3; j++) {
      const norm = normals[a + j] + normals[b + j] + normals[c + j]
      if (Math.abs(norm) <= best) continue
      const h = (j + 1) % 3,
        k = (j + 2) % 3
      const det =
        (p[b + h] - p[a + h]) * (p[c + k] - p[a + k]) - (p[b + k] - p[a + k]) * (p[c + h] - p[a + h])
      if (norm * det <= 0 || Math.abs(det) < 0.32 * area) continue
      best = Math.abs(norm)
      dir = j * 2 + +(norm < 0)
    }
    face[i / 3] = dir
  }
  const seen = new Uint8Array(face.length),
    out = []
  for (let i = 0; i < face.length; i++) {
    if (seen[i]) continue
    const dir = face[i],
      u = ((dir >> 1) + 1) % 3,
      v = ((dir >> 1) + 2) % 3
    const tris = [i]
    seen[i] = 1
    let right = -1,
      left = 1,
      bottom = -1,
      top = 1
    for (let j = 0; j < tris.length; j++) {
      const t = tris[j] * 3
      for (let k = t; k < t + 3; k++) {
        const id = index[k],
          x = p[3 * id + u],
          y = p[3 * id + v]
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
        for (let j = first[id]; j >= 0; j = next[j]) {
          const other = (j / 3) | 0
          if (seen[other] || face[other] !== dir) continue
          seen[other] = 1
          tris.push(other)
        }
      }
    }
    out.push({ tris, left, top, dx: right - left, dy: bottom - top, u, v })
  }
  return out
}
// Deterministic guillotine packing. Start at source density and decrease
// until all chart rectangles fit. A ring of extra pixels guards mipmaps.
function pack(charts, limit, pad, density) {
  let area = 0,
    maxW = 0,
    maxH = 0
  for (const box of charts) {
    box.w = Math.ceil(box.dx * density) + 2 * pad + 1
    box.h = Math.ceil(box.dy * density) + 2 * pad + 1
    area += box.w * box.h
    maxW = Math.max(maxW, box.w)
    maxH = Math.max(maxH, box.h)
  }
  if (area > limit * limit || Math.max(maxW, maxH) > limit) return null
  const start = Math.min(limit, Math.max(maxW, Math.ceil(Math.sqrt(area * 1.25))))
  const spaces = [{ x: 0, y: 0, w: start, h: limit }]

  let width = 0,
    height = 0
  for (const box of charts) {
    let i = spaces.length
    if (!i) return null
    while (i > 0) {
      const slot = spaces[--i]
      if (slot.w < box.w || slot.h < box.h) {
        if (!i) return null
        continue
      }
      box.x = slot.x + pad + 0.5
      box.y = slot.y + pad + 0.5
      width = Math.max(width, slot.x + box.w)
      height = Math.max(height, slot.y + box.h)
      if (box.h === slot.h) {
        slot.w -= box.w
        slot.x += box.w
        if (!slot.w) {
          const last = spaces.pop()
          if (i < spaces.length) spaces[i] = last
        }
      } else {
        if (slot.w - box.w > 2 * pad)
          spaces.push({ x: slot.x + box.w, y: slot.y, w: slot.w - box.w, h: box.h })
        slot.y += box.h
        slot.h -= box.h
      }
      break
    }
  }
  return [Math.ceil(width / 4) * 4, Math.ceil(height / 4) * 4, density, pad]
}
export function chartLayout(mesh, directions, density, limit) {
  const { position: p, index } = mesh
  const charts = islands(mesh, directions).sort((a, b) => b.dy - a.dy || b.dx - a.dx)
  if (charts.length > 24000) return null
  let dims = null
  for (const pad of [5, 3, 2]) {
    for (let scale = 1; scale >= 0.24 && !dims; scale *= 0.88)
      dims = pack(charts, limit, pad, density * scale)
    if (dims) break
  }
  if (!dims) return null
  const [width, height, factor, pad] = dims
  const ids = new Uint32Array(p.length / 3),
    unique = new Uint32Array(index.length)
  const out = new Uint32Array(index.length),
    uv = new Float32Array(index.length * 2)
  let length = 0
  for (const { tris, left, top, u, v, x, y } of charts) {
    const start = length
    for (const tri of tris)
      for (let k = tri * 3; k < tri * 3 + 3; k++) {
        const j = index[k]
        if (ids[j] <= start) {
          unique[length] = j
          uv[length * 2] = (x + (p[j * 3 + u] - left) * factor) / width
          uv[length * 2 + 1] = 1 - (y + (p[j * 3 + v] - top) * factor) / height
          ids[j] = ++length
        }
        out[k] = ids[j] - 1
      }
  }
  const position = new Float32Array(length * 3),
    normal = new Float32Array(length * 3)
  for (let i = 0; i < length; i++)
    for (let k = 0; k < 3; k++) {
      position[3 * i + k] = p[3 * unique[i] + k]
      normal[3 * i + k] = directions.normals[3 * unique[i] + k]
    }
  const geometry = { position, normal, uv: uv.slice(0, length * 2), index: out }
  return {
    geometry,
    unique: unique.subarray(0, length),
    width,
    height,
    pad,
    count: charts.length,
    density: factor,
  }
}

// UV charts already split corners that face different directions. On
// manufactured edges, use a normal from the local face fan when it is
// planar, rather than pulling highlights over from the adjacent wall.
// Keep the original smooth normal at ordinary curved chart boundaries.
export function planarNormals(geometry) {
  const { normal: n } = geometry
  const local = makeNormals(geometry).normals
  for (let i = 0; i < n.length; i += 3) {
    const peak = Math.max(Math.abs(local[i]), Math.abs(local[i + 1]), Math.abs(local[i + 2]))
    if (peak < 0.993) continue
    const similarity = n[i] * local[i] + n[i + 1] * local[i + 1] + n[i + 2] * local[i + 2]
    if (similarity > 0.998) continue
    const w = Math.min(1, (peak - 0.993) / 0.006, (0.998 - similarity) / 0.014)
    for (let c = i; c < i + 3; c++) n[c] += w * (local[c] - n[c])
    const length = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    for (let c = i; c < i + 3; c++) n[c] /= length
  }
}
