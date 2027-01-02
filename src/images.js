// Each view maps two signed world axes to raster columns and rows.
// X points right, Y up, Z toward the front camera.
export const views = [
  ['Front', 1, -2],
  ['Back', -1, -2],
  ['Left', 3, -2],
  ['Right', -3, -2],
  ['Top', 1, 3],
  ['Bottom', 1, -3],
]
export function bounds({ w, h, mask }) {
  let x = w,
    y = h,
    r = -1,
    b = -1,
    count = 0
  for (let i = 0; i < w * h; i++)
    if (mask[i]) {
      const u = i % w,
        v = Math.floor(i / w)
      x = Math.min(x, u)
      y = Math.min(y, v)
      r = Math.max(r, u)
      b = Math.max(b, v)
      count++
    }
  if (count < 12 || r - x < 2 || b - y < 2)
    throw Error('The cutout is empty or too small. Restore the subject in the mask editor.')
  return { x, y, w: r - x + 1, h: b - y + 1, count }
}

function distance(data, i, color) {
  const r = data[i] - color[0],
    g = data[i + 1] - color[1],
    b = data[i + 2] - color[2]
  return r * r + g * g + b * b
}
export function cutout({ w, h, rgba }, mode = 'auto', threshold = 38) {
  const mask = new Uint8Array(w * h)
  const border = []
  let transparent = 0
  for (let i = 0; i < mask.length; i++) {
    if (rgba[4 * i + 3] < 128) transparent++
    if (i < w || i >= w * (h - 1) || i % w === 0 || i % w === w - 1) border.push(i)
  }
  if (mode === 'full') return mask.fill(1)
  if (mode === 'alpha' || (mode === 'auto' && transparent > mask.length * 0.002)) {
    for (let i = 0; i < mask.length; i++) mask[i] = +(rgba[4 * i + 3] >= 128)
    return mask
  }
  const bg = [0, 1, 2].map(
    (c) => border.map((i) => rgba[4 * i + c]).sort((a, b) => a - b)[border.length >> 1]
  )
  const limit = threshold ** 2 * 3
  for (let i = 0; i < mask.length; i++)
    mask[i] = +(rgba[4 * i + 3] >= 128 && distance(rgba, i * 4, bg) > limit)
  if (mode === 'edge') {
    const q = new Uint32Array(w * h)
    let tail = 0
    function flood(i) {
      if (!mask[i]) {
        q[tail++] = i
        mask[i] = 2
      }
    }
    border.forEach(flood)
    for (let k = 0; k < tail; k++) {
      const i = q[k]
      if (i % w) flood(i - 1)
      if (i % w < w - 1) flood(i + 1)
      if (i >= w) flood(i - w)
      if (i < mask.length - w) flood(i + w)
    }
    for (let i = 0; i < mask.length; i++) mask[i] = +(mask[i] !== 2 && rgba[i * 4 + 3] >= 128)
  }
  // Remove isolated specks without forcing disconnected silhouettes together.
  const out = mask.slice()
  for (let i = w + 1; i < mask.length - w - 1; i++) {
    if (i % w === 0 || i % w === w - 1) continue
    const n =
      mask[i - 1] +
      mask[i + 1] +
      mask[i - w] +
      mask[i + w] +
      mask[i - w - 1] +
      mask[i + w - 1] +
      mask[i - w + 1] +
      mask[i + w + 1]
    if (n <= 1) out[i] = 0
    if (n >= 7) out[i] = 1
  }
  if (mode === 'auto') return cleanMask({ w, h, mask: out })
  return mode === 'edge' ? cleanMask({ w, h, mask: out }, 0) : out
}

export function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export async function readImage(blob, maxSide = 1600, dataMap = false) {
  if (blob.size > 35 * 1024 * 1024) throw Error('Use a photo smaller than 35 MB.')
  const img = await createImageBitmap(
    blob,
    dataMap ? { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } : {}
  ).catch(() => {
    throw Error('Cannot decode photo. Try PNG, JPEG or WebP.')
  })
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  const w = Math.round(img.width * scale),
    h = Math.round(img.height * scale)
  if (Math.min(w, h) < 8 || img.width * img.height > 65000000) {
    img.close()
    throw Error('Use an image at least 8 pixels on each side, up to 65 MP.')
  }
  const ctx = canvas(w, h).getContext('2d')
  const sourceW = img.width,
    sourceH = img.height
  ctx.imageSmoothingEnabled = !dataMap
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  img.close()
  const photo = {
    w,
    h,
    sourceW,
    sourceH,
    rgba: ctx.getImageData(0, 0, w, h).data,
    mode: 'auto',
    threshold: 38,
  }
  if (!dataMap) photo.mask = cutout(photo)
  return photo
}
export function raster({ w, h, rgba, mask }, style = 'original') {
  const c = canvas(w, h),
    d = rgba.slice()
  if (style !== 'original')
    for (let i = 0; i < mask.length; i++) {
      if (style === 'depth') {
        d.fill(mask[i], i * 4, i * 4 + 3)
        d[4 * i + 3] = 255
      } else if (style === 'mask') (d.fill(mask[i] * 255, i * 4, i * 4 + 3), (d[4 * i + 3] = 255))
      else if (!mask[i]) {
        if (style === 'cut') d[i * 4 + 3] = 0
        else {
          d[i * 4] = 100 + d[i * 4] * 0.28
          d[i * 4 + 1] = 65 + d[i * 4 + 1] * 0.28
          d[i * 4 + 2] = 180 + d[i * 4 + 2] * 0.28
          d[i * 4 + 3] = 255
        }
      }
    }
  c.getContext('2d').putImageData(new ImageData(d, w), 0, 0)
  return c
}
export function transform(p, mirror = false) {
  const { w, h } = p,
    rgba = new Uint8ClampedArray(p.rgba.length),
    mask = new Uint8Array(w * h)
  const extra = {}
  const keys = ['gradient', 'certainty', 'roughness', 'layerG', 'layerB', 'surface', 'depth'].filter(
    (k) => p[k]
  )
  for (const k of keys) extra[k] = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const j = mirror ? i + w - 1 - 2 * (i % w) : (i % w) * h + h - 1 - Math.floor(i / w)
    for (let c = 0; c < 4; c++) rgba[4 * j + c] = p.rgba[4 * i + c]
    mask[j] = p.mask[i]
  }
  for (const k of keys)
    for (let i = 0; i < w * h; i++) {
      const j = mirror ? i + w - 1 - 2 * (i % w) : (i % w) * h + h - 1 - Math.floor(i / w)
      extra[k][j] = p[k][i]
    }
  return {
    ...p,
    ...extra,
    w: mirror ? w : h,
    h: mirror ? h : w,
    sourceW: mirror ? p.sourceW : p.sourceH,
    sourceH: mirror ? p.sourceH : p.sourceW,
    mask,
    rgba,
  }
}

// Keep disconnected pieces, discarding only small islands relative to the main object.
export function cleanMask({ w, h, mask }, fraction = 0.0008) {
  const labels = new Uint32Array(mask.length),
    queue = new Uint32Array(mask.length)
  const areas = [0]
  let largest = 0
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || labels[i]) continue
    const id = areas.length
    let end = 0
    function visit(j) {
      if (labels[j] || !mask[j]) return
      labels[j] = id
      queue[end++] = j
    }
    visit(i)
    for (let k = 0; k < end; k++) {
      const v = queue[k]
      for (let dy = -1; dy <= 1; dy++) {
        const u = v + dy * w
        if (u < 0 || u >= mask.length) continue
        visit(u)
        if (u % w) visit(u - 1)
        if (u % w < w - 1) visit(u + 1)
      }
    }
    largest = Math.max(largest, end)
    areas.push(end)
  }
  const limit = Math.min(largest, Math.max(6, largest * fraction))
  return mask.map((bit, j) => +(bit && areas[labels[j]] >= limit))
}
