import { bounds, transform, views } from './images.js'

// Compare opposite silhouettes in a common normalized coordinate system.
// Test rotations and reflections of the second image, treating the first
// image as the user's anchor. Avoid "fixing" ambiguous symmetry silently.
const side = 64
function maskOf(p, b) {
  const out = new Uint8Array(side * side)
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const u = b.x + Math.floor(((x + 0.5) * b.w) / side)
      const v = b.y + Math.floor(((y + 0.5) * b.h) / side)
      out[x + y * side] = p.mask[u + v * p.w]
    }
  return out
}
export function orient(p, code) {
  let result = p
  if (code >= 4) result = transform(result, true)
  for (let i = 0; i < code % 4; i++) result = transform(result)
  return result
}
export function audit(photos) {
  const boxes = photos.map(bounds),
    masks = photos.map((p, i) => maskOf(p, boxes[i]))
  const pairs = []
  for (let i = 0; i < 6; i += 2) {
    const a = boxes[i],
      b = boxes[i + 1],
      choices = []
    for (let code = 0; code < 8; code++) {
      let hit = 0,
        union = 0
      for (let y = 0; y < side; y++)
        for (let x = 0; x < side; x++) {
          let u = i === 4 ? x : side - 1 - x,
            v = i === 4 ? side - 1 - y : y
          for (let j = 0; j < code % 4; j++) [u, v] = [v, side - 1 - u]
          if (code >= 4) u = side - 1 - u
          const left = masks[i][x + y * side],
            right = masks[i + 1][u + v * side]
          hit += left & right
          union += left | right
        }
      const aspect = a.w / a.h / (code % 2 ? b.h / b.w : b.w / b.h)
      const score = (hit / Math.max(1, union)) * Math.exp(-0.6 * Math.abs(Math.log(aspect)))
      choices.push({ code, score })
    }
    const current = choices[0].score
    choices.sort((a, b) => b.score - a.score)
    const winner = choices[0]
    const suggest =
      winner.score > 0.73 && winner.score - current > 0.14 && winner.score - choices[1].score > 0.025
    pairs.push({ i, current, score: winner.score, change: suggest ? winner.code : 0 })
  }
  const notes = []
  const aspect = boxes.map((b) => Math.log(b.w / b.h)),
    err = (aspect[0] + aspect[1] - aspect[2] - aspect[3] - aspect[4] - aspect[5]) / 2
  if (Math.abs(err) > 0.19)
    notes.push(
      'The three pairs imply different proportions. Check rotation and perspective, or set known dimensions in Advanced settings.'
    )
  const tiny = boxes.map((b, i) => (Math.max(b.w, b.h) < 360 ? views[i][0] : null)).filter(Boolean)
  if (tiny.length)
    notes.push(
      'Small subject in ' +
        tiny.join(', ') +
        '. A tighter, higher-resolution capture will preserve more texture.'
    )
  if (boxes.some((b, i) => !b.x || !b.y || b.x + b.w >= photos[i].w || b.y + b.h >= photos[i].h))
    notes.push('A mask touches the edge. Check that the full object is in frame.')
  return { pairs, notes }
}

// Surface area, rather than vertex counts, keeps small noisy patches from
// dominating the score. The coverage overlay is a separate display buffer.
export function coverage(mesh, confidence, unique) {
  const { position: p, index } = mesh
  let area = 0,
    good = 0,
    poor = 0
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3
    const u = p[b] - p[a],
      v = p[b + 1] - p[a + 1],
      w = p[b + 2] - p[a + 2]
    const x = p[c] - p[a],
      y = p[c + 1] - p[a + 1],
      z = p[c + 2] - p[a + 2]
    const t = Math.sqrt((v * z - w * y) ** 2 + (w * x - u * z) ** 2 + (u * y - v * x) ** 2)
    area += t
    const q = (confidence[index[i]] + confidence[index[i + 1]] + confidence[index[i + 2]]) / 3
    if (q > 0.55) good += t
    if (q < 0.18) poor += t
  }
  const colors = new Uint8Array(3 * unique.length)
  for (let i = 0; i < unique.length; i++) {
    const q = confidence[unique[i]]
    colors.set(q > 0.55 ? [14, 142, 111] : q < 0.18 ? [243, 35, 16] : [248, 141, 21], i * 3)
  }
  return { colors, good: good / Math.max(area, 1e-9), poor: poor / Math.max(area, 1e-9) }
}
