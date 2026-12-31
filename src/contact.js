// Cosine-weighted visibility from the extracted mesh into the voxel volume.
// Compute this once in model space so self-occlusion travels with the GLB.
export function ambient({ position: p, occupancy: solid, n: [nx, ny, nz], size }, normals) {
  const out = new Float32Array(p.length / 3).fill(1)
  if (!solid) return out
  const count = 16,
    samples = []
  for (let j = 0; j < count; j++) {
    const t = (j + 0.5) / count,
      a = j * 2.3999632297
    samples.push([Math.sqrt(t) * Math.cos(a), Math.sqrt(t) * Math.sin(a), Math.sqrt(1 - t)])
  }
  const scale = Math.max(nx, ny, nz)
  const distances = []
  for (let d = 1.28; d < scale * 0.32; d = d * 1.33 + 0.8) distances.push(d)
  const w = nx + 2,
    s = w * (ny + 2)
  for (let i = 0; i < out.length; i++) {
    const a = i * 3,
      tx = normals[a],
      ty = normals[a + 1],
      tz = normals[a + 2]
    // Use a tangent basis with a stable pole on either hemisphere.
    const sign = tz >= 0 ? 1 : -1,
      h = -1 / (sign + tz),
      b = tx * ty * h
    const ux = 1 + sign * tx * tx * h,
      uy = sign * b,
      uz = -sign * tx
    const vx = b,
      vy = sign + ty * ty * h,
      vz = -ty
    const x0 = (p[a] / size[0] + 0.5) * nx + tx * 0.85
    const y0 = (p[a + 1] / size[1] + 0.5) * ny + ty * 0.85
    const z0 = (p[a + 2] / size[2] + 0.5) * nz + tz * 0.85
    let occlusion = 0
    for (let j = 0; j < count; j++) {
      const ray = samples[j]
      const dx = ux * ray[0] + vx * ray[1] + tx * ray[2]
      const dy = uy * ray[0] + vy * ray[1] + ty * ray[2]
      const dz = uz * ray[0] + vz * ray[1] + tz * ray[2]
      for (let g = 0; g < distances.length; g++) {
        const k = distances[g]
        const x = x0 + k * dx,
          y = y0 + k * dy,
          z = z0 + k * dz
        if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) break
        if (solid[(x | 0) + 1 + ((y | 0) + 1) * w + ((z | 0) + 1) * s] > 0) {
          occlusion += 1 / (1 + (6 * k) / scale)
          break
        }
      }
    }
    out[i] = Math.max(0.5, 1 - (0.82 * occlusion) / count)
  }
  return out
}
