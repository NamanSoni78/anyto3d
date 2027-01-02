// Depth Anything V2 Small estimates relative inverse depth. It has neither an
// absolute scale nor a consistent origin across views. Keep it separate from
// calibrated camera data (.depth.png) throughout import, fusion and export.
import * as ort from 'onnxruntime-web/wasm'
import { combineDepth } from './paired-depth.js'
import { bounds } from './images.js'
const mean = [0.485, 0.456, 0.406],
  sigma = [0.229, 0.224, 0.225]
function input(photo, side) {
  const { w, h, mask, rgba } = photo,
    b = bounds(photo)
  const scale = side / (Math.max(b.w, b.h) * 1.12)
  const cols = Math.max(126, Math.round((b.w * scale * 1.12) / 14) * 14)
  const rows = Math.max(126, Math.round((b.h * scale * 1.12) / 14) * 14)
  const x0 = b.x + b.w * 0.5 - cols / (2 * scale),
    y0 = b.y + b.h * 0.5 - rows / (2 * scale)
  const pix = new Float32Array(3 * cols * rows),
    valid = new Uint8Array(cols * rows)
  // Four stratified samples avoid nearest-neighbor aliasing on thin details.
  for (let y = 0, at = 0; y < rows; y++)
    for (let x = 0; x < cols; x++, at++) {
      let r = 0,
        g = 0,
        b = 0,
        coverage = 0
      for (let j = 0; j < 4; j++) {
        const xx = Math.floor(x0 + (x + (j % 2 ? 0.75 : 0.25)) / scale)
        const yy = Math.floor(y0 + (y + (j > 1 ? 0.75 : 0.25)) / scale)
        const k = xx + yy * w
        if (xx >= 0 && xx < w && yy >= 0 && yy < h && mask[k]) {
          r += rgba[4 * k]
          g += rgba[4 * k + 1]
          b += rgba[4 * k + 2]
          coverage++
        } else {
          r += 236
          g += 236
          b += 236
        }
      }
      valid[at] = +(coverage >= 3)
      pix[at] = (r / 1020 - mean[0]) / sigma[0]
      pix[at + cols * rows] = (g / 1020 - mean[1]) / sigma[1]
      pix[at + 2 * cols * rows] = (b / 1020 - mean[2]) / sigma[2]
    }
  return { pix, valid, cols, rows, x0, y0, scale }
}
export async function estimateViews(
  photos,
  model,
  wasm,
  progress = () => {},
  side = 350,
  mirror = false
) {
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  const uri = wasm ? URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) : null
  if (uri) ort.env.wasm.wasmPaths = { wasm: uri }
  let session
  const maps = []
  try {
    session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
    for (let i = 0; i < photos.length * (mirror ? 2 : 1); i++) {
      progress(i)
      const p = photos[mirror ? i >> 1 : i]
      const { pix, valid, cols, rows, x0, y0, scale } = input(p, side)
      const flip = mirror && i % 2
      if (flip) {
        for (let y = 0; y < rows; y++) {
          valid.subarray(y * cols, (y + 1) * cols).reverse()
          for (let c = 0; c < 3; c++) {
            const start = (c * rows + y) * cols
            pix.subarray(start, start + cols).reverse()
          }
        }
      }
      const tensor = new ort.Tensor('float32', pix, [1, 3, rows, cols])
      let output
      try {
        output = await session.run({ pixel_values: tensor })
        const arr = output.predicted_depth.data
        if (arr.length !== cols * rows) throw Error('Unexpected prediction size.')
        const samples = arr.filter((d, i) => Number.isFinite(d) && valid[i]).sort()
        const low = samples[Math.floor(0.018 * samples.length)],
          high = samples[Math.floor(0.982 * samples.length)]
        if (!Number.isFinite(high - low) || samples.length < 24)
          throw Error('Too few foreground pixels to estimate depth. Check the cutouts.')
        const range = Math.max(high - low, 0.09 * Math.max(0, high), 1e-6)
        const data = valid.map((bit, j) =>
          bit ? Math.min(255, Math.max(1, Math.round(1 + (254 * (arr[j] - low)) / range))) : 0
        )
        maps.push({ cols, rows, x0: flip ? p.w - x0 - cols / scale : x0, y0, scale, data })
      } finally {
        tensor.dispose()
        for (const part of Object.values(output || {})) part.dispose()
      }
    }
  } finally {
    await session?.release()
    if (uri) URL.revokeObjectURL(uri)
  }
  return maps
}

// Mirror the actual network input (including padding), reusing the ONNX
// session and the original color photographs.
export async function pairedViews(photos, model, wasm, progress, side = 518) {
  const maps = await estimateViews(photos, model, wasm, progress, side, true)
  return photos.map((p, i) => combineDepth(p, maps[i * 2], maps[i * 2 + 1]))
}
