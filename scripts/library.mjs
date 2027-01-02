import { readFileSync as read } from 'node:fs'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'
const catalogue = [
  ['Tiger', 'Bengal tiger', '6 views + anatomy guide'],
  ['SprintG2', 'Sprint · red coupe', '6 AI views + 6 paired estimates'],
  ['SupercarG2', 'Red supercar', 'Gradient 2 · depth and finish'],
  ['SupercarLayers', 'Supercar · measured', 'Layered depth · hidden gaps'],
  ['FieldGlass', 'Field binoculars', '6 views · Poly Haven'],
  ['Rat', 'Street rat', '6 views · Poly Haven'],
  ['Boots', 'Wellington boots', '6 views · Poly Haven'],
  ['Plant', 'Potted plant', '6 views · Poly Haven'],
  ['Whale', 'Whale sculpture', '6 views · Poly Haven'],
  ['Lamp', 'Oil lamp', '6 views · Poly Haven'],
  ['Radio', 'Radio transceiver', '6 views · Poly Haven'],
  ['Clock', 'Alarm clock', '6 views · Poly Haven'],
  ['Shell', 'Spider conch', '6 views · Poly Haven'],
  ['VideoCam', 'Movie camera', '6 views · Poly Haven'],
  ['Croissant', 'Croissant', '6 views · Poly Haven'],
  ['Jug', 'Handled jug', '6 views · Poly Haven'],
  ['Watering', 'Watering can', '6 views · Poly Haven'],
  ['Cake', 'Chocolate cake', '6 views · Poly Haven'],
  ['Zebra', 'Plains zebra', '6 views · Wildlife'],
  ['Angel', 'Guardian angel', '6 views · Winged figure'],
  ['Villa', 'Cedar villa', '6 views · Architecture'],
  ['Arch', 'Triumphal arch', '6 views · Architecture'],
  ['Ranger', 'Voxel ranger', '6 views · Blocks'],
  ['Grizzly', 'Grizzly bear', '6 views · Wildlife'],
  ['Horse', 'Chestnut horse', '6 views · Wildlife'],
  ['Wolf', 'Gray wolf', '6 views · Wildlife'],
  ['Pigeon', 'Cher Ami · Smithsonian', '6 renders + scan depth'],
  ['Expedition', 'Expedition 4×4', '6 views · Auto'],
  ['Cottage', 'Stone cottage', '6 views · Auto'],
  ['Bridge', 'Arch bridge', '6 views · Architecture'],
  ['Porcelain', 'Porcelain jar', '6 views · Auto'],
  ['Bicycle', 'City bicycle', '6 renders · Auto'],
  ['Camera', 'Studio camera', '6 renders · Projection'],
  ['Fox', 'Fox', 'Calibrated depth'],
  ['Elephant', 'Elephant', 'Calibrated depth'],
]
function preview(bytes) {
  const p = PNG.sync.read(bytes)
  const s = Math.min(360 / p.width, 218 / p.height)
  const o = new PNG({ width: Math.round(p.width * s), height: Math.round(p.height * s) })
  for (let y = 0; y < o.height; y++)
    for (let x = 0; x < o.width; x++) {
      const i = (x + y * o.width) * 4
      for (let k = 0; k < 4; k++) {
        let sum = 0
        for (let j = 0; j < 4; j++) {
          const u = Math.min(p.width - 1, Math.floor((x + (j % 2 ? 0.75 : 0.25)) / s))
          const v = Math.min(p.height - 1, Math.floor((y + (j > 1 ? 0.75 : 0.25)) / s))
          sum += p.data[(v * p.width + u) * 4 + k]
        }
        o.data[i + k] = Math.round(sum / 4)
      }
    }
  return 'data:image/png;base64,' + PNG.sync.write(o).toString('base64')
}
export function library(saveExample = null) {
  let scripts = ''
  const examples = catalogue.map(([id, title, description]) => {
    const data = id === 'Camera' ? null : read('samples/' + id + '.zip')
    const url = saveExample && data && id !== 'Tiger' ? 'examples/' + id + '.zip' : null
    if (url) saveExample(url, data)
    else if (data)
      scripts +=
        '<script type="application/octet-stream" id="pack' +
        id +
        '">' +
        data.toString('base64') +
        '</script>'
    const png = data
      ? Buffer.from(unzipSync(data, { filter: (e) => e.name === 'Front.png' })['Front.png'])
      : read('samples/Front.png')
    return { id, title, description, thumbnail: preview(png), url }
  })
  return { scripts, examples }
}
