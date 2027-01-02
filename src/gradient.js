import { views } from './images.js'

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))

// Sample depth with its confidence in one pass. Zero confidence excludes a
// pixel from calibration and from filtering across an occlusion boundary.
function samples(p, box, i, w, h, reverse) {
  const d = new Float32Array(w * h),
    conf = new Float32Array(w * h)
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++, k++) {
      const u = box.x + (box.w * ((views[i][1] > 0 ? x : w - 1 - x) + 0.5)) / w - 0.5
      const v = box.y + (box.h * ((views[i][2] > 0 ? y : h - 1 - y) + 0.5)) / h - 0.5
      const l = Math.floor(u),
        t = Math.floor(v)
      let sum = 0,
        weight = 0
      for (let r = t; r <= t + 1; r++)
        for (let c = l; c <= l + 1; c++) {
          const j = c + r * p.w
          if (r < 0 || r >= p.h || c < 0 || c >= p.w || !p.mask[j] || !p.gradient[j]) continue
          const f =
            (1 - Math.abs(c - u)) * (1 - Math.abs(r - v)) * (p.certainty ? p.certainty[j] / 255 : 1)
          weight += f
          sum += f * (reverse ? p.gradient[j] - 1 : 255 - p.gradient[j])
        }
      if (weight > 0.01) {
        d[k] = sum / (254 * weight)
        conf[k] = weight
      }
    }
  // Range filtering avoids pulling a nearer mirror or limb into the body.
  const value = d.slice()
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const k = x + y * w
      if (!conf[k]) continue
      let s = 0,
        t = 0
      for (let j = k - w; j <= k + w; j += w)
        for (let a = j - 1; a <= j + 1; a++) {
          const weight = conf[a] / (1 + ((d[k] - d[a]) / 0.045) ** 2)
          t += weight
          s += weight * d[a]
        }
      value[k] = s / t
    }
  return { value, conf }
}

// A solid formed from silhouettes generally sticks out in front of the
// actual surface. Fit the upper conditional quantile of its distance using
// iteratively reweighted least squares, so recesses don't flatten the fit.
function fit(x, y, c, ids) {
  let scale = 0,
    bias = 0,
    corr = 0
  for (let pass = 0; pass <= 10; pass++) {
    let sx = 0,
      sy = 0,
      xx = 0,
      xy = 0,
      yy = 0,
      sw = 0
    for (const k of ids) {
      const a = x[k],
        b = y[k],
        e = b - (scale * a + bias)
      const w = pass ? (c[k] * (e > 0 ? 0.85 : 0.15)) / Math.sqrt(1 + e * e) : c[k]
      sx += w * a
      sy += w * b
      xx += w * a * a
      xy += w * a * b
      yy += w * b * b
      sw += w
    }
    const varX = xx - (sx * sx) / sw,
      cov = xy - (sx * sy) / sw
    if (varX < sw * 0.00025) return null
    if (!pass) corr = cov / Math.sqrt(Math.max(1e-8, varX * (yy - (sy * sy) / sw)))
    scale = cov / varX
    bias = (sy - scale * sx) / sw
  }
  return { scale, bias, corr }
}

// Each row and column must touch the projecting outline of a perpendicular
// camera. Re-anchor at its nearest point to cancel large-scale drifts.
function scanLines(length, index, value, dist, conf, ids, model) {
  const near = new Float32Array(length).fill(2),
    bound = new Float32Array(length).fill(Infinity)
  for (let k = 0; k < dist.length; k++) {
    if (conf[k] < 0.12 || dist[k] < 0) continue
    const j = index(k)
    near[j] = Math.min(near[j], value[k])
    bound[j] = Math.min(bound[j], dist[k])
  }
  const errors = []
  for (let j = 0; j < length; j++)
    if (near[j] < 2) errors.push(Math.abs(near[j] * model.scale + model.bias - bound[j]))
  let xx = 0,
    xy = 0,
    sx = 0,
    sy = 0,
    yy = 0,
    n = 0
  for (const k of ids) {
    const j = index(k),
      x = value[k] - near[j],
      y = dist[k] - bound[j],
      c = conf[k]
    xx += x * x * c
    xy += x * y * c
    yy += y * y * c
    sx += x * c
    sy += y * c
    n += c
  }
  const score =
    (xy - (sx * sy) / n) / Math.sqrt(Math.max(1e-8, (xx - (sx * sx) / n) * (yy - (sy * sy) / n)))
  return {
    errors,
    score,
    scale: xy / Math.max(xx, 0.01),
    at(k, slope) {
      const j = index(k)
      return bound[j] + (value[k] - near[j]) * slope
    },
  }
}
function calibrate(p, box, i, plane, pair, n, reverse) {
  const { w, h, sdf } = plane,
    [high, low] = pair.depth
  const L = n[[2, 2, 0, 0, 1, 1][i]],
    positive = [true, false, false, true, true, false][i]
  const { value, conf } = samples(p, box, i, w, h, reverse)
  const dist = high.map((a, k) => (a < 0 ? -1 : positive ? L - 1 - a : low[k]))
  const ids = []
  for (let k = 0; k < dist.length; k++) if (dist[k] >= 0 && sdf[k] >= 2 && conf[k] >= 0.12) ids.push(k)
  if (ids.length < Math.max(32, (0.08 * box.count * w * h) / (box.w * box.h))) return null
  const model = fit(value, dist, conf, ids)
  if (!model) return null
  const a = scanLines(w, (k) => k % w, value, dist, conf, ids, model)
  const b = scanLines(h, (k) => Math.floor(k / w), value, dist, conf, ids, model)
  const best = a.score > b.score ? a : b
  const score = Math.max(model.corr, best.score)
  if (score <= 0.4 || model.corr < 0.1) return null
  const errors = a.errors.concat(b.errors).sort((x, y) => x - y)
  const err = errors[Math.floor(0.65 * errors.length)]
  let close = 0
  for (const k of ids)
    if (Math.abs(value[k] * model.scale + model.bias - dist[k]) < Math.max(1.1, 0.015 * L)) close++
  const exact =
    model.corr > 0.54 &&
    model.scale > 0 &&
    model.scale < 1.5 * L &&
    err < Math.max(1.35, 0.026 * L) &&
    close > 0.29 * ids.length
  return { model, best, score, exact, err, conf, dist, value, L, high, low, sdf }
}
export function fitGradients(photos, boxes, planes, pairs, n, strength, reverse) {
  const fitted = photos.map((p, i) => calibrate(p, boxes[i], i, planes[i], pairs[i >> 1], n, reverse))
  const strong = fitted.filter((f) => f?.exact).length >= 4
  // Pool evidence across opposing views, since grid rounding can make
  // one side of a pair noisier. Require two independently supported axes
  // and at least moderate mean agreement on their four views.
  const local = fitted.map((f) => f?.best.score || 0)
  const axes = [0, 2, 4]
    .filter((i) => Math.min(local[i], local[i + 1]) > 0.4)
    .map((i) => (local[i] + local[i + 1]) / 2)
    .sort((a, b) => b - a)
  const usable = strong || (axes.length >= 2 && axes[1] >= 0.45 && (axes[0] + axes[1]) / 2 >= 0.52)
  const reports = []
  const insets = fitted.map((f) => {
    if (!usable || !f) {
      reports.push(null)
      return null
    }
    const { model, best, score, exact, err, conf, dist, value, L, high, low, sdf } = f
    const global = strong && exact
    if (!global && best.score <= 0.4) {
      reports.push(null)
      return null
    }
    const result = new Float32Array(value.length)
    const slope = clamp(best.scale * 1.18, 0, L * 1.25)
    const trust = global ? 1 : clamp((best.score - 0.4) / 0.45) * 1.45
    for (let k = 0; k < result.length; k++) {
      const span = high[k] - low[k] + 1
      if (span < 4 || sdf[k] < 0.95 || conf[k] < 0.12) continue
      const d = global ? value[k] * model.scale + model.bias : best.at(k, slope)
      const fade = clamp((sdf[k] - 0.65) / (global ? 1.3 : 2.5))
      const shift = (d - dist[k] - 0.38) * fade * trust * conf[k] * strength
      result[k] =
        clamp(shift, 0, Math.min(L * (global ? 0.19 : 0.14), span * (global ? 0.32 : 0.22))) / span
    }
    reports.push({ mode: global ? 'Fitted' : 'Local', score, err: err / L })
    return result
  })
  return { insets, reports }
}

// Count each removed cell once and integrate it along three axes. Each
// camera can then show the same cuts, including ones behind its first hit.
export function cutTracker([nx, ny, nz], w, stride, initial) {
  const planes = [
    [nx, ny],
    [nz, ny],
    [nx, nz],
  ].map(([cols, rows]) => ({ cols, rows, counts: new Uint16Array(cols * rows) }))
  const data = { initial, cells: 0, planes }
  return {
    data,
    record(at) {
      const x = (at % w) - 1,
        y = Math.floor((at % stride) / w) - 1,
        z = Math.floor(at / stride) - 1
      planes[0].counts[x + y * nx]++
      planes[1].counts[z + y * nz]++
      planes[2].counts[x + z * nx]++
      data.cells++
    },
  }
}

// A local estimate describes a visible surface. Two rays can cross
// inside a solid without either describing an open path to the surface.
// Only peel exposed corners. As the surface recedes, revisit neighboring
// candidates. This prevents cavities and thin fins behind protected edges.
export function carveLocal(field, votes, w, stride, tracker) {
  // One vote bit per camera, in the same order as views.
  const steps = [stride, -stride, -1, 1, w, -w]
  const eligible = (v) => !!(v & (v - 1))
  let size = 0
  for (let k = 0; k < votes.length; k++) if (eligible(votes[k]) && field[k] > 0) size++
  const stack = new Uint32Array(size)
  let top = 0
  function consider(k) {
    const v = votes[k]
    if (!eligible(v) || field[k] <= 0) return
    let count = 0
    for (let i = 0; i < 6; i++) {
      const d = steps[i]
      if (v & (1 << i) && field[k + d] <= 0) count++
    }
    if (count >= 2) {
      field[k] = -0.5
      tracker.record(k)
      stack[top++] = k
    }
  }
  for (let k = 0; k < votes.length; k++) {
    consider(k)
    while (top > 0) {
      const j = stack[--top]
      for (const d of steps) consider(j + d)
    }
  }
}
