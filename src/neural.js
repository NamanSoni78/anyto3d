import { estimateViews, pairedViews } from './estimate.js'
import { isolateViews } from './isolate.js'
import { unzipSync } from 'fflate'
async function loadAsset(asset, base) {
  const response = await fetch(new URL(asset.path, base), { cache: 'force-cache' })
  if (!response.ok) throw Error('Could not download AI files. Check your connection and retry.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length !== asset.size) throw Error('Incomplete AI download. Reload and retry.')
  return bytes
}
self.onmessage = async ({ data: { photos, pack, side, paired, cut, assets, base } }) => {
  try {
    const name = cut ? 'isolate.onnx' : 'network.onnx'
    let model, wasm
    if (assets) {
      ;[model, wasm] = await Promise.all([
        loadAsset(cut ? assets.cut : assets.depth, base),
        loadAsset(assets.runtime, base),
      ])
    } else {
      const files = unzipSync(pack, { filter: (e) => e.name === name || e.name === 'runtime.wasm' })
      model = files[name]
      wasm = files['runtime.wasm']
    }
    const progress = (i) => self.postMessage({ step: i + 1 })
    if (cut) {
      const masks = await isolateViews(photos, model, wasm, progress)
      self.postMessage(
        { masks },
        masks.map((x) => x.buffer)
      )
    } else if (paired) {
      const maps = await pairedViews(photos, model, wasm, progress, side)
      self.postMessage(
        { paired: maps },
        maps.flatMap((m) => [m.gradient.buffer, m.certainty.buffer])
      )
    } else {
      const maps = await estimateViews(photos, model, wasm, progress, side)
      self.postMessage(
        { maps },
        maps.map((x) => x.data.buffer)
      )
    }
  } catch (e) {
    self.postMessage({ error: e.message || String(e) })
  }
}
