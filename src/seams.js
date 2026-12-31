import { sampleRGB } from './sampling.js'
import { diffuse } from './charts.js'

// Fit a small residual registration on the projected surface. Neighbors in
// the search follow the same 3D tangent plane into both cameras. A shift
// is applied only if a patch agrees better than at its measured location.
const xAxis = [0, 0, 2, 2, 0, 0],
  yAxis = [1, 1, 1, 1, 2, 2],
  normal = [2, 2, 0, 0, 1, 1]
const xs = [1, -1, 1, -1, 1, 1],
  ys = [-1, -1, -1, -1, 1, -1]
export function registerSeams(mesh, images, { coords, weights }, normals, gains) {
  const { size, index } = mesh
  const offset = new Float32Array(coords.length)
  const a = [0, 0, 0],
    b = [0, 0, 0],
    ref = new Float32Array(15),
    px = new Float32Array(5),
    py = new Float32Array(5)
  const delta = new Float32Array(3)
  let changed = 0
  const step = 1 / 450
  for (let v = 0; v < weights.length / 6; v++) {
    const base = v * 6,
      t = v * 3
    let i = 0
    for (let k = 1; k < 6; k++) if (weights[base + k] > weights[base + i]) i = k
    if (weights[base + i] > 0.96 || Math.abs(normals[t + normal[i]]) < 0.48) continue
    const ic = 2 * (base + i)
    for (let j = 0; j < 6; j++) {
      if (
        i === j ||
        weights[base + j] < 0.055 ||
        normal[i] === normal[j] ||
        Math.abs(normals[t + normal[j]]) < 0.28
      )
        continue
      const jc = 2 * (base + j)
      const u = coords[jc],
        w = coords[jc + 1]
      sampleRGB(images[i], coords[ic], coords[ic + 1], a)
      sampleRGB(images[j], u, w, b)
      let diff = 0
      for (let c = 0; c < 3; c++) diff += Math.abs(a[c] * gains[i][c] - b[c] * gains[j][c])
      if (diff < 24 || diff > 320) continue
      let detail = 0
      for (let k = 0; k < 5; k++) {
        delta.fill(0)
        if (k) {
          const axis = k < 3 ? xAxis[i] : yAxis[i]
          delta[axis] = step * (k % 2 ? 1 : -1)
          delta[normal[i]] = (-delta[axis] * normals[t + axis]) / normals[t + normal[i]]
        }
        sampleRGB(
          images[i],
          coords[ic] + (delta[xAxis[i]] * xs[i]) / size[xAxis[i]],
          coords[ic + 1] + (delta[yAxis[i]] * ys[i]) / size[yAxis[i]],
          a
        )
        for (let c = 0; c < 3; c++) {
          ref[3 * k + c] = a[c] * gains[i][c]
          detail += Math.abs(ref[3 * k + c] - ref[c])
        }
        px[k] = u + (delta[xAxis[j]] * xs[j]) / size[xAxis[j]]
        py[k] = w + (delta[yAxis[j]] * ys[j]) / size[yAxis[j]]
      }
      if (detail < 60) continue
      let best = Infinity,
        du = 0,
        dv = 0,
        start = 0
      for (let round = 0; round < 3; round++) {
        const scale = step * (round === 0 ? 2 : round === 1 ? 1 : 0.5)
        const centerU = du,
          centerV = dv
        for (let h = 0; h < 9; h++) {
          if (round && !h) continue
          const q = h === 0 ? 4 : h <= 4 ? h - 1 : h
          const x = centerU + ((q % 3) - 1) * scale
          const y = centerV + (Math.floor(q / 3) - 1) * scale
          const ox = x / size[xAxis[j]],
            oy = y / size[yAxis[j]]
          let cost = 3300 * (Math.abs(x) + Math.abs(y))
          for (let k = 0; k < 5 && cost < best; k++) {
            sampleRGB(images[j], px[k] + ox, py[k] + oy, b)
            for (let c = 0; c < 3; c++)
              cost += Math.min(60, Math.abs(ref[3 * k + c] - b[c] * gains[j][c]))
          }
          if (!round && !h) start = cost
          if (cost < best) {
            best = cost
            du = x
            dv = y
          }
        }
      }
      if (best >= start * 0.74 || best > 260) continue
      const strength = Math.min(1, weights[base + j] * 5)
      offset[jc] = (du * strength) / size[xAxis[j]]
      offset[jc + 1] = (dv * strength) / size[yAxis[j]]
      changed++
    }
  }
  if (changed) {
    diffuse(index, offset, 12, 2, 0.44)
    for (let i = 0; i < coords.length; i++) coords[i] += offset[i]
  }
  return changed
}
