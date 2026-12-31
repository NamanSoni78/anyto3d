import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const sources = {
  depth: {
    file: 'models/depth-small.onnx',
    id: 'Depth Anything V2 Small',
    url: 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx',
    sha: 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d',
  },
  cut: {
    file: 'models/u2netp.onnx',
    id: 'U²-NetP',
    url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
    sha: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  },
}
function verify(data, { id, sha }) {
  if (createHash('sha256').update(data).digest('hex') !== sha)
    throw Error('Incorrect weights for ' + id + '. Download the pinned models with npm run model.')
  return data
}
export function weights(name = 'depth') {
  const source = sources[name]
  return existsSync(source.file) ? verify(readFileSync(source.file), source) : null
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, source] of Object.entries(sources)) {
    if (!existsSync(source.file)) {
      console.log('Downloading', source.id, 'from', source.url)
      const res = await fetch(source.url)
      if (!res.ok) throw Error(res.status + ' ' + res.statusText)
      const bytes = verify(new Uint8Array(await res.arrayBuffer()), source)
      mkdirSync('models', { recursive: true })
      writeFileSync(source.file, bytes)
    }
    console.log('Verified', source.file, weights(name).length, 'bytes')
  }
}
