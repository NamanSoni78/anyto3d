import { extrude } from './sampling.js'

// Texture gradients supply micro-relief only. Limit the response to strong
// painted edges so a stripe, eye or logo doesn't become a deep groove.
export function surfaceMaps(pixels, shadow, w, h, pad, material = null) {
  const len = w * h,
    normal = new Uint8ClampedArray(4 * len),
    orm = new Uint8ClampedArray(4 * len)
  const gray = new Uint8Array(len)
  for (let k = 0; k < len; k++)
    gray[k] = (pixels[4 * k] * 54 + pixels[4 * k + 1] * 183 + pixels[4 * k + 2] * 19) >> 8
  for (let k = 0; k < len; k++) {
    const i = k * 4
    if (!shadow[k]) continue
    let x = 0,
      y = 0,
      rough = 0
    if (
      k > w * 2 &&
      k < len - w * 2 &&
      k % w > 1 &&
      k % w < w - 2 &&
      shadow[k - 1] &&
      shadow[k + 1] &&
      shadow[k - w] &&
      shadow[k + w]
    ) {
      const dx = gray[k - 1] - gray[k + 1],
        dy = gray[k + w] - gray[k - w]
      // Include a wider derivative on the same chart for pores and
      // fabric detail, with a lower response to chromatic printed edges.
      const nearby = shadow[k - 2] && shadow[k + 2] && shadow[k - 2 * w] && shadow[k + 2 * w]
      const chroma = (a, b) =>
        Math.abs(pixels[4 * a] - pixels[4 * a + 1] - (pixels[4 * b] - pixels[4 * b + 1])) +
        Math.abs(pixels[4 * a + 2] - pixels[4 * a + 1] - (pixels[4 * b + 2] - pixels[4 * b + 1]))
      const edge =
        1 / (84 + Math.abs(dx) + Math.abs(dy) + 0.85 * (chroma(k - 1, k + 1) + chroma(k - w, k + w)))
      x = (dx + (nearby ? 0.24 * (gray[k - 2] - gray[k + 2]) : 0)) * edge
      y = (dy + (nearby ? 0.24 * (gray[k + 2 * w] - gray[k - 2 * w]) : 0)) * edge
      rough = Math.abs(gray[k] - 0.25 * (gray[k - 1] + gray[k + 1] + gray[k - w] + gray[k + w]))
    }
    const inv = 127.5 / Math.sqrt(1 + x * x + y * y)
    normal[i] = 127.5 + inv * x
    normal[i + 1] = 127.5 + inv * y
    normal[i + 2] = 127.5 + inv
    normal[i + 3] = orm[i + 3] = 255
    orm[i] = shadow[k]
    orm[i + 1] = Math.min(255, (material ? material[k] : 224) + rough * 1.9)
    orm[i + 2] = 255
  }
  for (const a of [normal, orm]) {
    extrude(a, w, h, pad + 1)
    for (let i = 0; i < a.length; i += 4)
      if (!a[i + 3]) {
        a[i] = a === normal ? 128 : 255
        a[i + 1] = a === normal ? 128 : 224
        a[i + 2] = a[i + 3] = 255
      }
  }
  return { normal, orm }
}
export const defaults = {
  exposure: 0,
  saturation: 100,
  contrast: 100,
  warmth: 0,
  shadows: 0,
  highlights: 0,
  relief: 42,
  roughness: 78,
  metal: 0,
  occlusion: 85,
}
export const controls = [
  ['exposure', 'Exposure', -100, 100],
  ['saturation', 'Saturation', 0, 180],
  ['contrast', 'Contrast', 60, 150],
  ['warmth', 'Warmth', -40, 40],
  ['shadows', 'Shadows', -100, 100],
  ['highlights', 'Highlights', -100, 100],
  ['relief', 'Surface relief', 0, 160],
  ['roughness', 'Roughness', 12, 100],
  ['metal', 'Metallic', 0, 100],
  ['occlusion', 'Contact shadows', 0, 100],
]
export function finishSettings(value = {}) {
  const result = { ...defaults }
  for (const [key, , min, max] of controls)
    if (Number.isFinite(value?.[key])) result[key] = Math.max(min, Math.min(max, value[key]))
  return result
}
export function grade(
  src,
  dst,
  { exposure, saturation, contrast, warmth, shadows = 0, highlights = 0 }
) {
  const gain = 2 ** (exposure / 220),
    sat = saturation * 0.01,
    c = contrast * 0.01
  const r = gain * 2 ** (warmth / 155),
    b = gain * 2 ** (-warmth / 155),
    lift = 117 * (1 - c)
  for (let i = 0; i < src.length; i += 4) {
    const light = 0.2126 * src[i] + 0.7152 * src[i + 1] + 0.0722 * src[i + 2]
    const l = light * (1 - sat)
    const t = light / 255
    const adjust = 1 + (0.012 * shadows * (1 - t) ** 3 + 0.002 * highlights * t * t)
    dst[i] = (l + sat * src[i]) * c * r * adjust + lift
    dst[i + 1] = (l + sat * src[i + 1]) * c * gain * adjust + lift
    dst[i + 2] = (l + sat * src[i + 2]) * c * b * adjust + lift
    dst[i + 3] = 255
  }
}
