import { bounds, views } from './images.js'
import { mapPixels } from './map-codec.js'

const labels = {
  distance: [
    'Depth',
    'Light areas are closer to the camera. Check that shapes follow the surface rather than lighting or paint.',
  ],
  confidence: [
    'Confidence',
    'Green marks stronger evidence. Amber marks uncertainty. Black inside the silhouette excludes the pixel from the depth fit.',
  ],
  roughness: [
    'Roughness',
    'Dark areas are glossy and light areas are matte. Gray-blue means automatic material. Turn off roughness hints in Advanced to compare.',
  ],
  gaps: [
    'Air gaps',
    'Brighter bands mark wider measured gaps behind the first surface. Dark areas carry only the first hit.',
  ],
  cuts: [
    'Depth cuts',
    'Orange shows material removed by the combined maps, including cuts behind the visible surface. Brighter areas lost more thickness.',
  ],
  packed: ['RGB data', 'These are the actual channel values transferred in the ZIP.'],
  color: ['Color', 'Each reference and depth image share one canvas and silhouette.'],
}
function draw(canvas, p, mode, reverse, i, cuts) {
  const b = bounds(p)
  const scale = Math.min(640 / b.w, 430 / b.h)
  const w = (canvas.width = Math.round(b.w * scale)),
    h = (canvas.height = Math.round(b.h * scale))
  const ctx = canvas.getContext('2d'),
    frame = ctx.createImageData(w, h)
  const original = mode === 'packed' ? mapPixels(p) : p.rgba
  let hasValue = false
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = 4 * (x + y * w),
        k = b.x + Math.floor(((x + 0.5) * b.w) / w) + p.w * (b.y + Math.floor(((y + 0.5) * b.h) / h))
      if (!p.mask[k]) continue
      const a = frame.data
      const z = (p.gradient || p.surface)[k]
      if (mode === 'cuts') {
        const { cols, rows, counts } = cuts.planes[i >> 1]
        const u = Math.floor(((x + 0.5) * cols) / w),
          v = Math.floor(((y + 0.5) * rows) / h)
        const count =
          counts[(views[i][1] > 0 ? u : cols - 1 - u) + (views[i][2] > 0 ? v : rows - 1 - v) * cols]
        const lum = 0.18 * original[k * 4] + 0.35 * original[k * 4 + 1] + 0.07 * original[k * 4 + 2]
        a[j] = count ? 255 : 12 + lum
        a[j + 1] = count ? 55 + 165 * (1 - Math.exp(-count / 5)) : 17 + lum
        a[j + 2] = count ? 25 : 29 + lum
      } else if (mode === 'packed' || mode === 'color') {
        a[j] = original[k * 4]
        a[j + 1] = original[k * 4 + 1]
        a[j + 2] = original[k * 4 + 2]
      } else if (mode === 'confidence') {
        const c = p.certainty[k] / 255
        a[j] = c ? 242 - 206 * c : 0
        a[j + 1] = c ? 128 + 95 * c : 0
        a[j + 2] = c ? 47 + 126 * c : 0
      } else if (mode === 'roughness' && !p.roughness?.[k]) {
        a[j] = 72
        a[j + 1] = 87
        a[j + 2] = 108
      } else {
        let v = z && reverse ? 256 - z : z
        if (mode === 'roughness') v = p.roughness[k]
        if (mode === 'gaps') v = p.layerB[k] ? Math.min(255, 62 + 2 * (p.layerG[k] - p.layerB[k])) : 34
        a[j] = a[j + 1] = a[j + 2] = v
        if (v) hasValue = true
      }
      a[j + 3] = 255
    }
  ctx.putImageData(frame, 0, 0)
  return hasValue
}
export function showDepthMaps(dialog, photos, kind, result, reverse, save) {
  const relative = !!photos[0].gradient
  const modes = [
    'distance',
    ...(kind === 'g2'
      ? ['confidence', 'roughness', 'packed']
      : kind === 'layers'
        ? ['gaps', 'packed']
        : []),
    ...(result?.gradientCuts ? ['cuts'] : []),
    'color',
  ]
  const title = {
    g2: 'Gradient 2',
    gradient: 'Relative depth',
    layers: 'Layered depth',
    depth: 'Calibrated depth',
  }[kind]
  const entries = photos
    .map((p, i) => {
      const fit = result?.gradientReport?.[i]
      const label = fit
        ? fit.mode
        : result?.gradientReport
          ? 'Skipped'
          : relative
            ? 'Relative'
            : 'Measured'
      return (
        '<figure><div><canvas aria-label="' +
        views[i][0] +
        '"></canvas></div><figcaption>' +
        views[i][0] +
        '<small>' +
        label +
        '</small></figcaption></figure>'
      )
    })
    .join('')
  dialog(
    title,
    `
    <div class="tabs">${modes.map((m) => '<button data-channel="' + m + '">' + labels[m][0] + '</button>').join('')}</div>
    <p id="mapHelp"></p>
    <div class="mapPreview">${entries}</div>
    <p id="mapNotes"></p>
    <div class="actions"><div class="spacer"></div><button class="primary" id="saveMaps">Download 12 images</button></div>`,
    'mapInspector'
  )
  const buttons = document.querySelectorAll('[data-channel]')
  const canvases = document.querySelectorAll('.mapPreview canvas')
  function set(mode) {
    buttons.forEach((b) => {
      b.classList.toggle('active', b.dataset.channel === mode)
      b.setAttribute('aria-pressed', String(b.dataset.channel === mode))
    })
    const painted = photos.map((p, i) =>
      draw(canvases[i], p, mode, relative && reverse, i, result?.gradientCuts)
    )
    document.getElementById('mapHelp').textContent = labels[mode][1]
    let note = ''
    if (mode === 'cuts') {
      const { cells, initial } = result.gradientCuts
      note =
        cells.toLocaleString('en-US') +
        ' occupied cells removed (' +
        ((100 * cells) / initial).toFixed(2) +
        '% of the starting volume). This excludes partial-cell adjustments and later smoothing.'
    } else if (mode === 'roughness' && !painted.some(Boolean))
      note = 'This pack uses automatic materials on all six views.'
    else if (kind === 'layers')
      note = result?.gapCount
        ? result.gapCount.toLocaleString('en-US') + ' rays removed hidden material in this build.'
        : 'Choose Auto detect to combine the measured layers.'
    else if (mode === 'packed')
      note = 'Red carries relative depth, green carries confidence and blue carries roughness.'
    else if (result?.gradientViews === 0)
      note = 'Too few consistent views. The current model uses the silhouettes.'
    else if (result?.gradientReport)
      note =
        'Fitted views use a shared check against the silhouettes. Local estimates only carve cells supported from another direction. Skipped maps have no depth influence.'
    else
      note = relative
        ? 'Turn on Gradient depth and generate the model to check agreement.'
        : 'Measured maps use the same depth scale as the object.'
    document.getElementById('mapNotes').textContent = note
  }
  buttons.forEach((b) => (b.onclick = () => set(b.dataset.channel)))
  set('distance')
  const button = document.getElementById('saveMaps')
  button.onclick = async () => {
    button.disabled = true
    try {
      await save()
    } catch (e) {
      document.getElementById('mapNotes').textContent = e.message
    } finally {
      button.disabled = false
    }
  }
}
