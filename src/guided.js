// Geodesic segmentation. A pixel joins the nearest brush stroke according to
// path cost in the image. Crossing a strong color discontinuity costs more
// than travelling along a similar surface. The image border is a weak
// background seed so one foreground stroke can be enough on a simple photo.
export function guidedMask({ w, h, rgba, mask }, seeds) {
  const resolution = Math.min(1, 640 / Math.max(w, h))
  const width = Math.ceil(w * resolution),
    height = Math.ceil(h * resolution)
  const n = width * height
  const label = new Uint8Array(n),
    cost = new Float32Array(n).fill(Infinity)
  const opacity = new Float32Array(n)
  const pixels = new Float32Array(n * 3),
    count = new Uint16Array(n)
  let foreground = false
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        j = Math.floor(y * resolution) * width + Math.floor(x * resolution)
      count[j]++
      opacity[j] += rgba[4 * i + 3]
      for (let c = 0; c < 3; c++) pixels[3 * j + c] += rgba[4 * i + c]
      if (seeds[i]) {
        cost[j] = 0
        label[j] = +(seeds[i] === 1)
        if (label[j]) foreground = true
      }
    }
  if (!foreground) return mask.map((v, i) => (seeds[i] === 2 ? 0 : v))
  const horizontal = new Float32Array(n),
    vertical = new Float32Array(n)
  function edge(i, j) {
    // Fully transparent regions of an existing cutout contain no usable color.
    if (opacity[i] >= 128 !== opacity[j] >= 128) return Infinity
    let diff = 0
    for (let c = 0; c < 3; c++) diff += (pixels[3 * i + c] - pixels[3 * j + c]) ** 2
    return 0.9 + Math.min(diff / 110, 2000)
  }
  for (let j = 0; j < n; j++) {
    opacity[j] /= count[j]
    for (let c = 0; c < 3; c++) pixels[3 * j + c] /= count[j]
    if (j % width) horizontal[j] = edge(j, j - 1)
    if (j >= width) vertical[j] = edge(j, j - width)
    if (j < width || j >= n - width || j % width === 0 || j % width === width - 1)
      cost[j] = Math.min(cost[j], 40)
  }
  function relax(i, j, weight) {
    const value = cost[j] + weight
    if (value < cost[i]) {
      cost[i] = value
      label[i] = label[j]
    }
  }
  for (let pass = 0; pass < 5; pass++) {
    for (let i = 0; i < n; i++) {
      if (i % width) relax(i, i - 1, horizontal[i])
      if (i >= width) relax(i, i - width, vertical[i])
    }
    for (let i = n - 1; i >= 0; i--) {
      if (i % width < width - 1) relax(i, i + 1, horizontal[i + 1])
      if (i < n - width) relax(i, i + width, vertical[i + width])
    }
  }
  return mask.map((_, i) => {
    if (seeds[i]) return +(seeds[i] === 1)
    if (rgba[4 * i + 3] < 128) return 0
    return label[Math.floor(Math.floor(i / w) * resolution) * width + Math.floor((i % w) * resolution)]
  })
}
