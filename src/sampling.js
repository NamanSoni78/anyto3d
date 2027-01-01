// Extend cutout edge colors using a queue seeded only on the boundary.
// Using transparent black in the filter kernel would create a fringe.
export function extrude(pixels, w, h, steps = 10, mask = null) {
  let head = 0,
    tail = 0
  const queue = new Uint32Array(w * h)
  const n = w * h
  if (mask) for (let i = 0; i < n; i++) pixels[4 * i + 3] = mask[i] ? 255 : 0
  for (let i = 0; i < n; i++) {
    if (!pixels[i * 4 + 3]) continue
    if (
      (i % w && !pixels[i * 4 - 1]) ||
      (i % w !== w - 1 && !pixels[i * 4 + 7]) ||
      (i >= w && !pixels[i * 4 - 4 * w + 3]) ||
      (i < n - w && !pixels[i * 4 + 4 * w + 3])
    )
      queue[tail++] = i
  }
  function push(i, j) {
    if (pixels[j * 4 + 3]) return
    queue[tail++] = j
    pixels[j * 4] = pixels[i * 4]
    pixels[j * 4 + 1] = pixels[i * 4 + 1]
    pixels[j * 4 + 2] = pixels[i * 4 + 2]
    pixels[j * 4 + 3] = 255
  }
  while (head < tail && steps-- > 0) {
    const end = tail
    while (head < end) {
      const i = queue[head++]
      if (i % w) push(i, i - 1)
      if (i % w !== w - 1) push(i, i + 1)
      if (i >= w) push(i, i - w)
      if (i < n - w) push(i, i + w)
    }
  }
}
// For opaque photographs, test for an antialiased transition between a
// stable backdrop and stable foreground on opposite sides of the mask.
// Only correct colors on that line. Keep independent trim, thin strokes,
// transparent PNG edges and high-frequency textures intact.
function unmix(p, i, step, mask) {
  if (
    mask[i - step] ||
    mask[i - 2 * step] ||
    !mask[i + step] ||
    !mask[i + 2 * step] ||
    !mask[i + 3 * step]
  )
    return
  const bg = (i - 2 * step) * 4,
    fg = (i + 2 * step) * 4,
    pixel = i * 4,
    delta = step * 4
  if (p[bg + 3] !== 255 || p[pixel + 3] !== 255 || p[fg + 3] !== 255) return
  let den = 0,
    dot = 0,
    diff = 0
  for (let c = 0; c < 3; c++) {
    if (Math.abs(p[bg + c] - p[bg + delta + c]) > 16 || Math.abs(p[fg + c] - p[fg + delta + c]) > 20)
      return
    const d = p[bg + c] - p[fg + c],
      a = p[pixel + c] - p[fg + c]
    den += d * d
    dot += a * d
    diff += a * a
  }
  if (den < 3600) return
  const fraction = dot / den
  if (fraction < 0.065 || fraction > 0.91 || diff - dot * fraction > 145) return
  // Keep a small amount of real edge contrast. Only unmix a second
  // pixel if the contribution of the backdrop decreases inwards.
  const next = pixel + delta
  let inner = 0,
    residual = 0
  for (let c = 0; c < 3; c++) {
    const a = p[next + c] - p[fg + c]
    inner += a * (p[bg + c] - p[fg + c])
    residual += a * a
  }
  if (inner / den > fraction * 0.9 || residual - (inner * inner) / den > 164) return
  for (let c = 0; c < 3; c++) {
    const d = p[bg + c] - p[fg + c]
    p[pixel + c] -= 0.94 * fraction * d
    if (inner > 0) p[next + c] -= ((0.84 * inner) / den) * d
  }
}

// The nearest pixel in a cutout is often contaminated by the backdrop.
// Propagate an interior sample into unseen regions, reflecting small distances
// back into the subject to avoid long streaks from a single boundary texel.
function extendInside(pixels, w, h, mask, radius, original) {
  const len = w * h,
    dist = new Uint8Array(len)
  const queue = new Uint32Array(len),
    source = new Int32Array(len).fill(-1)
  for (let i = 0; i < len; i++) {
    if (!mask[i]) continue
    dist[i] = i < w || i % w === 0 ? 1 : Math.min(240, 1 + Math.min(dist[i - 1], dist[i - w]))
  }
  let left = 0,
    right = 0
  for (let i = len - 1; i >= 0; i--) {
    if (!dist[i]) continue
    dist[i] =
      i >= len - w || i % w === w - 1 ? 1 : Math.min(dist[i], 1 + Math.min(dist[i + 1], dist[i + w]))
    if (dist[i] >= radius) {
      source[i] = i
      if (dist[i] === radius) queue[right++] = i
    }
  }
  // Run before the exterior is overwritten by texture padding.
  for (let i = 3 * w; i < len - 3 * w; i++) {
    if (dist[i] !== 1 || i % w < 3 || i % w >= w - 3) continue
    if (!mask[i - 1]) unmix(pixels, i, 1, mask)
    if (!mask[i + 1]) unmix(pixels, i, -1, mask)
    if (!mask[i - w]) unmix(pixels, i, w, mask)
    if (!mask[i + w]) unmix(pixels, i, -w, mask)
  }
  if (!right) {
    extrude(pixels, w, h, w + h, mask)
    return
  }
  function add(i, j) {
    if (source[j] >= 0) return
    source[j] = source[i]
    queue[right++] = j
  }
  while (left < right) {
    const i = queue[left++]
    if (i % w) add(i, i - 1)
    if (i % w !== w - 1) add(i, i + 1)
    if (i >= w) add(i, i - w)
    if (i < len - w) add(i, i + w)
  }
  for (let i = 0; i < len; i++) {
    const k = source[i]
    if (k === i || k < 0) continue
    const u = k % w,
      v = Math.floor(k / w)
    const dx = u - (i % w),
      dy = v - Math.floor(i / w)
    const span = Math.abs(dx) + Math.abs(dy)
    if (mask[i] && (span >= radius + 1 || dist[i] > 1)) continue
    let use = k
    if (span <= radius * 8) {
      for (let t = 0.78; t >= 0.13; t *= 0.5) {
        const x = Math.round(u + dx * t),
          y = Math.round(v + dy * t)
        if (x >= 0 && x < w && y >= 0 && y < h && dist[x + y * w] >= radius) {
          use = x + y * w
          break
        }
      }
    }
    // Retain saturated trim on opaque photos. Alpha cutouts still
    // benefit from the reflected interior at their feathered fringe.
    // The growing padded texture no longer has its original alpha.
    const opaque =
      mask[i] &&
      original[4 * i + 3] === 255 &&
      ((i % w && !mask[i - 1] && original[4 * i - 1] === 255) ||
        (i % w < w - 1 && !mask[i + 1] && original[4 * i + 7] === 255) ||
        (i >= w && !mask[i - w] && original[4 * (i - w) + 3] === 255) ||
        (i < len - w && !mask[i + w] && original[4 * (i + w) + 3] === 255))
    const weight = mask[i] ? (opaque ? 0 : 0.56) : 1
    for (let j = 0; j < 3; j++) pixels[4 * i + j] += weight * (pixels[4 * use + j] - pixels[4 * i + j])
    pixels[4 * i + 3] = 255
  }
}

export function photoPixels({ w, h, rgba, mask }, b, sharpen = true) {
  const result = new Uint8ClampedArray(rgba)
  if (sharpen)
    for (let k = w + 1; k < w * (h - 1) - 1; k++) {
      if (!mask[k] || !mask[k - 1] || !mask[k + 1] || !mask[k - w] || !mask[k + w]) continue
      for (let c = 0; c < 3; c++) {
        const j = 4 * k + c
        const detail = rgba[j] - (rgba[j - 4] + rgba[j + 4] + rgba[j - 4 * w] + rgba[j + 4 * w]) * 0.25
        result[j] += Math.max(-13, Math.min(13, 0.2 * detail))
      }
    }
  extendInside(
    result,
    w,
    h,
    mask,
    Math.max(2, Math.min(7, Math.round(Math.max(b.w, b.h) * 0.006))),
    rgba
  )
  return { data: result, w, h, x: b.x - 0.5, y: b.y - 0.5, dx: b.w, dy: b.h }
}
export function sampleRGB(photo, x, y, out) {
  const { data: p, w, h } = photo
  const u = Math.min(w - 1.001, Math.max(0, x * photo.dx + photo.x))
  const v = Math.min(h - 1.001, Math.max(0, y * photo.dy + photo.y))
  const i = u | 0,
    j = v | 0
  const a = 4 * (i + j * w),
    b = a + 4 * w
  const s = u - i,
    t = v - j,
    l = (1 - s) * (1 - t),
    r = s * (1 - t),
    d = (1 - s) * t,
    e = s * t
  for (let c = 0; c < 3; c++) out[c] = l * p[a + c] + r * p[a + c + 4] + d * p[b + c] + e * p[b + c + 4]
}

// A bounded Catmull-Rom filter keeps lettering and fur sharp when enlarging
// a photo into a high-density chart. Clamp each pass to prevent ringing.
function cubic(p, i, stride, t) {
  const a = p[i - stride],
    b = p[i],
    c = p[i + stride],
    d = p[i + 2 * stride]
  const value = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  return Math.max(Math.min(b, c), Math.min(Math.max(b, c), value))
}
export function detailSampler() {
  const rows = new Float64Array(4)
  return (photo, x, y, out) => {
    const { data, w, h } = photo
    const u = x * photo.dx + photo.x,
      v = y * photo.dy + photo.y
    if (u < 1 || v < 1 || u >= w - 2 || v >= h - 2) return sampleRGB(photo, x, y, out)
    const i = Math.floor(u),
      j = Math.floor(v)
    const base = 4 * (i + (j - 1) * w)
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 4; r++) rows[r] = cubic(data, base + c + 4 * w * r, 4, u - i)
      out[c] = cubic(rows, 1, 1, v - j)
    }
  }
}
