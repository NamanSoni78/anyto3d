import { views } from './images.js'
const order = [3, 2, 4, 5, 0, 1],
  axes = [
    [0, 1],
    [2, 1],
    [0, 2],
  ]
const clamp = (x) => Math.min(1, Math.max(0, x))
const pad = 0.012

// Extend edge color into transparent pixels so linear texture filtering
// cannot introduce white borders. Each view gets a padded square atlas tile.
export function atlas(photos, boxes, tile, pixelsOnly = false) {
  const result = new OffscreenCanvas(tile * 3, tile * 2),
    ctx = result.getContext('2d')
  ctx.imageSmoothingEnabled = !pixelsOnly
  photos.forEach(({ w, h, rgba, mask }, i) => {
    const b = boxes[i],
      pixels = rgba.slice(),
      visited = mask.slice(),
      queue = new Uint32Array(w * h)
    let count = 0
    for (let k = 0; k < w * h; k++) if (visited[k]) queue[count++] = k
    function expand(from, to) {
      if (visited[to]) return
      visited[to] = 1
      queue[count++] = to
      for (let c = 0; c < 3; c++) pixels[4 * to + c] = pixels[4 * from + c]
    }
    for (let k = 0; k < count; k++) {
      const j = queue[k]
      pixels[j * 4 + 3] = 255
      if (j % w) expand(j, j - 1)
      if (j % w < w - 1) expand(j, j + 1)
      if (j >= w) expand(j, j - w)
      if (j < w * h - w) expand(j, j + w)
    }
    const src = new OffscreenCanvas(w, h)
    src.getContext('2d').putImageData(new ImageData(pixels, w), 0, 0)
    const x = (i % 3) * tile,
      y = Math.floor(i / 3) * tile,
      margin = pad * tile,
      inner = tile - margin * 2
    ctx.drawImage(src, b.x, b.y, b.w, b.h, x + margin, y + margin, inner, inner)
    ctx.drawImage(src, b.x, b.y, 1, b.h, x, y + margin, margin + 1, inner)
    ctx.drawImage(src, b.x + b.w - 1, b.y, 1, b.h, x + tile - margin - 1, y + margin, margin + 1, inner)
    ctx.drawImage(result, x, y + Math.ceil(margin), tile, 1, x, y, tile, margin + 1)
    ctx.drawImage(
      result,
      x,
      y + tile - 1 - Math.ceil(margin),
      tile,
      1,
      x,
      y + tile - margin - 1,
      tile,
      margin + 1
    )
  })
  return result.transferToImageBitmap()
}

// Compute normals before UV splitting. Prefer the most face-on visible
// camera, using the voxel depth maps to down-weight occluded projections.
export function unwrap({ position: p, index, size, depth, n }) {
  const normals = new Float32Array(p.length),
    out = new Uint32Array(index.length)
  const dir = [0, 0, 0],
    center = [0, 0, 0]
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3,
      b = index[t + 1] * 3,
      c = index[t + 2] * 3
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3,
        l = (j + 2) % 3
      const d =
        (p[b + k] - p[a + k]) * (p[c + l] - p[a + l]) - (p[b + l] - p[a + l]) * (p[c + k] - p[a + k])
      normals[a + j] += d
      normals[b + j] += d
      normals[c + j] += d
    }
  }
  for (let j = 0; j < p.length; j += 3) {
    const len = Math.hypot(normals[j], normals[j + 1], normals[j + 2]) || 1
    for (let k = 0; k < 3; k++) normals[j + k] /= len
  }
  const cache = new Uint32Array((6 * p.length) / 3)
  const pos = [],
    norm = [],
    uv = []
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3,
      b = index[t + 1] * 3,
      c = index[t + 2] * 3
    for (let j = 0; j < 3; j++) {
      dir[j] = normals[a + j] + normals[b + j] + normals[c + j]
      center[j] = clamp((p[a + j] + p[b + j] + p[c + j]) / (3 * size[j]) + 0.5) * n[j] - 0.5
    }
    let best = -1,
      face = 0
    for (let j = 0; j < 3; j++) {
      const f = order[j * 2 + Number(dir[j] < 0)],
        pair = f >> 1
      const [u, v] = axes[pair]
      const at =
        Math.min(n[u] - 1, Math.round(center[u])) + n[u] * Math.min(n[v] - 1, Math.round(center[v]))
      const z = depth[pair][+(dir[j] < 0)][at]
      const score = Math.abs(dir[j]) * (Math.abs(z - center[j]) > 2 ? 0.22 : 1)
      if (score > best) {
        face = f
        best = score
      }
    }
    for (let k = t; k < t + 3; k++) {
      const id = index[k],
        key = id * 6 + face
      if (!cache[key]) {
        const h = id * 3
        cache[key] = pos.length / 3 + 1
        pos.push(p[h], p[h + 1], p[h + 2])
        norm.push(normals[h], normals[h + 1], normals[h + 2])
        const coord = (axis) =>
          0.5 + ((1 - 2 * pad) * Math.sign(axis) * p[h + Math.abs(axis) - 1]) / size[Math.abs(axis) - 1]
        uv.push(
          ((face % 3) + coord(views[face][1])) / 3,
          1 - (Math.floor(face / 3) + coord(views[face][2])) / 2
        )
      }
      out[k] = cache[key] - 1
    }
  }
  return {
    position: new Float32Array(pos),
    normal: new Float32Array(norm),
    uv: new Float32Array(uv),
    index: out,
  }
}
