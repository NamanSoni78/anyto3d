import { vehicleFinish } from './wheels.js'
import { planarNormals } from './charts.js'
import { coverage as estimateCoverage } from './quality.js'
import { registerSeams } from './seams.js'
import { balanceViews } from './color.js'
import { chartLayout, makeNormals, diffuse } from './charts.js'
import { alignFace } from './eyes.js'
import { ambient } from './contact.js'
import { photoPixels, sampleRGB, detailSampler, extrude } from './sampling.js'

const clamp = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
const pairAxis = [2, 2, 0, 0, 1, 1],
  sign = [1, -1, -1, 1, 1, -1]
// All cameras work in normalized orthographic coordinates. Projection zones
// are optional measured preferences in anatomy.json, e.g. to keep both eyes
// in one camera. They never supply image pixels or prespecified UV islands.
export function projection(mesh, normals, photos, soft) {
  const { position: p, index, size, n, depth, shifts, guide } = mesh
  const count = p.length / 3
  const confidence = new Float32Array(count)
  const weights = new Float32Array(count * 6),
    coords = new Float32Array(count * 12)
  const c = new Float64Array(3),
    cells = new Float64Array(3),
    priority = new Float64Array(6)
  const loc = new Float64Array(3)
  for (let v = 0; v < count; v++) {
    const j = v * 3
    for (let k = 0; k < 3; k++) {
      c[k] = clamp(p[j + k] / size[k] + 0.5)
      cells[k] = c[k] * n[k] - 0.5
      loc[k] = Math.min(n[k] - 1, Math.max(0, Math.round(cells[k])))
    }
    const a = loc[0] + loc[1] * n[0],
      b = loc[2] + loc[1] * n[2],
      d = loc[0] + loc[2] * n[0]
    let sum = 0
    for (let f = 0; f < 6; f++) {
      const q = f >> 1,
        s = sign[f],
        k = pairAxis[f]
      const ix = q === 0 ? a : q === 1 ? b : d
      const gap = Math.abs(depth[q][+(s < 0)][ix] - cells[k])
      const visible = 1 - smooth((gap - 1.05) / 2.15)
      const align = shifts[q]?.[f % 2]?.[ix] || 0
      let u = (q === 1 ? c[2] : c[0]) + align / n[q === 1 ? 2 : 0]
      let y = q === 2 ? c[2] : 1 - c[1]
      if (f === 1 || f === 3) u = 1 - u
      if (f === 5) y = 1 - y
      const ci = v * 12 + f * 2
      coords[ci] = u
      coords[ci + 1] = y
      const x = Math.min(photos[f].w - 1, Math.max(0, Math.floor(u * mesh.boxes[f].w + mesh.boxes[f].x)))
      const yy = Math.min(
        photos[f].h - 1,
        Math.max(0, Math.floor(y * mesh.boxes[f].h + mesh.boxes[f].y))
      )
      const valid = photos[f].mask[x + yy * photos[f].w]
      const nz = Math.max(0, normals[j + k] * s)
      if (valid) confidence[v] = Math.max(confidence[v], visible * nz)
      const square = nz * nz
      const angle = soft ? square * square : square ** 3
      priority[f] = angle * (0.002 + 0.998 * visible) * (0.013 + 0.987 * valid)
      if (mesh.winged && Math.abs(c[0] - 0.5) > 0.16 && c[1] > 0.49 && f >= 2) priority[f] *= 0.045
      // Hidden inner piers are visible from below. Side elevations would
      // repeat the decorations on the outer ends of the arch.
      if (mesh.building && (f === 2 || f === 3) && gap > 4 && c[1] < 0.76) {
        priority[f] *= 0.008
      }
      sum += priority[f]
    }
    // An invisible inner wall is better served by a broadside from the same
    // object than by sampling a foot or rim in a barely grazing camera.
    if (
      mesh.building &&
      sum < 0.001 &&
      c[1] < 0.76 &&
      c[0] > 0.05 &&
      c[0] < 0.95 &&
      depth[2][1][d] > 2
    ) {
      priority[5] += 0.001 - sum
      sum = 0.001
    }
    // The side cameras see paint on the outside of the vessel. A hidden
    // inside wall should take its material from the inner top view.
    if (mesh.hollow && (c[0] - 0.5) * normals[j] + (c[2] - 0.5) * normals[j + 2] < -0.05 && sum < 0.06) {
      priority[4] += Math.max(0, 0.09 - sum)
    }
    if (soft && sum < 0.015) {
      const side = size[0] >= size[2] ? (c[2] > 0.5 ? 0 : 1) : c[0] > 0.5 ? 3 : 2
      priority[side] += 0.012 * (1 - smooth(sum / 0.015))
    }
    if (mesh.wheels) {
      const plan = mesh.wheels
      const along = plan.swap ? 2 : 0,
        across = 2 - along
      const flank = plan.swap ? (c[0] > 0.5 ? 3 : 2) : c[2] > 0.5 ? 0 : 1
      const y = cells[1] + 0.5 - plan.radius
      // Do not project the underbody or grille across a recessed wheel.
      if (Math.abs(y) < plan.radius && Math.abs(cells[across] - (n[across] - 1) * 0.5) > plan.track) {
        for (const wheel of plan.wheels) {
          if (Math.hypot(cells[along] - wheel.cx, y) < plan.radius * 0.92)
            priority[flank] += Math.abs(normals[j + across]) ** 2 * 4
        }
      }
    }
    if (guide?.zones) {
      const [l, t, r, b, w] = guide.frame
      const x = l + c[0] * (r - l),
        y = b - c[1] * (b - t),
        z = (c[2] - 0.5) * w
      for (const { box, fade, mix, adjust } of guide.zones) {
        const dist = Math.max(
          box[0] - x,
          x - box[1],
          box[2] - y,
          y - box[3],
          box[4] - Math.abs(z),
          Math.abs(z) - box[5],
          0
        )
        if (dist >= fade) continue
        const factor = smooth(1 - dist / fade)
        if (mix) {
          for (let f = 0; f < 6; f++) priority[f] *= 1 + (mix[f] - 1) * factor
          // A seventh value indicates a single broadside preference per flank.
          if (mix.length === 7) priority[z >= 0 ? 0 : 1] += mix[6] * factor
        }
        if (adjust) {
          const [f, sx, sy, dx, dy] = adjust,
            ci = v * 12 + 2 * f
          coords[ci] += ((coords[ci] - 0.5) * (sx - 1) + dx) * factor
          coords[ci + 1] += ((coords[ci + 1] - 0.5) * (sy - 1) + dy) * factor
        }
      }
    }
    if (guide?.estimated && guide.eyes) alignFace(guide.eyes, c, n, coords, v * 12, priority)
    sum = 0
    for (let f = 0; f < 6; f++) sum += priority[f]
    if (sum < 1e-15) {
      priority[c[2] > 0.5 ? 0 : 1] = 1
      sum = 1
    }
    for (let f = 0; f < 6; f++) weights[6 * v + f] = priority[f] / sum
  }
  diffuse(index, weights, 6, guide?.estimated ? 7 : soft ? 4 : 2, 0.68)
  return { weights, coords, confidence }
}

function rasterize(mesh, layout, values, ao, images, gains, sample, photos) {
  const { index } = mesh
  const { width: w, height: h, geometry: g } = layout
  const out = new Uint8ClampedArray(w * h * 4)
  const shadow = new Uint8Array(w * h)
  const finish = mesh.vehicle ? vehicleFinish(mesh) : null
  const authored = photos?.some((p) => p.roughness)
  const material = finish || authored ? new Uint8Array(w * h) : null
  const rgb = new Float64Array(3),
    projections = new Uint8Array(6)
  const { weights, coords } = values
  const { uv } = g
  for (let j = 0; j < index.length; j += 3) {
    const a = 2 * g.index[j],
      b = 2 * g.index[j + 1],
      c = 2 * g.index[j + 2]
    const x0 = uv[a] * w - 0.5,
      y0 = (1 - uv[a + 1]) * h - 0.5
    const x1 = uv[b] * w - 0.5,
      y1 = (1 - uv[b + 1]) * h - 0.5
    const x2 = uv[c] * w - 0.5,
      y2 = (1 - uv[c + 1]) * h - 0.5
    const t = x1 - x0,
      u = y1 - y0,
      v = x2 - x0,
      s = y2 - y0
    const D = t * s - u * v
    if (Math.abs(D) < 1e-9) continue
    const xa = Math.ceil(Math.min(x0, x1, x2) - 0.0001),
      xb = Math.floor(Math.max(x0, x1, x2) + 0.0001)
    const ya = Math.ceil(Math.min(y0, y1, y2) - 0.0001),
      yb = Math.floor(Math.max(y0, y1, y2) + 0.0001)
    const A = index[j],
      B = index[j + 1],
      C = index[j + 2]
    let count = 0
    for (let k = 0; k < 6; k++)
      if (weights[A * 6 + k] + weights[B * 6 + k] + weights[C * 6 + k] > 0.001) projections[count++] = k
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const beta = (s * (x - x0) - v * (y - y0)) / D
        if (beta < -0.0001 || beta > 1.0001) continue
        const gamma = (t * (y - y0) - u * (x - x0)) / D,
          alpha = 1 - beta - gamma
        if (gamma < -0.0001 || alpha < -0.0001) continue
        let r = 0,
          g = 0,
          b = 0,
          rough = 0,
          roughWeight = 0,
          total = 0
        for (let h = 0; h < count; h++) {
          const k = projections[h],
            a = A * 6 + k,
            b0 = B * 6 + k,
            c = C * 6 + k
          const coverage = weights[a] * alpha + weights[b0] * beta + weights[c] * gamma
          // A concentrated but continuous transition limits double edges
          // on stripes and engraved lettering at camera boundaries.
          const weight = coverage * (0.63 + 0.37 * coverage)
          if (weight < 0.001) continue
          const sx = coords[a * 2] * alpha + coords[b0 * 2] * beta + coords[c * 2] * gamma
          const sy = coords[a * 2 + 1] * alpha + coords[b0 * 2 + 1] * beta + coords[c * 2 + 1] * gamma
          sample(images[k], sx, sy, rgb)
          if (authored && photos[k].roughness) {
            const p = photos[k],
              box = mesh.boxes[k]
            const x = box.x + Math.floor(clamp(sx) * (box.w - 1) + 0.5)
            const y = box.y + Math.floor(clamp(sy) * (box.h - 1) + 0.5)
            const v = p.roughness[x + y * p.w]
            if (v) {
              rough += weight * v
              roughWeight += weight
            }
          }
          r += weight * rgb[0] * gains[k][0]
          g += weight * rgb[1] * gains[k][1]
          b += weight * rgb[2] * gains[k][2]
          total += weight
        }
        if (material)
          material[x + w * y] = Math.round(
            roughWeight > 0.001
              ? rough / roughWeight
              : finish
                ? finish[A] * alpha + finish[B] * beta + finish[C] * gamma
                : 224
          )
        shadow[x + w * y] = Math.round(255 * (ao[A] * alpha + ao[B] * beta + ao[C] * gamma))
        const scale = 1 / Math.max(0.001, total)
        const id = 4 * (x + w * y)
        out[id] = r * scale
        out[id + 1] = g * scale
        out[id + 2] = b * scale
        out[id + 3] = 255
      }
  }
  return { pixels: out, shadow, material }
}
// Glossy panels exaggerate stair steps left by discrete silhouette rows.
// Average only over connected faces and keep the original normal at creases.
function polishPanels({ index }, normals) {
  const avg = normals.slice()
  diffuse(index, avg, 3, 10, 0.68)
  for (let j = 0; j < normals.length; j += 3) {
    const dot = avg[j] * normals[j] + avg[j + 1] * normals[j + 1] + avg[j + 2] * normals[j + 2]
    const mix = smooth((dot - 0.71) / 0.24)
    for (let a = j; a < j + 3; a++) normals[a] += mix * (avg[a] - normals[a])
    const length = Math.hypot(normals[j], normals[j + 1], normals[j + 2]) || 1
    for (let a = j; a < j + 3; a++) normals[a] /= length
  }
}
export function bakeSurface(mesh, photos, options, progress = () => {}) {
  const fine = options.resolution >= 200,
    medium = options.resolution >= 128
  const soft = !!mesh.guide || mesh.curved || options.shape === 'organic' || options.shape === 'wildlife'
  const sourceDensity = Math.max(...mesh.boxes.map((b) => Math.max(b.w, b.h)))
  const high = fine && options.high
  const density = high
    ? Math.min(3200, Math.max(1550, sourceDensity * 2))
    : fine
      ? Math.min(2200, Math.max(970, sourceDensity * 1.45))
      : medium
        ? 840
        : 510
  const directions = makeNormals(mesh)
  if (mesh.vehicle) polishPanels(mesh, directions.normals)
  const layout = chartLayout(mesh, directions, density, high ? 4096 : fine ? 3072 : medium ? 2048 : 1280)
  if (!layout) return null
  const { geometry, width, height, pad } = layout
  if (mesh.building || options.shape === 'hard') planarNormals(geometry)
  progress(83, 'Testing camera visibility')
  const projections = projection(mesh, directions.normals, photos, soft)
  progress(86, 'Tracing contact shading')
  const ao = ambient(mesh, directions.normals)
  diffuse(mesh.index, ao, 1, 4, 0.72)
  progress(90, 'Blending surface color')
  const images = photos.map((p, i) => photoPixels(p, mesh.boxes[i]))
  const gains =
    options.balance === false
      ? images.map(() => [1, 1, 1])
      : balanceViews(images, projections, directions.normals)
  if (options.refine !== false && medium)
    registerSeams(mesh, images, projections, directions.normals, gains)
  const { pixels, shadow, material } = rasterize(
    mesh,
    layout,
    projections,
    ao,
    images,
    gains,
    high ? detailSampler() : sampleRGB,
    options.roughnessHints === false ? null : photos
  )
  progress(95, 'Filling texture margins')
  extrude(pixels, width, height, pad + 1)
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) {
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 90
      pixels[i + 3] = 255
    }
  }
  const support = estimateCoverage(mesh, projections.confidence, layout.unique)
  return {
    geometry,
    support,
    width,
    height,
    pixels,
    shadow,
    material,
    gains,
    pad,
    chartCount: layout.count,
  }
}
