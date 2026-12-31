import { views } from './images.js'
// Unwrap the standard 64-unit player skin layout. Coordinates refer to the
// net's upper-left corner, and the left of the image as seen by the camera.
export function skinViews({ w, h, rgba }, slim = false) {
  if (![64, 128, 256, 512, 1024].includes(w) || !(h === w || h === w / 2))
    throw Error('Choose a 64 × 64 or 64 × 32 PNG skin, or a 2× to 16× copy.')
  const legacy = h !== w,
    unit = w / 64,
    arm = slim && !legacy ? 3 : 4
  const pieces = [
    // x, y, z, width, height, depth, base, optional overlay, mirror
    [4, 24, 0, 8, 8, 8, [0, 0], [32, 0]],
    [4, 12, 2, 8, 12, 4, [16, 16], [16, 32]],
    [4 - arm, 12, 2, arm, 12, 4, [40, 16], [40, 32]],
    [12, 12, 2, arm, 12, 4, legacy ? [40, 16] : [32, 48], [48, 48], legacy],
    [4, 0, 2, 4, 12, 4, [0, 16], [0, 32]],
    [8, 0, 2, 4, 12, 4, legacy ? [0, 16] : [16, 48], [0, 48], legacy],
  ]
  return views.map(([, u, v], face) => {
    const density = Math.max(unit, 8),
      side = 36 * density
    const data = new Uint8ClampedArray(side * side * 4)
    const mask = new Uint8Array(side * side)
    const depth = new Float32Array(mask.length).fill(-Infinity)
    const axis = [2, 2, 0, 0, 1, 1][face],
      sign = [1, -1, -1, 1, 1, -1][face]
    for (const [x, y, z, a, b, c, base, over, mirror] of pieces) {
      const size = [a, b, c],
        start = [x, y, z],
        full = [16, 32, 8]
      const at = (j) => Math.abs(j) - 1
      const span = (j) => size[at(j)]
      const offset = (j) =>
        18 - full[at(j)] / 2 + (j > 0 ? start[at(j)] : full[at(j)] - start[at(j)] - span(j))
      const near = sign * start[axis] + (sign === 1 ? size[axis] : 0)
      const tile = mirror && axis === 0 ? 5 - face : face
      const [tx, ty] = [
        [c, c],
        [2 * c + a, c],
        [0, c],
        [c + a, c],
        [c, 0],
        [c + a, 0],
      ][tile]
      const overlay = over[1] + ty < h / unit
      for (let j = 0; j < span(v) * density; j++)
        for (let i = 0; i < span(u) * density; i++) {
          const k = i + offset(u) * density + side * (j + offset(v) * density)
          if (near <= depth[k]) continue
          const du = Math.floor((i * unit) / density),
            dv = Math.floor((j * unit) / density)
          const sx = tx * unit + (mirror && axis !== 0 ? span(u) * unit - 1 - du : du)
          const sy = ty * unit + (face === 5 ? span(v) * unit - 1 - dv : dv)
          const pixel = ([s, t]) => 4 * (sx + s * unit + w * (sy + t * unit))
          const lo = pixel(base),
            hi = pixel(over)
          const alpha = overlay ? rgba[hi + 3] / 255 : 0
          for (let ch = 0; ch < 3; ch++)
            data[4 * k + ch] = Math.round(
              rgba[lo + ch] * (1 - alpha) + (alpha ? alpha * rgba[hi + ch] : 0)
            )
          data[4 * k + 3] = 255
          mask[k] = 1
          depth[k] = near
        }
    }
    return { w: side, h: side, rgba: data, mask, mode: 'alpha', threshold: 38 }
  })
}
