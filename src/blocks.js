// Greedy meshing on signed boundary planes. Never share a normal across
// orthogonal faces. A flat rectangular region needs only two triangles.
export function blocks(field, n, w, stride) {
  const position = [],
    index = []
  const step = [1, w, stride],
    base = 1 + w + stride
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3,
      v = (axis + 2) % 3,
      cols = n[u],
      rows = n[v]
    const grid = new Int8Array(cols * rows)
    for (let k = 0; k <= n[axis]; k++) {
      for (let y = 0, m = 0; y < rows; y++)
        for (let x = 0; x < cols; x++, m++) {
          const at = base + k * step[axis] + y * step[v] + x * step[u]
          grid[m] = Number(field[at - step[axis]] > 0) - Number(field[at] > 0)
        }
      for (let y = 0, i = 0; y < rows; y++)
        for (let x = 0; x < cols; x++, i++) {
          const sign = grid[i]
          if (!sign) continue
          let width = 1,
            height = 1
          while (x + width < cols && grid[i + width] === sign) width++
          next: while (y + height < rows) {
            for (let j = 0; j < width; j++) if (grid[i + height * cols + j] !== sign) break next
            height++
          }
          for (let j = 0; j < height; j++) grid.fill(0, i + j * cols, i + j * cols + width)
          const first = position.length / 3
          if (first > 1600000) throw Error('Too many small blocks. Clean the mask or try Draft.')
          const p = [0, 0, 0]
          p[axis] = k + 0.5
          for (let j = 0; j < 4; j++) {
            p[u] = x + 0.5 + (j === 1 || j === 2 ? width : 0)
            p[v] = y + 0.5 + (j >= 2 ? height : 0)
            position.push(...p)
          }
          for (const j of sign > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) index.push(first + j)
        }
    }
  }
  return { position: new Float32Array(position), index: new Uint32Array(index) }
}
