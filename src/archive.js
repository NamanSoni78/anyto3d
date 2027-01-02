import { mapCanvas, setType } from './map-codec.js'
import { validateGuide } from './anatomy.js'
import { unzipSync, zipSync } from 'fflate'
import { views, raster } from './images.js'

export async function unpack(file) {
  if (file.size > 96 * 1024 ** 2) throw Error('Use a ZIP under 96 MB.')
  const seen = new Set()
  let total = 0,
    count = 0
  const result = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      if (entry.name === 'anatomy.json' && entry.originalSize < 80000) return true
      if (!/\.(png|webp|jpe?g)$/i.test(entry.name) || /(^|\/)(\.|__MACOSX)/.test(entry.name))
        return false
      const key = entry.name.split('/').pop().toLowerCase()
      if (seen.has(key)) throw Error('Duplicate image name in ZIP. Give each view a unique filename.')
      seen.add(key)
      total += entry.originalSize
      if (++count > 12 || entry.originalSize > 35 * 1024 ** 2 || total > 120 * 1024 ** 2)
        throw Error('Use six images and up to six maps under 35 MB each and 120 MB combined.')
      return true
    },
  })
  let guide
  if (result['anatomy.json']) {
    guide = validateGuide(JSON.parse(new TextDecoder().decode(result['anatomy.json'])))
    delete result['anatomy.json']
  }
  const entries = Object.entries(result).map(([name, bytes]) => new File([bytes], name.split('/').pop()))
  const files = entries.filter((f) => !/\.(depth|gradient|layers|g2)\.png$/i.test(f.name))
  const maps = entries.filter((f) => !files.includes(f))
  if (maps.length) {
    const kind = maps[0].name.split('.').at(-2).toLowerCase()
    const relative = kind === 'gradient' || kind === 'g2'
    const suffix = '.' + kind + '.png'
    if (maps.some((f) => !f.name.toLowerCase().endsWith(suffix)))
      throw Error(
        'Use either six gradient maps or six calibrated maps. Keep all six suffixes identical.'
      )
    for (const [name] of views) {
      const matching = maps.filter((f) => f.name.toLowerCase() === name.toLowerCase() + suffix)
      const color = files.find(
        (f) => f.name.replace(/\.[^.]+$/, '').toLowerCase() === name.toLowerCase()
      )
      if (!color || matching.length !== 1)
        throw Error(
          'Include all six matching depth PNGs, including ' +
            name +
            suffix +
            ', or use six color images alone.'
        )
      color.mapKind = kind
      color[relative ? 'gradientFile' : 'surfaceFile'] = matching[0]
    }
  }
  if (files.length !== 6) throw Error('Expected six images in the ZIP. Found ' + files.length + '.')
  if (guide) files.anatomy = guide
  return files
}
export async function pack(photos) {
  const files = {}
  const guide = photos.find((p) => p.anatomy)?.anatomy
  if (guide) files['anatomy.json'] = new TextEncoder().encode(JSON.stringify(guide))
  const kind = setType(photos)
  for (const [i, p] of photos.entries()) {
    const blob = await new Promise((ok) => raster(p, 'cut').toBlob(ok))
    if (kind) {
      const map = await new Promise((ok) => mapCanvas(p).toBlob(ok))
      files[views[i][0] + '.' + kind + '.png'] = new Uint8Array(await map.arrayBuffer())
    }
    files[views[i][0] + '.png'] = new Uint8Array(await blob.arrayBuffer())
  }
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
}
