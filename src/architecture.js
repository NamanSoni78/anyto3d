// Recess window and doorway panes only where a dark, rectangular region
// is surrounded by the facade. Keep entrances shallow, never cut through.
export function facadeInsets(photos, boxes, planes, n) {
  return planes.slice(0, 4).map(({ w, h, mask }, i) => {
    const p = photos[i],
      b = boxes[i],
      out = new Float32Array(w * h),
      dark = new Uint8Array(w * h)
    const inset = Math.min(n[0], n[2], n[1]) * 0.026
    for (let y = 0, k = 0; y < h; y++)
      for (let x = 0; x < w; x++, k++) {
        if (!mask[k]) continue
        const u = (x + 0.5) / w,
          v = 1 - (y + 0.5) / h
        const at = 4 * (b.x + Math.floor(b.w * (i % 2 ? 1 - u : u)) + p.w * (b.y + Math.floor(b.h * v)))
        dark[k] = +(p.rgba[at] * 0.25 + p.rgba[at + 1] * 0.6 + p.rgba[at + 2] * 0.15 < 63)
      }
    const stack = new Int32Array(w * h)
    for (let k = 0; k < dark.length; k++) {
      if (!dark[k]) continue
      let x0 = w,
        x1 = 0,
        y0 = h,
        y1 = 0,
        tail = 1,
        background = 0
      stack[0] = k
      dark[k] = 0
      for (let s = 0; s < tail; s++) {
        const j = stack[s],
          x = j % w,
          y = Math.floor(j / w)
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
        if (!x || x === w - 1 || !y || y === h - 1) {
          background++
          continue
        }
        for (const v of [j - 1, j + 1, j - w, j + w]) {
          if (!mask[v]) background++
          if (!dark[v]) continue
          dark[v] = 0
          stack[tail++] = v
        }
      }
      const dx = x1 - x0 + 1,
        dy = y1 - y0 + 1
      if (
        background > 1 ||
        dx < w * 0.048 ||
        dy < h * 0.065 ||
        dx > w * 0.48 ||
        dy > h * 0.55 ||
        tail < dx * dy * 0.68 ||
        dx > dy * 4 ||
        dy > dx * 5
      )
        continue
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const rim = Math.min(x - x0, x1 - x, y - y0, y1 - y)
          out[x + y * w] = Math.min(inset, rim * 1.7 + 0.75)
        }
    }
    return out
  })
}
