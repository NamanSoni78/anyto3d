import { sampleRGB } from './sampling.js'
const clamp = (v, l, h) => Math.min(h, Math.max(l, v))
// Compare corresponding visible surface patches across adjacent cameras.
// Each channel uses a robust median in log space. A shift supported by
// mismatched markings or occluded pixels has high dispersion and little vote.
export function balanceViews(images, { weights, coords }, normals) {
  const bins = Array.from({ length: 36 }, () => new Uint32Array(3 * 161))
  const rgb = Array.from({ length: 6 }, () => [0, 0, 0])
  const axes = [2, 2, 0, 0, 1, 1],
    sign = [1, -1, -1, 1, 1, -1]
  const visible = []
  for (let v = 0; v < weights.length / 6; v++) {
    visible.length = 0
    for (let k = 0; k < 6; k++) {
      const t = v * 6 + k
      if (weights[t] < 0.005 || normals[v * 3 + axes[k]] * sign[k] < 0.24) continue
      sampleRGB(images[k], coords[2 * t], coords[2 * t + 1], rgb[k])
      visible.push(k)
    }
    for (let a = 0; a < visible.length; a++)
      for (let b = 0; b < a; b++) {
        const i = visible[a],
          j = visible[b],
          hist = bins[6 * i + j]
        for (let c = 0; c < 3; c++) {
          const u = rgb[i][c],
            r = rgb[j][c]
          if (Math.min(u, r) < 16 || Math.max(u, r) > 252) continue
          const value = clamp(Math.round(100 * Math.log(r / u)), -80, 80)
          hist[161 * c + value + 80]++
        }
      }
  }
  const gain = images.map(() => [1, 1, 1])
  for (let c = 0; c < 3; c++) {
    const links = []
    const confidence = new Float32Array(6)
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < i; j++) {
        const hist = bins[6 * i + j].subarray(161 * c, 161 * (c + 1))
        let sum = 0
        for (const v of hist) sum += v
        if (sum < 18) continue
        const quantile = (f) => {
          let s = 0
          for (let k = 0; k < 161; k++) if ((s += hist[k]) >= sum * f) return k - 80
        }
        const med = quantile(0.5),
          spread = quantile(0.75) - quantile(0.25)
        if (Math.abs(med) > 67 || spread > 62) continue
        const w = Math.min(1, sum / 100) / (1 + (spread / 24) ** 2)
        links.push([i, j, med / 100, w])
        confidence[i] += w
        confidence[j] += w
      }
    // Fit the six offsets jointly. Use the median camera as the exposure
    // anchor, so one dim or warm view cannot tint all the others.
    let values = new Float64Array(6)
    for (let n = 0; n < 24; n++) {
      const next = new Float64Array(6)
      for (const [i, j, d, w] of links) {
        next[i] += (values[j] + d) * w
        next[j] += (values[i] - d) * w
      }
      for (let i = 0; i < 6; i++) values[i] = 0.4 * values[i] + (0.6 * next[i]) / (0.035 + confidence[i])
    }
    const sorted = [...values].filter((_, i) => confidence[i] > 0.18).sort((a, b) => a - b)
    if (sorted.length < 3) continue
    const center = (sorted[sorted.length >> 1] + sorted[(sorted.length - 1) >> 1]) * 0.5
    for (let i = 0; i < 6; i++) {
      const g = (values[i] - center) * Math.min(1, confidence[i] / 0.52)
      gain[i][c] = Math.exp(clamp(g * Math.min(1, Math.abs(g) / 0.057), -0.31, 0.41))
    }
  }
  return gain
}
