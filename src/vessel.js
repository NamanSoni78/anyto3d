import { attachedProfile } from './appendages.js'
import { spans } from './sections.js'
// An open vessel is a user-supplied constraint. The inner wall follows the
// outside, offset by a rolling disk so that tapered walls and a curved base
// retain thickness. Leave the mouth open above a chipped or uneven rim.
export function vessel(pairs, n, fraction) {
  const [nx, ny, nz] = n,
    w = Math.min(nx, nz)
  if (w < 10 || ny < 6) throw Error('Use more detail to fit a hollow vessel.')
  const a = spans(pairs[0], 1, n),
    b = spans(pairs[1], 1, n)
  // Derive a concentric inner chamber from the main body. An offset
  // handle contributes to the silhouette, never to the cavity radius.
  const attachment = attachedProfile(pairs, n)
  if (attachment)
    for (let y = 0; y < ny; y++) {
      const row = attachment.section(y)
      if (!row) {
        a[y][2] = b[y][2] = true
        continue
      }
      a[y] = [row[0], row[2], false]
      b[y] = [row[1], row[2], false]
    }
  const thickness = Math.min(ny * 0.38, Math.max(1.6, w * Math.max(0.012, Math.min(0.18, fraction))))
  const radii = a.map(([cx, rx], y) => Math.min(rx, b[y][1]))
  let lip = ny - 1
  const peak = Math.max(...radii)
  while (
    lip > ny * 0.66 &&
    (radii[lip] < Math.max(peak * 0.21, thickness + 1) ||
      radii[lip] < radii[Math.max(0, lip - Math.ceil(0.06 * ny))] * 0.82 ||
      a[lip][2] ||
      b[lip][2])
  )
    lip--
  if (radii[lip] < thickness + 0.8)
    throw Error('The neck is too small. Reduce vessel wall thickness or use Fine detail.')
  const profile = []
  for (let y = 0; y <= lip; y++) {
    let [x, u] = a[y],
      [z, v] = b[y]
    // Both orthogonal extents normally agree. A large mismatch at a handle
    // should not turn the chamber into a spout.
    u = Math.min(u, 1.15 * v)
    v = Math.min(v, 1.15 * u)
    profile.push([x, z, u, v])
  }
  const wall = profile.map(([x, z, u, v], y) => {
    let rx = u,
      rz = v
    for (let i = Math.max(0, Math.ceil(y - thickness)); i <= Math.min(lip, y + thickness); i++) {
      const d = Math.sqrt(Math.max(0, thickness * thickness - (y - i) ** 2))
      rx = Math.min(rx, profile[i][2] - Math.abs(profile[i][0] - x) - d)
      rz = Math.min(rz, profile[i][3] - Math.abs(profile[i][1] - z) - d)
    }
    return [x, z, u, v, rx, rz]
  })
  return (x, y, z) => {
    const [cx, cz, u, v, rx, rz] = wall[Math.min(y, lip)]
    const dx = x - cx,
      dz = z - cz
    if (Math.min(u, v) < 0.1) return -1
    const outer = attachment
      ? attachment(x, y, z)
      : (1 - Math.sqrt((dx / u) ** 2 + (dz / v) ** 2)) * Math.min(u, v)
    if (Math.min(rx, rz) < 0.1) return outer
    const inner = (Math.sqrt((dx / rx) ** 2 + (dz / rz) ** 2) - 1) * Math.min(rx, rz)
    return Math.min(outer, Math.max(inner, thickness - y - 0.5))
  }
}
