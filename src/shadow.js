import * as T from 'three'
import { canvas } from './images.js'

// Project the lowest point reaching each ground pixel. Depth-dependent blur
// keeps a paw, tire, or foundation sharp, while a raised belly casts a
// larger and softer shadow. Recompute only when the model is changed.
const width = 512,
  extent = 1.72,
  total = width * width
function underside(root, floor) {
  const height = new Float32Array(total).fill(Infinity),
    v = new T.Vector3()
  root.traverse((o) => {
    if (!o.isMesh || o.userData.fibers) return
    const source = o.geometry,
      verts = source.getAttribute('position'),
      idx = source.index?.array
    if (!verts || !verts.count) return
    const q = new Float32Array(verts.count * 3)
    for (let j = 0; j < verts.count; j++) {
      v.fromBufferAttribute(verts, j).applyMatrix4(o.matrixWorld)
      const dy = Math.max(0, v.y - floor)
      q[j * 3] = ((v.x + 0.16 * dy) * width) / extent + width * 0.5
      q[j * 3 + 1] = ((v.z - 0.23 * dy) * width) / extent + width * 0.5
      q[j * 3 + 2] = dy
    }
    const count = idx ? idx.length : verts.count
    for (let k = 0; k + 2 < count; k += 3) {
      const a = 3 * (idx ? idx[k] : k),
        b = 3 * (idx ? idx[k + 1] : k + 1),
        c = 3 * (idx ? idx[k + 2] : k + 2)
      const x = q[a],
        y = q[a + 1],
        u = q[b] - x,
        v = q[b + 1] - y,
        r = q[c] - x,
        s = q[c + 1] - y
      const det = u * s - v * r
      if (Math.abs(det) < 0.000001) continue
      const lo = Math.max(0, Math.ceil(x + Math.min(0, u, r))),
        hi = Math.min(width - 1, Math.floor(x + Math.max(0, u, r)))
      const top = Math.max(0, Math.ceil(y + Math.min(0, v, s))),
        bottom = Math.min(width - 1, Math.floor(y + Math.max(0, v, s)))
      for (let j = top; j <= bottom; j++)
        for (let i = lo; i <= hi; i++) {
          const t = (s * (i - x) - r * (j - y)) / det
          if (t < 0 || t > 1) continue
          const f = (u * (j - y) - v * (i - x)) / det
          if (f < 0 || f + t > 1) continue
          const pixel = i + j * width
          height[pixel] = Math.min(height[pixel], q[a + 2] * (1 - f - t) + q[b + 2] * t + q[c + 2] * f)
        }
    }
  })
  return height
}
function blur(src, to, radius, step) {
  const size = 1 / (2 * radius + 1)
  for (let j = 0; j < width; j++) {
    const p = step === 1 ? j * width : j
    let sum = 0
    for (let k = 0; k < radius; k++) sum += src[p + k * step]
    for (let k = 0; k < width; k++) {
      if (k + radius < width) sum += src[p + (k + radius) * step]
      if (k > radius) sum -= src[p + (k - radius - 1) * step]
      to[p + k * step] = sum * size
    }
  }
}
export function makeShadow() {
  const tex = new T.CanvasTexture(canvas(width, width))
  const plane = new T.Mesh(
    new T.PlaneGeometry(extent, extent),
    new T.MeshBasicMaterial({
      map: tex,
      color: 0x231e1b,
      transparent: true,
      depthWrite: false,
      fog: false,
    })
  )
  plane.rotation.x = -Math.PI / 2
  plane.renderOrder = 1
  return plane
}
export function updateShadow(plane, model, size) {
  const map = plane.material.map
  const h = underside(model, -size[1] * 0.5)
  const ctx = map.image.getContext('2d'),
    image = ctx.createImageData(width, width)
  const alpha = new Float32Array(total),
    layer = new Float32Array(total),
    temp = new Float32Array(total)
  for (const [max, radius, intensity] of [
    [0.012, 1, 0.33],
    [0.03, 3, 0.25],
    [0.075, 7, 0.18],
    [0.2, 14, 0.16],
    [0.43, 23, 0.13],
    [1.2, 35, 0.09],
  ]) {
    for (let i = 0; i < total; i++) layer[i] = Math.max(0, Math.min(1, 1.45 - h[i] / max))
    for (let j = 0; j < 3; j++) {
      blur(layer, temp, radius, 1)
      blur(temp, layer, radius, width)
    }
    for (let i = 0; i < total; i++) alpha[i] += layer[i] * intensity
  }
  for (let i = 0; i < total; i++) {
    const j = i * 4
    image.data[j] = image.data[j + 1] = image.data[j + 2] = 255
    image.data[j + 3] = Math.round(230 * alpha[i])
  }
  ctx.putImageData(image, 0, 0)
  map.needsUpdate = true
}
