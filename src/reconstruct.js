import { layerHit, cutLayers } from './layers.js'
import { parallelSections } from './paired.js'
import { roundEnvelope, supportShelf, pedestal } from './envelope.js'
import { attachedProfile, recoverRidges, connectStrands } from './appendages.js'
import { blocks } from './blocks.js'
import { wingField } from './winged.js'
import { facadeInsets } from './architecture.js'
import { frameField } from './frame.js'
import { vessel } from './vessel.js'
import { landmarks, muzzleHeight } from './muzzle.js'
import { eyes, fitEyes } from './eyes.js'
import { sculpted, sculpture, spans } from './sections.js'
import { detectWheels, wheelField, bodyPanel } from './wheels.js'
import { fitGradients, cutTracker, carveLocal } from './gradient.js'
import { inferRecess, gradientRecess } from './relief.js'
import { alignIntervals, ellipseFit, cleanField } from './registration.js'
import { estimateAnimal } from './quadruped.js'
import { guideSize, anatomyField, fitAnatomy } from './anatomy.js'
import { organic } from './organic.js'
import { bounds, views } from './images.js'
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js'

const axes = [
  [0, 1],
  [2, 1],
  [0, 2],
]
const normalAxes = [2, 0, 1]
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const avg = (a, b) => (a + b) * 0.5
// Solve the six log aspect ratios for the three extents, up to a common scale.
export function dimensions(boxes) {
  const r = boxes.map((b) => Math.log(b.w / b.h))
  const xy = avg(r[0], r[1]),
    zy = avg(r[2], r[3]),
    xz = avg(r[4], r[5])
  const error = (xy - zy - xz) / 3
  const d = [Math.exp(xy - error), 1, Math.exp(zy + error)]
  return d.map((a) => a / Math.max(...d))
}
function sample(p, b, i, u, v) {
  const x = Math.floor(b.x + b.w * (views[i][1] > 0 ? u : 1 - u))
  const y = Math.floor(b.y + b.h * (views[i][2] > 0 ? v : 1 - v))
  return y * p.w + x
}
// Two chamfer sweeps give sub-voxel interpolation a metric near the outline.
function distance(mask, w, h) {
  const d = new Float32Array(mask.length)
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 1e4 : 0
  for (let pass = 0; pass < 2; pass++) {
    const s = pass ? -1 : 1
    for (let k = 0; k < d.length; k++) {
      const i = pass ? d.length - 1 - k : k
      if (!d[i]) continue
      if (i < w || i >= d.length - w || i % w === 0 || i % w === w - 1) {
        d[i] = 1
        continue
      }
      d[i] = Math.min(
        d[i],
        1 + d[i - s],
        1 + d[i - w * s],
        Math.SQRT2 + Math.min(d[i - w * s + 1], d[i - w * s - 1])
      )
    }
  }
  return d
}
function plane(photos, boxes, n, i) {
  const [a, b] = axes[i >> 1],
    w = n[a],
    h = n[b],
    mask = new Uint8Array(w * h),
    coverage = new Float32Array(w * h),
    surface = photos[i].surface ? new Float32Array(w * h).fill(Infinity) : null,
    layered = !!photos[i].layerB,
    gapNear = layered ? new Float32Array(w * h) : null,
    gapFar = layered ? new Float32Array(w * h) : null,
    inset = photos[i].depth ? new Float32Array(w * h) : null
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let nearest = 0,
        furthest = 256,
        depthSum = 0,
        valid = 0,
        sum = 0,
        depth = 0
      for (let u = 0; u < 5; u++)
        for (let v = 0; v < 5; v++) {
          const k = sample(photos[i], boxes[i], i, (x + (u + 0.5) / 5) / w, (y + (v + 0.5) / 5) / h)
          sum += photos[i].mask[k]
          if (surface && photos[i].mask[k] && photos[i].surface[k]) {
            const v = photos[i].surface[k]
            nearest = Math.max(nearest, v)
            furthest = Math.min(furthest, v)
            depthSum += v
            valid++
          }
          if (inset) depth += photos[i].depth[k]
        }
      const pixel = x + y * w
      mask[pixel] = +(sum >= 13)
      coverage[pixel] = sum / 25
      if (layered && nearest) {
        const p = photos[i],
          len = n[normalAxes[i >> 1]]
        const k = sample(p, boxes[i], i, (x + 0.5) / w, (y + 0.5) / h)
        const r = p.surface[k],
          g = p.layerG[k],
          b = p.layerB[k]
        surface[pixel] = len * (r && p.mask[k] ? layerHit(r, g, b) : (nearest - 1) / 254)
        if (b && p.mask[k]) {
          gapNear[pixel] = (len * (g - 1)) / 254
          gapFar[pixel] = (len * (b - 1)) / 254
        }
      } else if (surface && nearest) {
        // Average quantization noise on a continuous surface, keep the
        // foreground envelope when a sample straddles an occlusion.
        const len = n[normalAxes[i >> 1]]
        const value = (nearest - furthest) * len > 3 * 254 ? nearest : depthSum / valid
        surface[pixel] = ((value - 1) / 254) * len + 0.22
      }
      if (inset) inset[pixel] = depth / (25 * 255)
    }
  const inside = distance(mask, w, h),
    outside = distance(
      mask.map((x) => 1 - x),
      w,
      h
    )
  // Partial pixels carry an edge offset to marching cubes.
  const sdf = inside.map((d, k) =>
    coverage[k] > 0 && coverage[k] < 1 ? coverage[k] - 0.5 : d ? d - 0.5 : 0.5 - outside[k]
  )
  return { w, h, mask, sdf, a, b, inset, surface, gapNear, gapFar }
}
function pair(planes, i, slack, align) {
  const { a, b, w, h, sdf } = planes[i],
    opp = planes[i + 1].sdf
  const data = sdf.map((d, k) => Math.min(Math.max(d, opp[k]), Math.min(d, opp[k]) + slack))
  const shifts = align ? alignIntervals(planes[i], planes[i + 1], data) : null
  return {
    a,
    b,
    w,
    h,
    data,
    shifts,
    depth: [new Int32Array(w * h).fill(-1), new Int32Array(w * h).fill(1e6)],
  }
}
// Only round an inferred cross section when the end view supplies evidence:
// a matching elliptical silhouette or a strong continuous elliptical image edge.
function ellipseEvidence(photo, box, i, n, cx, cy, rx, ry) {
  const [a, b] = axes[i >> 1]
  let outline = 0,
    edges = 0,
    valid = 0
  for (let k = 0; k < 64; k++) {
    const angle = ((k + 0.5) * Math.PI) / 32
    const point = (t) => {
      const u = (cx + 0.5 + Math.cos(angle) * rx * t) / n[a],
        v = (cy + 0.5 + Math.sin(angle) * ry * t) / n[b]
      if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return -1
      return sample(photo, box, i, u, v)
    }
    const inner = point(0.93),
      outer = point(1.07)
    if (inner < 0 || !photo.mask[inner]) continue
    valid++
    if (outer < 0 || !photo.mask[outer]) {
      outline++
      continue
    }
    let contrast = 0
    for (let c = 0; c < 3; c++)
      contrast += Math.abs(photo.rgba[inner * 4 + c] - photo.rgba[outer * 4 + c])
    if (contrast > 130) edges++
  }
  return valid >= 57 && (outline >= 56 || edges + outline >= 57)
}

function profiles(n, pairs, photos, boxes, shape, planes) {
  const rules = []
  if (shape === 'hard') return rules
  const preferred = [0, 1, 2].map((i) =>
    Math.min(ellipseFit(planes[2 * i]), ellipseFit(planes[2 * i + 1]))
  )
  const best = preferred.indexOf(Math.max(...preferred))
  const order = preferred[best] > 0.943 ? [best, ...[0, 1, 2].filter((j) => j !== best)] : [0, 1, 2]
  for (const face of order) {
    const [a, b] = axes[face],
      axis = normalAxes[face]
    if (shape !== 'auto' && shape !== 'xyz'[axis]) continue
    const getSpans = (j) =>
      spans(
        pairs.find((p) => [p.a, p.b].includes(j) && [p.a, p.b].includes(axis)),
        axis,
        n
      )
    const u = getSpans(a),
      v = getSpans(b),
      cache = new Map()
    const hasEllipse = (cx, cy, rx, ry) => {
      const key = [cx, cy, rx, ry].join(',')
      if (!cache.has(key))
        cache.set(
          key,
          [2 * face, 2 * face + 1].some((i) =>
            ellipseEvidence(photos[i], boxes[i], i, n, cx, cy, rx, ry)
          )
        )
      return cache.get(key)
    }
    const full = [(n[a] - 1) / 2, (n[b] - 1) / 2, n[a] / 2, n[b] / 2]
    const round = shape !== 'auto' || preferred[face] > 0.943 || hasEllipse(...full)
    const slices = u.map(([cx, rx], k) => {
      const [cy, ry] = v[k]
      if (rx <= 0 || ry <= 0) return null
      if (round || (Math.min(rx, ry) > 6 && hasEllipse(cx, cy, rx, ry))) return [cx, cy, rx, ry]
      return null
    })
    // Preserve concentric stepped rims whose inner edges have weaker contrast.
    if (!round) {
      for (const dir of [1, -1])
        for (let j = 1; j < slices.length; j++) {
          const k = dir > 0 ? j : slices.length - 1 - j,
            prev = slices[k - dir]
          if (!prev || slices[k]) continue
          const [cx, rx] = u[k],
            [cy, ry] = v[k]
          if (
            Math.abs(cx - prev[0]) + Math.abs(cy - prev[1]) < 2 &&
            rx > 0 &&
            ry > 0 &&
            Math.abs(rx - prev[2]) + Math.abs(ry - prev[3]) < Math.max(4, (rx + ry) * 0.09)
          )
            slices[k] = [cx, cy, rx, ry]
        }
    }
    // A low round base with a textured, tapering crown can have
    // single split rows. Keep its envelope to prevent square shelves.
    // The original silhouettes still preserve through openings.
    const dome =
      axis === 1 &&
      preferred[face] > 0.88 &&
      n[axis] < 0.6 * Math.min(n[a], n[b]) &&
      (round || slices.filter(Boolean).length > 0.52 * n[axis])
    if (shape === 'auto')
      for (let k = 0; k < slices.length; k++) {
        const [cx, rx, split] = u[k],
          [cy, ry, gap] = v[k]
        if (dome && rx > 0.5 && ry > 0.5) slices[k] = [cx, cy, rx, ry]
        else if (split || gap) slices[k] = null
      }
    if (slices.some(Boolean)) rules.push({ axis, a, b, slices })
    // One principal axis is sufficient for a sphere or ellipsoid.
    if (round) break
  }
  return rules
}

export function reconstruct(
  photos,
  {
    resolution = 152,
    rounding = undefined,
    shape = 'auto',
    slack = 0,
    ratio = null,
    inspect = null,
    shading = false,
    neural = null,
    gradient = false,
    legacy = false,
    reverse = false,
    strength = 1,
    wall = 0.055,
  } = {},
  progress = () => {}
) {
  if (photos.length !== 6 || photos.some((p) => !p)) throw Error('Add all six views to build a model.')
  const boxes = photos.map((p, i) => {
    try {
      return bounds(p)
    } catch (e) {
      throw Error(views[i][0] + ' — ' + e.message)
    }
  })
  if (
    ratio &&
    (!Array.isArray(ratio) || ratio.length !== 3 || ratio.some((v) => !Number.isFinite(v) || v <= 0))
  )
    throw Error('Enter positive width, height and depth.')
  let guide = shape === 'wildlife' ? photos.find((p) => p.anatomy)?.anatomy : null
  if (guide) ratio = ratio || guideSize(guide)
  const size = ratio ? ratio.map((v) => v / Math.max(...ratio)) : dimensions(boxes)
  const voxel = shape === 'blocks'
  if (voxel) resolution = resolution >= 320 ? 128 : resolution >= 200 ? 96 : resolution >= 128 ? 64 : 32
  const adaptive = shape === 'auto' && !photos.some((p) => p.surface)
  // Prevent extremely flat subjects from collapsing onto just a few
  // layers. Nonuniform spacing preserves the measured proportions.
  const flat = adaptive && Math.min(...size) < 0.09
  const density = clamp(resolution, 32, 320)
  const n = size.map((v) =>
    Math.max(adaptive ? Math.min(24, Math.ceil(resolution * 0.2)) : 4, Math.round(v * density))
  )
  const scale = n.map((v, i) => size[i] / v)
  progress(12, 'Aligning silhouettes')
  const planes = photos.map((_, i) => plane(photos, boxes, n, i))
  const useDepth = (shape === 'auto' || shape === 'vehicle') && planes.some((p) => p.surface)
  // Two measured surfaces can coincide on thin leaves, feathers, straps
  // and open scans. Give a confirmed thin span at least one sample across
  // its width. Leave thick, closed regions at the original sub-voxel depth.
  if (useDepth)
    for (const i of [0, 2, 4]) {
      const a = planes[i].surface,
        b = planes[i + 1].surface
      if (!a || !b) continue
      const L = n[normalAxes[i >> 1]]
      for (let k = 0; k < a.length; k++) {
        const width = a[k] + b[k] - L
        if (width >= 1.85 || width < -0.95) continue
        const extra = (1.85 - width) * 0.5
        a[k] += extra
        b[k] += extra
      }
    }
  const pairs = [0, 2, 4].map((i) =>
    pair(
      planes,
      i,
      slack,
      !voxel && !useDepth && !guide && shape !== 'hard' && shape !== 'wildlife' && shape !== 'organic'
    )
  )
  if (adaptive && !flat)
    for (let i = 0; i < 3; i++) recoverRidges(planes[2 * i], planes[2 * i + 1], pairs[i])
  if (shape === 'wildlife' && !guide) {
    const height = muzzleHeight(photos, boxes)
    const nose = landmarks(photos, boxes, height)
    guide = estimateAnimal(pairs, n, nose)
    if (guide && height) fitEyes(guide, n, eyes(photos, boxes, nose, height), height)
  }
  const wings = shape === 'winged' ? wingField(pairs, planes, n, photos, boxes) : null
  const building = shape === 'building'
  const insets = building ? facadeInsets(photos, boxes, planes, n) : null
  const round = !guide && (shape === 'organic' || shape === 'wildlife') ? organic(pairs, n) : null
  const body = guide ? fitAnatomy(anatomyField(guide, n), n, planes, guide.estimated) : null
  const wheels =
    (shape === 'auto' || shape === 'vehicle') && !useDepth
      ? detectWheels(pairs, photos, boxes, n, shape === 'vehicle')
      : null
  const vehicle = !!wheels || (shape === 'vehicle' && !useDepth)
  const attached = adaptive && !flat && !wheels ? attachedProfile(pairs, n) : null
  if (attached) connectStrands(pairs, planes, n)
  const rules =
    body || round || useDepth || attached || vehicle
      ? []
      : profiles(n, pairs, photos, boxes, shape, planes)
  const shell = shape === 'vessel' ? vessel(pairs, n, wall) : null
  const panel = vehicle ? bodyPanel(pairs, n) : null
  const tires = wheels ? wheelField(wheels, n) : null
  const axial = rules.find((r) => r.slices.filter(Boolean).length > r.slices.length * 0.87)
  const curved =
    shape === 'sculpt' ||
    (shape === 'auto' &&
      !useDepth &&
      !wheels &&
      !attached &&
      (axial ? axial.axis === 1 && axial.slices.some((r) => !r) : sculpted(pairs, n)))
  const frame =
    shape === 'auto' && !wheels && !useDepth && !curved && !attached ? frameField(pairs, n, rules) : null
  const carving = curved ? sculpture(pairs, n) : null
  const repeated =
    adaptive && !flat && !wheels && !frame && !attached && !curved && !rules.length
      ? parallelSections(pairs, n)
      : null
  const foot =
    adaptive && !repeated && !wheels && !frame && !attached && !curved && !rules.length
      ? pedestal(pairs, n)
      : null
  const [front, back, left, right, top, bottom] = planes.map((p) => p.surface)
  const [nx, ny, nz] = n,
    w = nx + 2,
    h = ny + 2,
    stride = w * h
  const field = new Float32Array(stride * (nz + 2)).fill(-0.5)
  progress(26, 'Carving volume')
  let volume = 0
  const q = [0, 0, 0]
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const xy = x + y * nx,
          zy = z + y * nz,
          xz = x + z * nx
        let d = Math.min(pairs[0].data[xy], pairs[1].data[zy], pairs[2].data[xz])
        if (panel && d > 0) d = panel(x, y, z, d)
        if (wings) d = wings(x, y, z)
        if (body) d = body[x + nx * (y + ny * z)]
        if (d > 0 && round) d = Math.min(d, round(xy, zy, xz))
        if (d > 0 && useDepth) {
          if (front) d = Math.min(d, front[xy] - z - 0.5)
          if (back) d = Math.min(d, back[xy] - nz + z + 0.5)
          if (left) d = Math.min(d, left[zy] - nx + x + 0.5)
          if (right) d = Math.min(d, right[zy] - x - 0.5)
          if (top) d = Math.min(d, top[xz] - y - 0.5)
          if (bottom) d = Math.min(d, bottom[xz] - ny + y + 0.5)
        }
        if (d > -2 && rules.length) {
          q[0] = x
          q[1] = y
          q[2] = z
          for (const { axis, a, b, slices } of rules) {
            const r = slices[q[axis]]
            if (!r) continue
            const [cx, cy, rx, ry] = r
            const dist = Math.sqrt(((q[a] - cx) / rx) ** 2 + ((q[b] - cy) / ry) ** 2)
            d = Math.min(d, (1 - dist) * Math.min(rx, ry))
          }
        }
        if (carving && d > 0 && !axial?.slices[y]) d = Math.min(d, carving(xy, zy))
        if (attached && d > 0) d = Math.min(d, attached(x, y, z))
        if (shell && d > 0) d = Math.min(d, shell(x, y, z))
        if (foot && d > 0) d = Math.min(d, foot.field(x, y, z))
        if (repeated && d > 0) d = Math.min(d, repeated(x, y, z))
        if (frame && d > 0) d = Math.min(d, frame(x, y, z))
        if (tires) d = tires(x, y, z, d)
        field[x + 1 + (y + 1) * w + (z + 1) * stride] = d >= 0 ? Math.max(0.035, d) : Math.min(-0.035, d)
        if (d >= 0) {
          volume++
          record(pairs[0], xy, z)
          record(pairs[1], zy, x)
          record(pairs[2], xz, y)
        }
      }
  // Reject speculative rounding when it contradicts a substantial part
  // of an agreed silhouette, e.g. the rectangular plinth of a bust.
  if (adaptive && (carving || attached || repeated || rules.length) && !wheels && !frame) {
    const lost = pairs.some((p) => {
      let area = 0,
        miss = 0
      for (let i = 0; i < p.data.length; i++)
        if (p.data[i] > 0) {
          area++
          if (p.depth[0][i] < 0) miss++
        }
      return area > 0 && miss > 0.085 * area
    })
    if (lost)
      return reconstruct(
        photos,
        {
          resolution,
          shape: 'hard',
          ratio,
          slack,
          inspect,
          shading,
          neural,
          gradient,
          legacy,
          reverse,
          strength,
          wall,
        },
        progress
      )
  }
  const gapCount =
    useDepth && planes.some((p) => p.gapNear) ? cutLayers(field, planes, pairs, n, w, stride) : 0
  if (insets) {
    for (let i = 0; i < 4; i++) {
      const [hi, lo] = pairs[i >> 1].depth
      const stroke = planes[i].inset || new Float32Array(hi.length)
      for (let k = 0; k < hi.length; k++) {
        if (hi[k] < 0) continue
        stroke[k] = Math.max(stroke[k], Math.min(0.1, insets[i][k] / (hi[k] - lo[k] + 1)))
      }
      planes[i].inset = stroke
    }
  }
  let gradientViews = 0,
    gradientReport = null,
    localVotes = null,
    tracker = null
  if ((gradient || neural) && !useDepth && strength > 0) {
    progress(37, gradient ? 'Fitting six relative depth maps' : 'Combining local depth estimates')
    // An ellipse confirmed from an end view is stronger evidence of
    // curvature than a depth gradient estimated from shading.
    const confidence = vehicle
      ? 0.26
      : axial || shell
        ? 0.12
        : curved
          ? 0.54
          : body || round
            ? 0.42
            : frame
              ? 0.86
              : 1
    const fit =
      gradient && !legacy ? fitGradients(photos, boxes, planes, pairs, n, strength, reverse) : null
    gradientReport = fit?.reports
    const fitted = fit
      ? fit.insets
      : gradient
        ? photos.map((photo, i) =>
            gradientRecess(photo, boxes[i], i, planes[i], pairs[i >> 1], n, strength, reverse)
          )
        : []
    // Require a majority. A strong opposite pair and a single borderline map can distort elongated objects.
    const accepted = fitted.filter(Boolean).length
    if (gradientReport?.some((f) => f?.mode === 'Local')) {
      // Local fits constrain only the parts of the volume confirmed from
      // a second direction. Count before merging in manual edits.
      localVotes = new Uint8Array(field.length)
      for (let i = 0; i < 6; i++) {
        if (!fitted[i]) continue
        const { w: cols, a, b } = planes[i],
          step = [1, w, stride],
          axis = normalAxes[i >> 1]
        const fromMax = [true, false, false, true, true, false][i]
        const [high, low] = pairs[i >> 1].depth
        for (let k = 0; k < fitted[i].length; k++) {
          if (!fitted[i][k]) continue
          const base = 1 + w + stride + (k % cols) * step[a] + Math.floor(k / cols) * step[b]
          const amount = (high[k] - low[k] + 1) * fitted[i][k]
          for (let j = 0; j + 0.5 < amount; j++)
            localVotes[base + (fromMax ? high[k] - j : low[k] + j) * step[axis]] |= 1 << i
        }
      }
    }
    if (fit || accepted >= 4) gradientViews = accepted
    if (fit && accepted) tracker = cutTracker(n, w, stride, volume)
    for (let i = 0; i < 6; i++) {
      if (gradient && (!gradientViews || !fitted[i])) continue
      const predicted = gradient
        ? fitted[i]
        : inferRecess(neural[i], boxes[i], i, planes[i], pairs[i >> 1], n, strength * confidence)
      if (gradientReport?.[i]?.mode === 'Local') continue
      if (tracker) planes[i].prediction = predicted
      const painted = planes[i].inset
      planes[i].inset = painted ? painted.map((d, j) => Math.max(d, predicted[j])) : predicted
    }
  }
  if (localVotes) carveLocal(field, localVotes, w, stride, tracker)
  // Each stroke consumes a fraction of the occupied ray, from that camera.
  // Keep the original depth maps until all strokes are applied, making view
  // order irrelevant. Reproject once to measure the actual carved result.
  if (planes.some((p) => p.inset)) {
    progress(39, 'Carving surface detail')
    for (let i = 0; i < 6; i++) {
      const { inset, prediction, w: cols, a, b } = planes[i]
      if (!inset) continue
      const f = i >> 1,
        axis = normalAxes[f],
        fromMax = [true, false, false, true, true, false][i]
      const [high, low] = pairs[f].depth,
        step = [1, w, stride]
      for (let k = 0; k < inset.length; k++) {
        if (high[k] < 0 || !inset[k]) continue
        const base = 1 + w + stride + (k % cols) * step[a] + Math.floor(k / cols) * step[b]
        const amount = (high[k] - low[k] + 1) * inset[k]
        for (let j = 0; j < Math.ceil(amount) + 1; j++) {
          const at = base + (fromMax ? high[k] - j : low[k] + j) * step[axis]
          const dist = j + 0.5 - amount
          if (
            dist < 0 &&
            field[at] > 0 &&
            prediction &&
            j + 0.5 < (high[k] - low[k] + 1) * prediction[k]
          )
            tracker.record(at)
          field[at] = Math.min(field[at], dist < 0 ? Math.min(-0.035, dist) : Math.max(0.035, dist))
        }
      }
    }
  }
  const fills = pairs.map((p) => p.data.reduce((a, v) => a + Number(v > 0), 0) / p.data.length)
  const largest = Math.max(...n)
  const radius =
    (rounding ?? (Math.max(...fills) > 0.78 ? 0 : Math.min(...fills) < 0.55 ? 0.067 : 0.04)) * largest
  const baseRows = supportShelf(pairs)
  const rounded =
    adaptive &&
    !wheels &&
    !frame &&
    !flat &&
    !attached &&
    !curved &&
    !rules.length &&
    !repeated &&
    radius >= 2 &&
    roundEnvelope(field, n, radius, 0.485, foot?.count || baseRows)
  const removed =
    !voxel && !useDepth && shape !== 'hard' ? cleanField(field, w, stride, volume, !!wings) : 0
  if (gapCount || localVotes || rounded || removed || planes.some((p) => p.inset)) {
    volume = 0
    for (const p of pairs) {
      p.depth[0].fill(-1)
      p.depth[1].fill(1e6)
    }
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          if (field[x + 1 + (y + 1) * w + (z + 1) * stride] <= 0) continue
          volume++
          record(pairs[0], x + y * nx, z)
          record(pairs[1], z + y * nz, x)
          record(pairs[2], x + z * nx, y)
        }
  }
  if (volume < 8) throw Error('Almost no overlap. Check orientation and masks, or enable tolerance.')
  const differences = []
  const scores = planes.map(({ mask }, i) => {
    const seen = pairs[i >> 1].depth[0]
    differences.push(mask.map((m, k) => m + 2 * Number(seen[k] >= 0)))
    let both = 0,
      either = 0
    for (let j = 0; j < mask.length; j++) {
      if (mask[j] && seen[j] >= 0) both++
      if (mask[j] || seen[j] >= 0) either++
    }
    return both / Math.max(1, either)
  })
  if (inspect) inspect(field, n, w, stride)
  progress(50, 'Extracting surface')
  const { position, index } = voxel ? blocks(field, n, w, stride) : march(field, w, h, nz + 2)
  progress(70, voxel ? 'Joining block faces' : 'Smoothing mesh')
  if (!voxel)
    smooth(
      position,
      index,
      shape === 'hard' || building
        ? 2
        : wings || body || round || useDepth || carving || shell || vehicle || gradientViews
          ? 10
          : 5,
      vehicle
    )
  for (let i = 0; i < position.length; i++)
    position[i] = (position[i] - (n[i % 3] + 1) * 0.5) * scale[i % 3]
  return {
    position,
    index,
    size,
    scores,
    differences,
    volume: volume * scale[0] * scale[1] * scale[2],
    boxes,
    n,
    depth: pairs.map((p) => p.depth),
    guide,
    wheels,
    vehicle,
    gradientViews,
    gradientReport,
    gradientCuts: tracker?.data,
    gapCount,
    curved: curved || !!wings,
    winged: !!wings,
    building,
    frame: !!frame,
    hollow: !!shell,
    attached: !!attached,
    rounded,
    repeated: !!repeated,
    occupancy: shading ? field : null,
    shifts: wheels ? [null, null, null] : pairs.map((p) => p.shifts),
    roundAxis: rules.length === 1 ? rules[0].axis : null,
  }
}
function record(p, i, v) {
  p.depth[0][i] = Math.max(p.depth[0][i], v)
  p.depth[1][i] = Math.min(p.depth[1][i], v)
}

// Share every edge crossing. Only two planes of vertex indices need to be live.
function march(field, w, h, l) {
  const s = w * h,
    offset = [0, 1, w + 1, w, s, s + 1, s + w + 1, s + w]
  const low = [0, 1, 3, 0, 4, 5, 7, 4, 0, 1, 2, 3],
    axis = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2]
  const step = [1, w, s],
    cache = new Int32Array(6 * s).fill(-1),
    ids = new Uint32Array(12)
  const position = [],
    index = []
  for (let z = 0; z < l - 1; z++) {
    const reuse = ((z + 1) % 2) * s * 3
    cache.fill(-1, reuse, reuse + s * 3)
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const base = x + w * y + s * z
        let bits = 0
        for (let k = 0; k < 8; k++) if (field[base + offset[k]] > 0) bits |= 1 << k
        const edges = edgeTable[bits]
        if (!edges) continue
        for (let e = 0; e < 12; e++)
          if (edges & (1 << e)) {
            const k = low[e],
              a = axis[e],
              i = base + offset[k],
              key = (i % (2 * s)) * 3 + a
            if (cache[key] === -1) {
              const t = field[i] / (field[i] - field[i + step[a]])
              cache[key] = position.length / 3
              position.push(
                x + Number(k % 4 === 1 || k % 4 === 2) + (a === 0 ? t : 0),
                y + Number(k % 4 >= 2) + (a === 1 ? t : 0),
                z + Number(k >= 4) + (a === 2 ? t : 0)
              )
            }
            ids[e] = cache[key]
          }
        for (let i = bits * 16; triTable[i] >= 0; i += 3)
          index.push(ids[triTable[i]], ids[triTable[i + 2]], ids[triTable[i + 1]])
        if (index.length > 3600000) throw Error('Mesh too complex. Clean the masks or reduce detail.')
      }
  }
  return { position: new Float32Array(position), index: new Uint32Array(index) }
}
function smooth(p, index, passes, panel = false) {
  const sum = new Float32Array(p.length),
    count = new Uint32Array(p.length / 3)
  for (const i of index) count[i]++
  // Quantized profile steps can break up a long vehicle reflection. Use
  // a limited extra fairing pass with a sub-cell displacement budget.
  let original
  for (let k = 0; k < passes * 2 + (panel ? 14 : 0); k++) {
    if (k === passes * 2) original = p.slice()
    sum.fill(0)
    for (let j = 0; j < index.length; j++) {
      const a = index[j] * 3,
        b = index[j % 3 === 2 ? j - 2 : j + 1] * 3
      for (let c = 0; c < 3; c++) sum[a + c] += p[b + c]
    }
    const weight = original ? 0.52 : k % 2 ? -0.51 : 0.55
    for (let j = 0; j < p.length; j++) p[j] += weight * (sum[j] / count[Math.floor(j / 3)] - p[j])
  }
  if (original) {
    for (let j = 0; j < p.length; j += 3) {
      const delta = Math.hypot(
        p[j] - original[j],
        p[j + 1] - original[j + 1],
        p[j + 2] - original[j + 2]
      )
      // Preserve narrow mirror stalks, rims and hard corners.
      const blend = 1 / (1 + (delta / 0.83) ** 4)
      for (let i = j; i < j + 3; i++) p[i] = original[i] + blend * (p[i] - original[i])
    }
  }
}
