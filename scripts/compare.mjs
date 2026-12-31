// Independent projection test against a known opaque static GLB.
// node scripts/compare.mjs original.glb project-depth.zip [resolution]
// All evaluation cameras are between the six reconstruction directions.
import { readFileSync as read } from 'node:fs'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { views, cutout } from '../src/images.js'
import { reconstruct } from '../src/reconstruct.js'
import { estimateViews } from '../src/estimate.js'
import { weights } from './model.mjs'
function loadModel(path) {
  const glb = read(path)
  const end = 20 + glb.readUInt32LE(12)
  const j = JSON.parse(glb.toString('utf8', 20, end))
  const p = [],
    tri = []
  function data(id) {
    const a = j.accessors[id],
      b = j.bufferViews[a.bufferView]
    const C = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType]
    if (
      !C ||
      (b.byteStride && b.byteStride !== C.BYTES_PER_ELEMENT * (a.type === 'VEC3' ? 3 : 1)) ||
      a.sparse
    )
      throw Error('Use tightly packed, non-sparse GLB attributes.')
    return new C(
      glb.buffer,
      glb.byteOffset + end + 8 + (b.byteOffset || 0) + (a.byteOffset || 0),
      a.count * (a.type === 'VEC3' ? 3 : 1)
    )
  }
  function visit(id, parent) {
    const node = j.nodes[id],
      m = new Matrix4()
    if (node.matrix) m.fromArray(node.matrix)
    else
      m.compose(
        new Vector3(...(node.translation ?? [0, 0, 0])),
        new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
        new Vector3(...(node.scale ?? [1, 1, 1]))
      )
    m.premultiply(parent)
    if (node.mesh !== undefined)
      for (const part of j.meshes[node.mesh].primitives) {
        const pos = data(part.attributes.POSITION),
          v = new Vector3(),
          base = p.length / 3
        for (let k = 0; k < pos.length; k += 3) {
          v.fromArray(pos, k).applyMatrix4(m)
          p.push(v.x, v.y, v.z)
        }
        if (part.indices === undefined) for (let k = 0; k < pos.length / 3; k++) tri.push(base + k)
        else for (const idx of data(part.indices)) tri.push(base + idx)
      }
    for (const child of node.children || []) visit(child, m)
  }
  for (const id of j.scenes[j.scene || 0].nodes) visit(id, new Matrix4())
  const low = [Infinity, Infinity, Infinity],
    high = low.map((x) => -x)
  for (let k = 0; k < p.length; k++) {
    low[k % 3] = Math.min(low[k % 3], p[k])
    high[k % 3] = Math.max(high[k % 3], p[k])
  }
  const scale = Math.max(...low.map((d, i) => high[i] - d))
  for (let k = 0; k < p.length; k++) p[k] = (p[k] - (low[k % 3] + high[k % 3]) * 0.5) / scale
  return { position: new Float32Array(p), index: new Uint32Array(tri) }
}
function loadPhotos(path) {
  const data = unzipSync(read(path))
  const decode = (file) => PNG.sync.read(Buffer.from(data[file]))
  return views.map(([id]) => {
    const { width: w, height: h, data: rgba } = decode(id + '.png'),
      p = { w, h, rgba }
    p.mask = cutout(p)
    const depth = decode(id + '.depth.png')
    p.surface = p.mask.map((_, i) => depth.data[i * 4])
    return p
  })
}
const cameras = []
for (const tilt of [-25, 22, 51]) for (const angle of [32, 124, 221, 317]) cameras.push([angle, tilt])
const W = 280,
  S = W / 1.77
function raster({ position: p, index }, [angle, tilt]) {
  const q = new Float32Array(p.length),
    d = new Float32Array(W * W).fill(-Infinity)
  const m = (angle * Math.PI) / 180,
    t = (tilt * Math.PI) / 180
  const x = Math.sin(m),
    z = Math.cos(m),
    c = Math.cos(t),
    s = Math.sin(t)
  for (let i = 0; i < p.length; i += 3) {
    const a = p[i] * x + p[i + 2] * z
    q[i] = S * (p[i] * z - p[i + 2] * x) + W * 0.5
    q[i + 1] = S * (p[i + 1] * c - a * s) + W * 0.5
    q[i + 2] = p[i + 1] * s + a * c
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = 3 * index[i],
      b = 3 * index[i + 1],
      r = 3 * index[i + 2]
    const X = q[a],
      Y = q[a + 1],
      x = q[b],
      y = q[b + 1],
      u = q[r],
      v = q[r + 1]
    const det = (x - X) * (v - Y) - (y - Y) * (u - X)
    if (Math.abs(det) < 1e-8) continue
    const start = Math.ceil(Math.min(X, x, u)),
      end = Math.floor(Math.max(X, x, u))
    const lo = Math.ceil(Math.min(Y, y, v)),
      hi = Math.floor(Math.max(Y, y, v))
    for (let j = lo; j <= hi; j++)
      for (let k = start; k <= end; k++) {
        const l = ((k - X) * (v - Y) - (j - Y) * (u - X)) / det
        if (l < 0 || l > 1) continue
        const h = ((x - X) * (j - Y) - (y - Y) * (k - X)) / det
        if (h < 0 || h + l > 1) continue
        const depth = q[a + 2] * (1 - h - l) + l * q[b + 2] + h * q[r + 2]
        d[k + j * W] = Math.max(d[k + j * W], depth)
      }
  }
  return d
}
function score(a, b) {
  let total = 0,
    both = 0,
    dist = 0
  for (let j = 0; j < a.length; j++) {
    const va = isFinite(a[j]),
      vb = isFinite(b[j])
    if (va || vb) total++
    if (va && vb) {
      both++
      dist += Math.abs(a[j] - b[j])
    }
  }
  return [both / total, dist / both]
}
const [path, zip, resolution] = process.argv.slice(2)
const glb = loadModel(path),
  p = loadPhotos(zip),
  photos = p.map((o) => ({ ...o, surface: null }))
const baseline = cameras.map((ang) => raster(glb, ang))
const opts = { resolution: Number(resolution || 160) }
function run(label, input, options = {}) {
  const m = reconstruct(input, { ...opts, ...options })
  const stats = cameras.map((angle, i) => score(baseline[i], raster(m, angle)))
  const avg = (values) => Number(((values.reduce((a, b) => a + b, 0) / values.length) * 100).toFixed(2))
  console.log(
    JSON.stringify({
      file: path,
      label,
      resolution: opts.resolution,
      tris: m.index.length / 3,
      input: avg(m.scores),
      novelIoU: avg(stats.map((r) => r[0])),
      meanDepthError: avg(stats.map((r) => r[1])),
    })
  )
}
run('plain intersection', photos, { shape: 'hard' })
run('six images', photos)
if (process.env.VESSEL) run('open vessel', photos, { shape: 'vessel' })
run('six images + depth', p)
const model = process.env.TEST_AI ? weights() : null
if (model) {
  const neural = await estimateViews(photos, model, null, () => {}, 336)
  run('six images + AI', photos, { neural })
}
