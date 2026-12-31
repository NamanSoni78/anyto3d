// U²-NetP foreground extraction. All inference runs in the local WebAssembly
// worker. Colors are unpremultiplied and transparent pixels are kept empty.
import * as ort from 'onnxruntime-web/wasm'
import { cleanMask, bounds } from './images.js'
const side = 320,
  area = side * side
const mean = [0.485, 0.456, 0.406],
  std = [0.229, 0.224, 0.225]
function prepare({ rgba, w, h }) {
  const pixels = new Float32Array(3 * area)
  let high = 1
  for (let y = 0, k = 0; y < side; y++)
    for (let x = 0; x < side; x++, k++) {
      let r = 0,
        g = 0,
        b = 0
      for (let s = 0; s < 4; s++) {
        const u = Math.floor(((x + (s % 2 ? 0.75 : 0.25)) * w) / side),
          v = Math.floor(((y + (s >= 2 ? 0.75 : 0.25)) * h) / side)
        const i = 4 * (u + v * w),
          a = rgba[i + 3] / 255
        r += rgba[i] * a + 238 * (1 - a)
        g += rgba[i + 1] * a + 238 * (1 - a)
        b += rgba[i + 2] * a + 238 * (1 - a)
      }
      high = Math.max(high, r, g, b)
      pixels[k] = r
      pixels[k + area] = g
      pixels[k + 2 * area] = b
    }
  for (let i = 0; i < 3; i++)
    for (let j = i * area; j < (i + 1) * area; j++) pixels[j] = (pixels[j] / high - mean[i]) / std[i]
  return pixels
}
export function refineMask(p, map, threshold = 0.5) {
  const { rgba, w, h } = p
  let low = Infinity,
    high = -Infinity
  for (const f of map) {
    low = Math.min(low, f)
    high = Math.max(high, f)
  }
  if (!(high - low > 0.025)) throw Error('Could not separate this subject. Try Guided cut.')
  const score = new Float32Array(w * h),
    mask = new Uint8Array(w * h)
  for (let y = 0, k = 0; y < h; y++) {
    const v = Math.max(0, Math.min(side - 1.00001, ((y + 0.5) * side) / h - 0.5)),
      j = Math.floor(v),
      b = v - j
    for (let x = 0; x < w; x++, k++) {
      if (rgba[4 * k + 3] < 128) continue
      const u = Math.max(0, Math.min(side - 1.00001, ((x + 0.5) * side) / w - 0.5)),
        i = Math.floor(u),
        a = u - i
      const t = i + j * side
      const s =
        (1 - b) * ((1 - a) * map[t] + a * map[t + 1]) +
        b * ((1 - a) * map[t + side] + a * map[t + side + 1])
      score[k] = (s - low) / (high - low)
    }
  }
  // Only the uncertain trimap needs refinement. Use a local joint bilateral
  // filter to follow full-resolution fur, ears and fine object boundaries.
  const dx = Math.max(1, Math.round((w / side) * 0.93)),
    dy = Math.max(1, Math.round((h / side) * 0.93))
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++, k++) {
      const f = score[k]
      if (f < 0.037 || f > 0.963) {
        mask[k] = +(f >= threshold)
        continue
      }
      let sum = f * 2,
        weight = 2
      const t = k * 4
      for (let j = -3; j <= 3; j++)
        for (let i = -3; i <= 3; i++) {
          const u = x + dx * i,
            v = y + dy * j
          if (u < 0 || u >= w || v < 0 || v >= h) continue
          const q = u + v * w,
            r = q * 4
          const d =
            (rgba[t] - rgba[r]) ** 2 +
            (rgba[t + 1] - rgba[r + 1]) ** 2 +
            (rgba[t + 2] - rgba[r + 2]) ** 2
          const a = 1 / ((1 + 0.18 * (i * i + j * j)) * (1 + 0.00071 * d))
          sum += score[q] * a
          weight += a
        }
      mask[k] = +(sum / weight >= threshold)
    }
  return cleanMask({ w, h, mask }, 0.0013)
}
export async function isolateViews(photos, model, wasm, progress = () => {}) {
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  const uri = wasm ? URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) : null
  let session
  try {
    if (uri) ort.env.wasm.wasmPaths = { wasm: uri }
    session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
    const masks = []
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i]
      progress(i)
      const input = new ort.Tensor('float32', prepare(p), [1, 3, side, side])
      let output
      try {
        output = await session.run({ [session.inputNames[0]]: input }, [session.outputNames[0]])
        const arr = output[session.outputNames[0]].data
        if (arr.length !== area) throw Error('Unexpected mask size.')
        const mask = refineMask(p, arr)
        bounds({ ...p, mask })
        masks.push(mask)
      } finally {
        input.dispose()
        for (const tensor of Object.values(output || {})) tensor.dispose()
      }
    }
    return masks
  } finally {
    if (session) await session.release()
    if (uri) URL.revokeObjectURL(uri)
  }
}
