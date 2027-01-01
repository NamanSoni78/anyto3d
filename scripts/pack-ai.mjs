import { zipSync } from 'fflate'
import { weights } from './model.mjs'
import { readFileSync as read, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
export function packAI() {
  const model = weights()
  const cut = weights('cut')
  if (!model || !cut) return ''
  const wasm = read('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')
  const name =
    'node_modules/.cache/mech3d/' +
    createHash('sha256').update(model).update(cut).update(wasm).digest('hex') +
    '.zip'
  if (!existsSync(name)) {
    mkdirSync('node_modules/.cache/mech3d', { recursive: true })
    writeFileSync(
      name,
      zipSync({ 'network.onnx': model, 'isolate.onnx': cut, 'runtime.wasm': wasm }, { level: 5 })
    )
  }
  return (
    '<script type="application/octet-stream" id="depthPayload">' +
    read(name).toString('base64') +
    '</script>'
  )
}

// Content-addressed assets let the two tools reuse the same cached runtime.
export function webAI(output) {
  const assets = {}
  for (const [id, bytes] of Object.entries({
    depth: weights(),
    cut: weights('cut'),
    runtime: read('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
  })) {
    if (!bytes) throw Error('Missing AI weights. Run npm run model.')
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
    const path = id + '-' + hash + '.bin'
    writeFileSync(output + '/' + path, bytes)
    assets[id] = { path, size: bytes.length }
  }
  return assets
}
