import { canvas, readImage } from './images.js'

export const mapTypes = ['g2', 'layers', 'gradient', 'depth']
export function mapType(p) {
  if (p?.surface) return p.layerB ? 'layers' : 'depth'
  if (p?.gradient) return p.certainty ? 'g2' : 'gradient'
  return null
}
export function setType(photos) {
  const kind = mapType(photos[0])
  return photos.length === 6 && photos.every((p) => mapType(p) === kind) ? kind : null
}

// Packed data uses opaque RGB bytes. Keep the green and blue channels out
// of sRGB interpolation and alpha premultiplication throughout the workflow.
export function decodeMap(photo, image, kind, checkMask = true) {
  const { w, h, rgba } = image
  if (!mapTypes.includes(kind)) throw Error('Unknown depth map type.')
  if (
    w !== photo.w ||
    h !== photo.h ||
    (photo.sourceW &&
      image.sourceW &&
      (photo.sourceW !== image.sourceW || photo.sourceH !== image.sourceH))
  )
    throw Error('Each depth map must match its color image dimensions.')
  const red = new Uint8Array(w * h)
  const packed = kind === 'layers' || kind === 'g2'
  const green = packed ? new Uint8Array(w * h) : null,
    blue = packed ? new Uint8Array(w * h) : null
  let valid = 0,
    total = 0,
    outside = 0
  for (let i = 0; i < red.length; i++) {
    const k = i * 4,
      r = rgba[k],
      g = rgba[k + 1],
      b = rgba[k + 2]
    if (packed && rgba[k + 3] !== 255 && rgba[k + 3] !== 0)
      throw Error('Use opaque RGB for packed maps and black outside the subject.')
    if (!r && packed && (g || b)) throw Error('All channels must be zero outside the depth map.')
    if (kind === 'layers' && r && ((b && !(r >= g && g > b)) || (!b && r === 255 && g)))
      throw Error('Invalid layer order. Check first hit, exit and re-entry in 3D.md.')
    if (!photo.mask[i] && r) outside++
    if (photo.mask[i]) {
      total++
      if (r && (packed || (r === g && r === b))) valid++
    }
    red[i] = r
    if (packed) {
      green[i] = g
      blue[i] = b
    }
  }
  if (checkMask && (!total || valid < 0.85 * (total + (kind === 'depth' ? 0 : outside)))) {
    throw Error(
      packed
        ? 'Map alignment failed. Match the color silhouette and clear all background channels to black.'
        : 'Depth maps must be grayscale and aligned to the subject. Use black outside the silhouette. See 3D.md.'
    )
  }
  if (kind === 'g2') return { gradient: red, certainty: green, roughness: blue }
  if (kind === 'layers') return { surface: red, layerG: green, layerB: blue }
  return kind === 'gradient' ? { gradient: red } : { surface: red }
}
export async function attachMap(p, file, kind, checkMask = true) {
  const image = await readImage(file, 1600, true)
  Object.assign(p, decodeMap(p, image, kind, checkMask))
}
export function mapPixels(p, clip = true) {
  const pixels = new Uint8ClampedArray(p.w * p.h * 4)
  const red = p.surface || p.gradient,
    green = p.layerG || p.certainty,
    blue = p.layerB || p.roughness
  for (let i = 0; i < red.length; i++) {
    const k = i * 4
    pixels[k + 3] = 255
    if (!red[i] || (clip && !p.mask[i])) continue
    pixels[k] = red[i]
    pixels[k + 1] = green ? green[i] : red[i]
    pixels[k + 2] = green ? blue?.[i] || 0 : red[i]
  }
  return pixels
}
export function mapCanvas(p, clip = true) {
  const c = canvas(p.w, p.h)
  c.getContext('2d').putImageData(new ImageData(mapPixels(p, clip), p.w), 0, 0)
  return c
}
