import { estimateViews } from './estimate.js'
import { isolateViews } from './isolate.js'
import { unzipSync } from 'fflate'
self.onmessage = async ({ data: { photos, pack, side, cut } }) => {
  try {
    const name = cut ? 'isolate.onnx' : 'network.onnx'
    const files = unzipSync(pack, { filter: (e) => e.name === name || e.name === 'runtime.wasm' })
    const progress = (i) => self.postMessage({ step: i + 1 })
    if (cut) {
      const masks = await isolateViews(photos, files[name], files['runtime.wasm'], progress)
      self.postMessage(
        { masks },
        masks.map((x) => x.buffer)
      )
    } else {
      const maps = await estimateViews(photos, files[name], files['runtime.wasm'], progress, side)
      self.postMessage(
        { maps },
        maps.map((x) => x.data.buffer)
      )
    }
  } catch (e) {
    self.postMessage({ error: e.message || String(e) })
  }
}
