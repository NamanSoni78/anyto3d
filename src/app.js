import { attachMap, mapCanvas, mapType, setType } from './map-codec.js'
import { showDepthMaps } from './map-inspector.js'
import { rigs } from './lighting.js'
import { audit, orient } from './quality.js'
import { controls, finishSettings } from './surface.js'
import { comparePhoto } from './compare.js'
import { skinViews } from './skin.js'
import { suggest, needsReview } from './match.js'
import { recommend } from './recognize.js'
import { splitSheet, looksLikeSheet } from './sheets.js'
import { validateGuide } from './anatomy.js'
import { pack, unpack } from './archive.js'
import { loadModel } from './models.js'
import { guidedMask } from './guided.js'
import {
  createElement,
  Box,
  Sparkles,
  Palette,
  FolderArchive,
  Sun,
  Scan,
  Plus,
  Minus,
  Upload,
  Camera,
  FilePlus2,
  BookOpen,
  FolderOpen,
  Save,
  Download,
  ChevronDown,
  Printer,
  SlidersHorizontal,
  Shapes,
  LockKeyhole,
  Pencil,
  Cuboid,
  Columns2,
  Network,
  Maximize,
  Minimize,
  Rotate3d,
  Grid2x2,
  Mouse,
  ScanLine,
  LoaderCircle,
  X,
  CheckCircle2,
  ImagePlus,
  Info,
  RotateCw,
  FlipHorizontal2,
  Undo2,
  Eraser,
  Brush,
  Trash2,
  Image as Photo,
  Replace,
} from 'lucide'
import { Viewer } from './viewer.js'
import { views, readImage, raster, bounds, cutout, transform, canvas, cleanMask } from './images.js'

const icons = {
  Box,
  Sparkles,
  Palette,
  FolderArchive,
  Sun,
  Scan,
  Plus,
  Minus,
  Upload,
  Camera,
  FilePlus2,
  BookOpen,
  FolderOpen,
  Save,
  Download,
  ChevronDown,
  Printer,
  SlidersHorizontal,
  Shapes,
  LockKeyhole,
  Pencil,
  Cuboid,
  Columns2,
  Network,
  Maximize,
  Minimize,
  Rotate3d,
  Grid2x2,
  Mouse,
  ScanLine,
  LoaderCircle,
  X,
  CheckCircle2,
  ImagePlus,
  Info,
  RotateCw,
  FlipHorizontal2,
  Undo2,
  Eraser,
  Brush,
  Trash2,
  Photo,
  Replace,
}
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
const icon = (name) => createElement(icons[name], { 'aria-hidden': 'true' }).outerHTML
all('[data-i]').forEach((el) => (el.outerHTML = icon(el.dataset.i)))
all('button[title]').forEach((b) => b.setAttribute('aria-label', b.title))
let cachedDepth = null,
  refine = true,
  blend = true,
  balance = true,
  makeMaps = true,
  high = false,
  finish = null,
  coat = 'auto',
  wall = 0.055,
  strength = 1
const hasAI = !!WEB_AI || !!$('#depthPayload')
let photos = Array(6).fill(null),
  sample = true,
  worker = null,
  viewer,
  result,
  detail = 160,
  ratio = null,
  slack = 0,
  single,
  timeout,
  busy = false
const names = views.map((v) => v[0])
const modal = $('#modal')
function dialog(title, body, kind = '') {
  modal.className = kind
  $('#dialogTitle').textContent = title
  $('#content').innerHTML = body
  if (!modal.open) modal.showModal()
}
function toast(message) {
  $('#toast').textContent = message
  $('#toast').hidden = false
  clearTimeout(timeout)
  timeout = setTimeout(() => ($('#toast').hidden = true), 5800)
}
function error(e) {
  if (modal.open) modal.close()
  toast(e.message || String(e))
}
$('#close').onclick = () => modal.close()
modal.onclose = () => {
  if (!modal.open) $('#content').replaceChildren()
}
function download(blob, ext, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
    ? filename + '.' + ext
    : ($('#name')
        .value.replace(/[^a-zA-Z0-9 _-]+/g, '')
        .trim() || 'anyto3d') +
      '.' +
      ext
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function resizeName() {
  const ctx = canvas(1, 1).getContext('2d')
  ctx.font = '640 ' + getComputedStyle($('#name')).fontSize + ' Inter'
  $('#name').style.width = Math.max(65, ctx.measureText($('#name').value).width + 2) + 'px'
}
function rename(s) {
  $('#name').value = s
  resizeName()
}
$('#rename').onclick = () => $('#name').select()
$('#name').oninput = resizeName
$('#name').onblur = () => {
  if (!$('#name').value.trim()) rename('Untitled')
}
$('#name').onkeydown = (e) => {
  if (e.key === 'Enter') e.target.blur()
}
document.fonts.ready.then(resizeName)

function thumb(p) {
  const c = canvas(320, 200),
    s = Math.min(320 / p.w, 200 / p.h)
  c.getContext('2d').drawImage(
    raster(p, 'cut'),
    (320 - p.w * s) / 2,
    (200 - p.h * s) / 2,
    p.w * s,
    p.h * s
  )
  return c.toDataURL()
}
function renderCards() {
  $('#cards').innerHTML = ''
  photos.forEach((p, i) => {
    const b = document.createElement('button')
    b.className = 'card'
    b.title = (p ? 'Edit ' : 'Add ') + names[i] + ' view'
    b.innerHTML =
      '<div>' +
      names[i] +
      (p ? icon('Pencil') : '') +
      '</div>' +
      (p
        ? '<img draggable="false" alt="" src="' + thumb(p) + '">'
        : '<div class="placeholder">' + icon('ImagePlus') + '</div>')
    b.onclick = () => (p ? edit(i) : choose(i))
    b.draggable = !!p
    b.ondragstart = (e) => e.dataTransfer.setData('text/plain', 'slot-' + i)
    b.ondragover = (e) => {
      e.preventDefault()
      b.classList.add('drag')
    }
    b.ondragleave = () => b.classList.remove('drag')
    b.ondrop = async (e) => {
      e.preventDefault()
      e.stopPropagation()
      b.classList.remove('drag')
      const f = e.dataTransfer.files,
        from = e.dataTransfer.getData('text/plain')
      if (f.length > 1 || /\.(zip|glb|obj|ply|stl)$/i.test(f[0]?.name)) return batch([...f])
      if (f.length) return replace(i, f[0])
      if (/^slot-[0-5]$/.test(from)) {
        const j = Number(from.at(-1))
        if (i === j) return
        ;[photos[i], photos[j]] = [photos[j], photos[i]]
        changed()
      }
    }
    $('#cards').append(b)
  })
}
const hasGradients = () => photos.length === 6 && photos.every((p) => p?.gradient)
let reverse = false,
  roughnessHints = true
function status() {
  const count = photos.filter(Boolean).length
  if (!viewer) return
  const maps = photos.filter((p) => p?.surface).length
  const kind = setType(photos)
  const fusion = maps && ['auto', 'vehicle'].includes($('#shape').value)
  const blockMode = $('#shape').value === 'blocks'
  const relative = hasGradients()
  $('#detailSource').textContent = relative
    ? result?.gradientViews == null
      ? 'Gradient depth'
      : result.gradientViews
        ? 'Depth · ' + result.gradientViews + '/6'
        : 'Low fit · skipped'
    : 'AI surface detail'
  $('#withAI').setAttribute('aria-label', relative ? 'Gradient depth' : 'AI surface detail')
  $('#depthRow').hidden = (!hasAI && !relative) || !!fusion || blockMode
  $('#depthTools').hidden = count !== 6 || (!kind && (!hasAI || blockMode))
  $('#depthTools').disabled = busy
  $('#depthTools').textContent = kind
    ? kind === 'g2'
      ? 'Inspect G2'
      : kind === 'layers'
        ? 'Inspect layers'
        : 'Inspect maps'
    : 'Gradient 2'
  $('#depthTools').title = kind ? 'Inspect the six depth maps' : 'Build two-pass depth maps locally'
  $('#depthBar').hidden = $('#depthRow').hidden && $('#depthTools').hidden
  all('[data-res]').forEach((b, i) => {
    b.textContent = blockMode
      ? ['32 cells', '64 cells', '96 cells', '128 cells'][i]
      : ['Draft', 'Standard', 'Fine', 'Ultra'][i]
  })
  $('#withAI').disabled = busy
  $('#shape option[value=wildlife]').textContent = photos.some((p) => p?.anatomy)
    ? 'Wildlife · anatomy guide'
    : 'Wildlife · four legs'
  $('#shape option[value=auto]').textContent =
    kind === 'layers'
      ? 'Layered depth · 6 maps'
      : maps
        ? 'Depth fusion · ' + maps + ' maps'
        : 'Auto detect'
  $('#count').innerHTML = (count === 6 ? icon('CheckCircle2') : '') + count + ' / 6'
  $('#example').hidden = !sample
  $('#generate').disabled = count !== 6 || busy || !viewer
  $('#export').disabled = !result || busy
  $('#state').className = result ? 'ready' : ''
  $('#state').textContent = busy
    ? 'Reconstructing'
    : result
      ? 'Model ready'
      : count === 6
        ? 'Ready to build'
        : 'Awaiting images'
  $('#empty').hidden = !!result || busy
  $('#stats').textContent = result ? result.triangles.toLocaleString('en-US') + ' triangles' : ''
  const imported = !!result?.imported
  $('#inspectViews').hidden = busy || count !== 6
  $('#support').hidden = busy || !result?.coverage
  showSupport()
  const canFinish = !!result?.charts && !busy
  $('#finish').hidden = $('[data-format=maps]').hidden = !canFinish
  if (!canFinish) closeFinish()
  $('#meshPanel').hidden = !imported
  $('[data-format=depthzip]').hidden = !(imported || kind)
  $('[data-format=depthzip] small').textContent =
    kind === 'g2'
      ? '6 colors + 6 RGB maps'
      : kind === 'layers'
        ? '6 colors + 6 layered maps'
        : 'Six images + depth maps'

  for (const id of ['.sources', '.settings', '.build']) $(id).hidden = imported
  $('#save').disabled = imported
  $('#compare').hidden = $('#fit').hidden = !result?.scores
  if (result?.scores)
    $('#fit').innerHTML =
      Math.round((result.scores.reduce((a, b) => a + b) / 6) * 100) + '% silhouette fit ' + icon('Info')
  $('#loading').hidden = !busy
  $('#empty p').textContent =
    count === 6 ? 'Generate a model from your six views.' : 'Add six views and generate your model.'
  $('#demo').hidden = count !== 0
}
function stop() {
  worker?.terminate()
  worker = null
  busy = false
}
function changed(resetSample = true) {
  stop()
  viewer?.clear()
  result = null
  if (resetSample) {
    cachedDepth = null
    if (sample) rename('Untitled')
    sample = false
    renderCards()
  }
  status()
}
function settings(res = 160, shape = 'auto', dims = null, tolerance = 0) {
  detail = res
  ratio = dims
  slack = tolerance
  $('#shape').value = shape
  all('[data-res]').forEach((b) => b.classList.toggle('active', +b.dataset.res === detail))
}
function setProject(list, name, isSample = false) {
  $('#mm').value = 100
  refine = true
  blend = true
  balance = makeMaps = true
  high = !isSample && (navigator.deviceMemory ?? 4) >= 8
  finish = null
  coat = 'auto'
  strength = 1
  wall = 0.055
  cachedDepth = null
  photos = list
  reverse = false
  roughnessHints = true
  $('#withAI').checked = hasGradients()
  sample = isSample
  rename(name)
  settings()
  changed(false)
  renderCards()
}
const urlBlob = async (url) => {
  if (!/^data:image\/png;base64,/.test(url)) throw Error('Invalid project image.')
  return (await fetch(url)).blob()
}
async function demo() {
  try {
    const list = await Promise.all(SAMPLES.map(async (url) => readImage(await urlBlob(url))))
    setProject(list, 'Studio camera', true)
    blend = false
    build()
  } catch (e) {
    error(e)
  }
}
function modelPack() {
  if (WEB_AI) return null
  const base64 = $('#depthPayload').textContent
  return Uint8Array.fromBase64
    ? Uint8Array.fromBase64(base64)
    : Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}
// An edit is committed only after all cutouts succeed. Closing the dialog
// cancels the worker and leaves the original masks untouched.
function isolateInDialog(button, list, apply) {
  const label = button.textContent
  const content = $('#content')
  const url = URL.createObjectURL(new Blob([NEURAL], { type: 'text/javascript' }))
  let process
  function finish(message) {
    process?.terminate()
    modal.removeEventListener('close', cancel)
    content.inert = false
    button.textContent = label
    if (message && button.isConnected) button.textContent = 'Retry AI cutout'
    if (message) button.title = message
  }
  const cancel = () => finish()
  try {
    process = new Worker(url, { type: 'module' })
    content.inert = true
    modal.addEventListener('close', cancel)
    button.textContent = 'Loading AI…'
    process.onerror = (e) => finish(e.message || 'Use Guided cut')
    process.onmessage = ({ data }) => {
      if (!modal.open || !button.isConnected) return finish()
      if (data.error) return finish(data.error)
      if (data.masks) {
        finish()
        apply(data.masks)
      } else button.textContent = 'Cutting ' + data.step + ' / ' + list.length + '…'
    }
    const pack = modelPack()
    process.postMessage(
      {
        cut: true,
        pack,
        assets: WEB_AI,
        base: document.baseURI,
        photos: list.map(({ w, h, rgba }) => ({ w, h, rgba })),
      },
      pack ? [pack.buffer] : []
    )
  } catch (e) {
    finish(e.message)
  } finally {
    URL.revokeObjectURL(url)
  }
}
function estimate(side, paired = false) {
  const url = URL.createObjectURL(new Blob([NEURAL], { type: 'text/javascript' }))
  function fail(e) {
    stop()
    status()
    error(
      Error('AI depth could not finish. Turn it off to use the six silhouettes. ' + (e.message || e))
    )
  }
  try {
    worker = new Worker(url, { type: 'module' })
    busy = true
    status()
    $('#stage').textContent = 'Loading depth model'
    $('progress').value = 1
    worker.onerror = fail
    worker.onmessage = ({ data }) => {
      if (data.error) return fail(data.error)
      if (data.paired) {
        stop()
        photos = photos.map((p, i) => {
          const { surface, layerG, layerB, roughness, ...color } = p
          return { ...color, ...data.paired[i] }
        })
        cachedDepth = null
        reverse = false
        $('#withAI').checked = true
        changed(false)
        build()
        return
      }
      if (data.maps) {
        cachedDepth = { side, maps: data.maps }
        stop()
        build()
        return
      }
      if (paired) {
        $('#stage').textContent =
          'Gradient 2 · ' + names[(data.step - 1) >> 1] + ' (' + data.step + '/12)'
        $('progress').value = 3 + 7 * data.step
        return
      }
      $('#stage').textContent = 'AI depth · ' + names[data.step - 1] + ' (' + data.step + '/6)'
      $('progress').value = 3 + (data.step - 1) * 9
    }
    const pack = modelPack()
    worker.postMessage(
      { pack, photos, paired, side, assets: WEB_AI, base: document.baseURI },
      pack ? [pack.buffer] : []
    )
  } catch (e) {
    fail(e)
  } finally {
    URL.revokeObjectURL(url)
  }
}
$('#withAI').onchange = () => changed(false)
$('#depthTools').onclick = () => {
  if (busy || !photos.every(Boolean)) return
  const kind = setType(photos)
  if (kind)
    return showDepthMaps(dialog, photos, kind, result, reverse, async () => {
      download(await pack(photos), 'zip', ($('#name').value || 'Model') + '-' + kind)
    })
  dialog(
    'Create Gradient 2 maps',
    `
    <p>Estimate depth twice for each of your six views, including a mirrored pass. Areas where the estimates disagree get less influence.</p>
    <p>The model runs on this device. The first run may download AI files. You can cancel while it runs.</p>
    <p>Once the model is ready, choose <b>Inspect G2</b> to see depth and confidence or download the 12-image ZIP.</p>
    <div class="actions"><div class="spacer"></div><button class="primary" id="createG2">Create maps</button></div>`
  )
  $('#createG2').onclick = () => {
    modal.close()
    estimate(detail >= 240 ? 518 : 378, true)
  }
}
function build() {
  if (!viewer || busy || !photos.every(Boolean)) return
  const enabled = $('#withAI').checked && !$('#depthRow').hidden
  const gradient = enabled && hasGradients()
  const ai = hasAI && enabled && !gradient
  const side = detail === 320 ? 518 : detail === 240 ? 420 : 336
  if (ai && (!cachedDepth || cachedDepth.side !== side)) return estimate(side)
  const shape = $('#shape').value
  const options = {
    resolution: detail,
    shape,
    ratio,
    slack,
    blend,
    balance,
    refine,
    maps: makeMaps,
    high: high || detail === 320,
    coat: coat === 'auto' ? undefined : coat,
    gradient,
    roughnessHints,
    reverse,
    neural: ai ? cachedDepth.maps : null,
    strength,
    wall,
  }

  const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }))
  try {
    worker = new Worker(url)
    busy = true
    status()
    $('#stage').textContent = 'Preparing images'
    $('progress').value = ai ? 57 : 4
    worker.onerror = (e) => {
      stop()
      status()
      error(Error(e.message || 'Worker failed. Try a current browser.'))
    }
    worker.onmessage = ({ data }) => {
      if (data.percent) {
        $('#stage').textContent = data.message
        $('progress').value = ai ? 57 + 0.42 * data.percent : data.percent
        return
      }
      stop()
      try {
        if (data.error) throw Error(data.error)
        viewer.wildlife = options.shape === 'wildlife'
        viewer.organic = viewer.wildlife || options.shape === 'organic' || photos.some((p) => p.surface)
        viewer.vehicle = data.vehicle
        viewer.show(data)
        viewer.finish(finish || initialFinish())
        if (blend && !data.baked && !data.voxel)
          toast(
            'Texture layout too complex. Direct projection used. Try Standard detail for texture maps.'
          )
        result = {
          scores: data.scores,
          differences: data.differences,
          size: data.size,
          triangles:
            data.geometry.index.length / 3 +
            (data.fur?.position.length || 0) / 9 +
            (data.bristles?.index.length || 0) / 3,
          charts: data.baked,
          coverage: data.support ? { good: data.support.good, poor: data.support.poor } : null,
          method: data.method,
          gains: data.gains,
          ai,
          gradientReport: data.gradientReport,
          gradientCuts: data.gradientCuts,
          gapCount: data.gapCount,
          gradientViews: gradient ? data.gradientViews : null,
          surfaceTriangles: data.geometry.index.length / 3,
          n: data.n,
        }
        if (Math.min(...data.scores) < 0.7)
          toast('Low silhouette overlap. Click silhouette fit to check orientation and masks.')
      } catch (e) {
        error(e)
      }
      status()
    }
    worker.postMessage({ photos, options })
  } catch (e) {
    stop()
    status()
    error(e)
  } finally {
    URL.revokeObjectURL(url)
  }
}
$('#generate').onclick = build
$('#cancel').onclick = () => {
  stop()
  status()
}
all('[data-res]').forEach(
  (b) =>
    (b.onclick = () => {
      if (+b.dataset.res !== detail) {
        settings(+b.dataset.res, $('#shape').value, ratio, slack)
        changed(false)
      }
    })
)
$('#shape').onchange = () => changed(false)
$('#compare').onclick = () => {
  if (result?.scores) comparePhoto(viewer, photos, dialog)
}
$('#inspectViews').onclick = () => {
  try {
    const { pairs, notes } = audit(photos)
    const canOrient = !photos.some((p) => p.surface || p.gradient || p.anatomy)
    const labels = [
      '',
      'Rotate 90°',
      'Rotate 180°',
      'Rotate 270°',
      'Mirror',
      'Mirror and rotate 90°',
      'Flip vertically',
      'Mirror and rotate 270°',
    ]
    dialog(
      'Check views',
      '<p>Opposite views should have matching outlines when mirrored. Scores include aspect ratio. Check perspective, masks and pose before accepting a suggestion.</p>' +
        pairs
          .map(
            ({ i, current, score, change }) =>
              '<div class="checkPair"><img src="' +
              thumb(photos[i]) +
              '" alt="' +
              names[i] +
              '"><img src="' +
              thumb(photos[i + 1]) +
              '" alt="' +
              names[i + 1] +
              '"><div><strong>' +
              names[i] +
              ' / ' +
              names[i + 1] +
              '</strong><br>' +
              Math.round(100 * current) +
              '% agreement' +
              (current < 0.68 ? ' · Review' : '') +
              '</div>' +
              (change && canOrient
                ? '<button class="outline" data-correction="' +
                  i +
                  '">' +
                  labels[change] +
                  ' · ' +
                  names[i + 1] +
                  ' → ' +
                  Math.round(100 * score) +
                  '%</button>'
                : '') +
              '</div>'
          )
          .join('') +
        notes.map((n) => '<p>' + n + '</p>').join('') +
        '<p>Corrections keep the first image in each pair fixed. Only apply one if that image is oriented correctly.</p>'
    )
    all('[data-correction]').forEach(
      (b) =>
        (b.onclick = () => {
          const i = +b.dataset.correction
          photos[i + 1] = orient(photos[i + 1], pairs[i / 2].change)
          changed(false)
          cachedDepth = null
          renderCards()
          $('#inspectViews').click()
        })
    )
  } catch (e) {
    error(e)
  }
}
$('#fit').onclick = () => {
  dialog(
    'Silhouette fit',
    '<p>Click a row to edit that view. Orange shows missing volume, blue shows extra volume. Each score measures overlap between the carved volume and its input outline. Higher is closer. A high score cannot verify hidden surfaces or texture accuracy.</p>' +
      result.scores
        .map(
          (v, i) =>
            '<button class="row score"><canvas></canvas><span>' +
            names[i] +
            '</span><progress value="' +
            v +
            '" max="1"></progress><span>' +
            Math.round(v * 100) +
            '%</span></button>'
        )
        .join('') +
      '<p>' +
      (result.charts ? 'Blended texture' : 'Direct projection') +
      (result.gradientViews != null ? ' · Gradient views used ' + result.gradientViews + '/6' : '') +
      (result.ai ? ' · Local AI relief' : '') +
      (result.method ? ' · ' + result.method : '') +
      (result.coverage
        ? '</p><p>Estimated texture coverage · ' +
          Math.round(100 * result.coverage.good) +
          '% directly visible, ' +
          Math.round(100 * result.coverage.poor) +
          '% poorly seen. Use the scan icon beside the model to inspect the surface.'
        : '') +
      (result.surfaceTriangles !== result.triangles
        ? ' · ' + result.surfaceTriangles.toLocaleString('en-US') + ' body triangles before fur'
        : '') +
      '</p>' +
      '<p>Grid size (width × height × depth) · ' +
      result.n.join(' × ') +
      '</p><p>Check the lowest scoring view for perspective, orientation or stray background pixels. Click a thumbnail to correct its mask.</p>'
  )
  all('.score').forEach((button, i) => {
    const c = button.querySelector('canvas'),
      [_, u, v] = views[i]
    c.width = result.n[Math.abs(u) - 1]
    c.height = result.n[Math.abs(v) - 1]
    const ctx = c.getContext('2d'),
      im = ctx.createImageData(c.width, c.height)
    result.differences[i].forEach((m, k) => {
      const x = k % c.width,
        y = Math.floor(k / c.width)
      if (m)
        im.data.set(
          [[0], [254, 98, 30, 255], [59, 125, 255, 255], [46, 54, 70, 255]][m],
          4 * ((v < 0 ? c.height - 1 - y : y) * c.width + (u < 0 ? c.width - 1 - x : x))
        )
    })
    ctx.putImageData(im, 0, 0)
    button.onclick = () => edit(i)
  })
}
function initialFinish() {
  return finishSettings(
    viewer.vehicle
      ? { roughness: 76, relief: 19, metal: 9 }
      : viewer.organic
        ? { roughness: 100, relief: 32 }
        : {}
  )
}
let gradeTimer
function closeFinish() {
  clearTimeout(gradeTimer)
  if ($('#finishPanel').hidden) return
  if (viewer.mode === 'albedo') {
    viewer.mode = 'texture'
    if (viewer.mesh) viewer.setMode('texture')
    $('[data-mode=texture]').classList.add('active')
  }
  $('#finishPanel').hidden = true
  $('aside').classList.remove('finishing')
}
function renderSamples() {
  const { map, relief, packed } = viewer.surface
  $('#textureSamples').replaceChildren()
  for (const [label, m] of [
    ['Color', map],
    ['Normal', relief],
    ['ORM', packed],
  ]) {
    if (!m) continue
    const c = canvas(170, 96),
      fig = document.createElement('div')
    const ctx = c.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(m.image, 0, 0, 170, 96)
    fig.append(c, label)
    $('#textureSamples').append(fig)
  }
}
function applyFinish() {
  clearTimeout(gradeTimer)
  if (!viewer.surface || $('#finishPanel').hidden) return
  viewer.finish(finish || initialFinish())
  renderSamples()
}
function fields() {
  const { map, packed } = viewer.surface
  const values = finish || initialFinish()
  const host = $('#finishFields')
  host.innerHTML = ''
  for (const [key, label, min, max] of controls) {
    if (!packed && ['relief', 'occlusion'].includes(key)) continue
    if (key === 'roughness') {
      host.insertAdjacentHTML(
        'beforeend',
        '<div class="tabs" id="presets"><button>Matte</button><button>Glazed</button><button>Metal</button></div>'
      )
      all('#presets button').forEach(
        (b, i) =>
          (b.onclick = () => {
            finish = { ...values, roughness: [98, 30, 49][i], metal: [0, 0, 87][i] }
            fields()
            $('#lit').click()
            applyFinish()
          })
      )
    }
    if (key === 'shadows')
      host.insertAdjacentHTML(
        'beforeend',
        '<details id="toneControls"><summary>Shadows and highlights</summary></details>'
      )
    const row = document.createElement('div')
    row.innerHTML =
      '<label for="fx-' +
      key +
      '">' +
      label +
      '<output></output></label><input type="range" id="fx-' +
      key +
      '" min="' +
      min +
      '" max="' +
      max +
      '">'
    if (key === 'shadows' || key === 'highlights') $('#toneControls').append(row)
    else host.append(row)
    const range = row.querySelector('input'),
      out = row.querySelector('output')
    const display = () =>
      (out.value =
        key === 'exposure'
          ? (values[key] / 100).toFixed(2) + ' EV'
          : values[key] + (key === 'warmth' ? '' : '%'))
    range.value = values[key]
    display()
    range.oninput = () => {
      values[key] = +range.value
      finish = values
      display()
      clearTimeout(gradeTimer)
      gradeTimer = setTimeout(applyFinish, 65)
    }
    range.onchange = applyFinish
  }
  const peak = Math.max(0, ...(result.gains || []).flat().map((x) => Math.abs(1 - x)))
  $('#finishInfo').textContent =
    map.image.width +
    ' × ' +
    map.image.height +
    ' px · ' +
    (balance ? 'Max color correction ' + Math.round(peak * 100) + '%' : 'Color matching off') +
    '. ' +
    (packed
      ? 'Relief and roughness are estimates. ORM stores occlusion, roughness and metallic.'
      : 'Material maps disabled.')
}
$('#finish').onclick = () => {
  $('#studioPreset').innerHTML = lampOptions()
  $('#studioPreset').onchange = () => {
    viewer.lighting(undefined, +$('#studioPreset').value)
    $('#lit').click()
  }
  $('aside').classList.add('finishing')
  $('#finishPanel').hidden = false
  $('aside').scrollTop = 0
  $('#lit').click()
  fields()
  renderSamples()
}
$('#resetFinish').onclick = () => {
  finish = null
  fields()
  applyFinish()
}
$('#finishDone').onclick = () => {
  applyFinish()
  closeFinish()
}
$('#getMaps').onclick = () => {
  applyFinish()
  $('[data-format=maps]').click()
}
$('#lit').onclick = () => $('[data-mode=texture]').click()
$('#flat').onclick = () => {
  viewer.setMode('albedo')
  showSupport()
  all('[data-mode]').forEach((tab) => tab.classList.remove('active'))
  $('#flat').classList.add('active')
  $('#lit').classList.remove('active')
}
$('#advanced').onclick = () => {
  dialog(
    'Advanced settings',
    `<h3>Object proportions</h3><p>Leave all fields empty to estimate proportions. For more accurate scaling, enter the three lengths in the same unit. Export size is normalized.</p>
 <div class="row">${['Width', 'Height', 'Depth'].map((label, i) => '<label>' + label + '<input class="dimension" type="number" step="any" min="0" placeholder="Auto" value="' + (ratio?.[i] || '') + '"></label>').join('')}</div>
 <div ${$('#shape').value === 'vessel' ? '' : 'hidden'}>
 <h3>Open vessel</h3>
 <label for="wall">Wall thickness · <output id="wallValue">${+(wall * 100).toFixed(1)}%</output></label>
 <input id="wall" type="range" min="1.5" max="16" step=".5" value="${+(wall * 100).toFixed(1)}">
 <p>Estimated as a percentage of the narrower horizontal dimension. Use Fine detail for thin walls or a narrow neck.</p></div>
 <div ${$('#shape').value === 'blocks' ? 'hidden' : ''}><h3>Surface</h3>
 <label><input id="blend" type="checkbox" ${blend ? 'checked' : ''}> Blend visible views into one texture</label>
 <label><input id="balance" type="checkbox" ${balance ? 'checked' : ''}> Match exposure and color across views</label>
 <label><input id="refine" type="checkbox" ${refine ? 'checked' : ''}> Align details along texture seams</label>
 <label><input id="makeMaps" type="checkbox" ${makeMaps ? 'checked' : ''}> Generate normal and material maps</label>
 <label><input id="high" type="checkbox" ${high ? 'checked' : ''}> Up to 4K textures on Fine</label>
 <p>Ultra uses up to 4K automatically with blending. Use Standard on low-memory devices.</p>
 <label ${setType(photos) === 'g2' ? '' : 'hidden'}><input id="roughnessHints" type="checkbox" ${roughnessHints ? 'checked' : ''}> Use blue channel for surface roughness</label>
 <label for="coat">Coat geometry in the textured preview and GLB</label>
 <select id="coat"><option value="auto">Auto · short fur in Wildlife</option><option value="off">Off</option><option value="short">Short fur</option><option value="long">Shaggy fur</option></select>
 <div ${hasAI || hasGradients() ? '' : 'hidden'}><label for="strength">Depth strength · <output id="level">${Math.round(strength * 100)}%</output></label>
 <input id="strength" type="range" min="20" max="200" step="5" value="${Math.round(strength * 100)}">
 <label ${hasGradients() ? '' : 'hidden'}><input type="checkbox" id="reverse" ${reverse ? 'checked' : ''}> Darker pixels are nearer</label>
 <p ${hasGradients() ? '' : 'hidden'}>White is near by default. Zero is always background. 100% is the calibrated default for relative maps. Higher values can cause dents. Use Inspect maps to check the fit.</p>
 <p ${hasGradients() ? 'hidden' : ''}>Optional local relief from Depth Anything V2 Small. Estimates may distort flat surfaces. Rounded surfaces and animals use a gentler effect. Calibrated depth takes priority.</p></div>
 </div><h3>View alignment</h3><label><input id="tolerance" type="checkbox" ${slack ? 'checked' : ''}> Allow a small mismatch between opposite views</label><p>Relaxes the intersection by two grid cells. This can preserve thin parts but may also fill small openings.</p><div class="actions"><button class="outline" id="reset">Reset</button><div class="spacer"></div><button class="primary" id="apply">Apply settings</button></div>`
  )
  $('#coat').value = coat
  $('#wall').oninput = () => ($('#wallValue').textContent = $('#wall').value + '%')
  $('#strength').oninput = () => ($('#level').textContent = $('#strength').value + '%')
  $('#reset').onclick = () => {
    $('#wall').value = 5.5
    $('#wall').oninput()
    $('#reverse').checked = false
    $('#roughnessHints').checked = true
    $('#strength').value = 100
    $('#level').textContent = '100%'
    $('#refine').checked = $('#balance').checked = $('#makeMaps').checked = true
    $('#high').checked = false
    $('#blend').checked = true
    $('#coat').value = 'auto'
    all('.dimension').forEach((input) => (input.value = ''))
    $('#tolerance').checked = false
  }
  $('#apply').onclick = () => {
    const d = all('.dimension').map((input) => input.value)
    if (d.some(Boolean) && d.some((x) => !(+x > 0 && Number.isFinite(+x))))
      return all('.dimension')
        .find((el) => !(el.valueAsNumber > 0))
        .focus()
    ratio = d.some(Boolean) ? d.map(Number) : null
    slack = $('#tolerance').checked ? 2 : 0
    refine = $('#refine').checked
    balance = $('#balance').checked
    makeMaps = $('#makeMaps').checked
    high = $('#high').checked
    blend = $('#blend').checked
    coat = $('#coat').value
    wall = Number($('#wall').value) / 100
    roughnessHints = $('#roughnessHints').checked
    reverse = $('#reverse').checked
    strength = Number($('#strength').value) / 100
    modal.close()
    changed(false)
  }
}
$('#guide').onclick = () =>
  dialog(
    'Capture guide',
    `
 <h3>1. Keep the same pose</h3><p>Photograph one stationary subject straight on from all six sides. Step back and zoom in to reduce perspective. Use even lighting, a contrasting plain background and leave a clear margin. Transparent PNG cutouts work best.</p>
 <h3>2. Match the directions</h3><p>Choose a front. <b>Left</b> is taken from your left as you face the front. On the left image, the front points right. On the right image, it points left. Keep the back upright.</p>
 <p>For <b>top</b>, the front faces the bottom edge. For <b>bottom</b>, it faces the top edge. Both keep the object's right side on the right. Rotate or flip in the editor as needed.</p>
 <h3>3. Review each outline</h3><p>Name the files Front, Back, Left, Right, Top and Bottom for automatic assignment. Click a thumbnail to fix the cutout. Purple marks the background. Remove shadows and restore missing pieces. In the full edition, try AI cutout on busy backgrounds. Check fine edges before applying it. Use Guided cut to mark foreground and background on complex photos.</p>
 <h3>4. Pick a shape</h3>
 <p><b>Auto detect</b> looks for round sections, wheels and supported frames. <b>Preserve edges</b> keeps the plain outline intersection, useful for buildings. Use <b>Sculpture</b> for standing statues and <b>Open bowl or vase</b> to infer a hollow interior. Adjust the wall thickness in Advanced settings.</p>
 <p>Choose <b>House or monument</b> for buildings with eaves, rectilinear walls or arched openings. Dark rectangular panes can become recesses. Choose <b>Winged figure</b> for a centered standing figure with two raised wings behind it. <b>Voxel blocks</b> keeps pixel edges and joins flat faces. You can import a PNG skin from the Project menu.</p>
 <p><b>Vehicle</b> fits two or three axles from the tire contact patches. Keep the wheels straight, clear the ground shadow and show the full side in Front or Left. Dark rims can need this preset. Windows use the source colors.</p>
 <p><b>Wildlife</b> estimates a standing four-legged animal from these views. Use a right-facing full profile for Front, the opposite profile for Back, a head-on Right, and rear Left. Show gaps beneath the belly and between the paws. With an optional anatomy.json guide, the app fits those cross sections to your views. Use <b>Animal · organic</b> for other poses.</p>
 <p>Use six images of the same still subject. For a single 3 × 2 reference sheet use Front, Back, Right across the first row and Left, Top, Bottom below. Add six .g2.png RGB maps for relative depth, confidence and roughness. Use .layers.png for measured gaps. Earlier .gradient.png and .depth.png maps still work. Weak gradients are skipped.</p>
 <p>Use Finish to inspect base color and adjust surface maps after blending. Hidden surfaces are estimates. AI detail can add local relief but can mistake lighting for shape. Compare in Solid and check the back and underside before exporting. GLB embeds textures and optional fur. STL contains only the surface.</p>`
  )

function choose(i) {
  single = i
  $('#single').click()
}
async function replace(i, file) {
  try {
    const p = await readImage(file)
    if (sample) setProject(Array(6).fill(null), 'Untitled')
    photos[i] = p
    changed()
    edit(i)
  } catch (e) {
    error(e)
  }
}
$('#single').onchange = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) replace(single, file)
}
$('#import').onclick = () => $('#photos').click()
$('#photos').onchange = (e) => {
  const files = [...e.target.files]
  e.target.value = ''
  if (files.length) batch(files)
}
document.ondragover = (e) => e.preventDefault()
document.ondrop = (e) => {
  e.preventDefault()
  if (!modal.open && e.dataTransfer.files.length) batch([...e.dataTransfer.files])
}
$('#skin').onclick = () => $('#skinFile').click()
$('#skinFile').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) importSkin(file)
}
async function importSkin(file, fromBatch = false) {
  try {
    const image = await readImage(file)
    const classic = skinViews(image)
    const legacy = image.w !== image.h
    dialog(
      'Import character skin',
      '<p>Choose the arm width for this PNG. The studio projects the base and overlay into six editable views. Raised layers are flattened.</p><div id="skinPreview"></div>' +
        (fromBatch ? '<button id="plainPhoto" class="quiet">Use as a regular photo</button>' : '') +
        '<div class="actions"><button class="outline" id="skinOther">Change PNG</button><div class="spacer"></div>' +
        (legacy ? '' : '<button class="outline" id="skinSlim">Slim · 3 px</button>') +
        '<button class="primary" id="skinClassic">Classic · 4 px</button></div>'
    )
    for (const i of [0, 1, 3]) $('#skinPreview').append(raster(classic[i], 'cut'))
    if (fromBatch) $('#plainPhoto').onclick = () => batch([file], 'single')
    $('#skinOther').onclick = () => $('#skinFile').click()
    const chooseSkin = (slim) => {
      modal.close()
      setProject(slim ? skinViews(image, true) : classic, file.name.replace(/\.[^.]+$/, '').slice(0, 48))
      settings(88, 'blocks')
      status()
      build()
    }
    $('#skinClassic').onclick = () => chooseSkin(false)
    if (!legacy) $('#skinSlim').onclick = () => chooseSkin(true)
  } catch (e) {
    error(e)
  }
}
$('#loadSheet').onclick = () => $('#sheetFile').click()
$('#sheetFile').onchange = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) batch([file], 'sheet')
}
async function batch(files, mode = 'auto', prepared = null) {
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) return importArchive(files[0])
  if (files.length === 1 && /\.(glb|obj|ply|stl)$/i.test(files[0].name)) return openModel(files[0])
  if (files.length > 6) return toast('Choose up to six photos at a time.')
  try {
    let list = sample || files.length === 6 ? Array(6).fill(null) : photos.slice()
    let sheet = false
    const pending = [],
      assigned = new Set()
    for (const file of files) {
      const p =
        prepared?.[files.indexOf(file)] || (await readImage(file, mode === 'sheet' ? 3200 : 1600))
      if (
        files.length === 1 &&
        mode === 'auto' &&
        /\.png$/i.test(file.name) &&
        [64, 128, 256, 512, 1024].includes(p.w) &&
        (p.w === p.h || p.w === p.h * 2) &&
        (p.w === 64 || /skin/i.test(file.name))
      )
        return importSkin(file, true)
      if (files.length === 1 && (mode === 'sheet' || (mode === 'auto' && looksLikeSheet(p)))) {
        if (mode === 'auto' && Math.max(p.w, p.h) === 1600) return batch(files, 'sheet')
        list = splitSheet(p)
        sheet = true
        break
      }
      if (file.mapKind) await attachMap(p, file.gradientFile || file.surfaceFile, file.mapKind)
      const i = names.findIndex((n) => new RegExp('(^|[^a-z])' + n + '([^a-z]|$)', 'i').test(file.name))
      if (i < 0 || assigned.has(i)) pending.push(p)
      else {
        list[i] = p
        assigned.add(i)
      }
    }
    const fixed = new Set(assigned)
    for (const p of pending) {
      let i = list.indexOf(null)
      if (i === -1) i = list.findIndex((_, j) => !assigned.has(j))
      list[i] = p
      assigned.add(i)
    }
    const guess = pending.length >= 2 && files.length === 6 && !files.anatomy
    const warning = prepared
      ? '<p>Background detected along the edges. Check the cutouts before building. ' +
        (hasAI ? 'Try AI cutout or edit individual views.' : 'Edit individual views after import.') +
        '</p>'
      : ''
    dialog(
      sheet ? 'Check the six panels' : 'Match the views',
      (sheet
        ? '<p>The sheet was split into six panels. Check Left and Right before building. <button class="quiet" id="onePhoto">Use as one image</button></p>'
        : '') +
        warning +
        (guess
          ? '<p id="pairHint">Check the suggested pairs, especially Left and Right. For animals the face goes in Right and the paws face the Bottom camera.</p><button class="quiet" id="pairViews">Match pairs</button>'
          : '') +
        '<p>Choose a side for each photo. Changing one assignment swaps the two views. Fix any missing or incorrect cutouts after import.</p><div id="review"></div><div class="actions"><button id="isolateAll" class="outline" hidden>AI cutout</button><div class="spacer"></div><button class="primary" id="confirm">Use images</button></div>'
    )
    if (sheet) {
      $('#onePhoto').onclick = () => batch(files, 'single')
      $('#confirm').textContent = 'Build from sheet'
    }
    const redraw = () => {
      $('#review').innerHTML = list
        .map((p, i) =>
          p
            ? '<div class="row review"><img alt="Photo ' +
              (i + 1) +
              '" src="' +
              thumb(p) +
              '"><select aria-label="Assign photo ' +
              (i + 1) +
              '" data-slot="' +
              i +
              '">' +
              names
                .map(
                  (n, j) =>
                    '<option value="' + j + '" ' + (i === j ? 'selected' : '') + '>' + n + '</option>'
                )
                .join('') +
              '</select></div>'
            : ''
        )
        .join('')
      all('[data-slot]').forEach(
        (el) =>
          (el.onchange = () => {
            const i = +el.dataset.slot,
              j = +el.value
            ;[list[i], list[j]] = [list[j], list[i]]
            redraw()
          })
      )
    }
    const cut = $('#isolateAll')
    list = list.map((p) => p && { ...p })
    const targets = list.filter((p) => p && !p.surface && !p.gradient)
    if (guess) {
      const initial = list.slice()
      let paired = false
      $('#pairViews').onclick = () => {
        try {
          list = paired ? initial.slice() : suggest(initial, fixed)
          paired = !paired
          $('#pairViews').textContent = paired ? 'Restore file order' : 'Match pairs'
          $('#pairHint').textContent = paired
            ? 'Suggested pairs. Check the direction of each pair. For animals put the face in Right and the underside in Bottom.'
            : 'Original file order. You can assign directions manually.'
          redraw()
        } catch {
          $('#pairHint').textContent =
            'One or more cutouts are empty. Check masks and assign each side manually.'
        }
      }
      if (!list.some(needsReview)) $('#pairViews').click()
    }
    redraw()
    if (prepared) $('#confirm').textContent = 'Build model'
    if (hasAI && targets.length) {
      cut.hidden = false
      let before
      cut.onclick = () => {
        if (before) {
          for (const [i, p] of targets.entries()) p.mask = before[i]
          before = null
          cut.textContent = 'AI cutout'
          redraw()
        } else
          isolateInDialog(cut, targets, (masks) => {
            before = targets.map((p) => p.mask)
            targets.forEach((p, i) => (p.mask = masks[i]))
            cut.textContent = 'Undo AI cutout'
            redraw()
          })
      }
    }
    $('#confirm').onclick = () => {
      modal.close()
      if (sample || files.length === 6 || sheet) {
        if (files.anatomy && list[0]) list[0].anatomy = files.anatomy
        setProject(
          list,
          prepared ? mode : sheet ? files[0].name.replace(/\.[^.]+$/, '').slice(0, 48) : 'Untitled'
        )
        if (list.every(Boolean)) {
          settings(240, recommend(list))
          status()
          if (sheet || prepared) build()
        }
      } else {
        photos = list
        changed()
      }
    }
  } catch (e) {
    error(e)
  }
}
function edit(i) {
  let p = { ...photos[i], mask: photos[i].mask.slice() },
    carving = false,
    channel = '',
    tool = 0,
    previous = null,
    seeds = null
  p.depth = p.depth?.slice()
  if (p.certainty && !p.roughness) p.roughness = new Uint8Array(p.mask.length)
  const history = []
  dialog(
    names[i] + ' view',
    `<p>Purple is removed. Adjust the cutout first, then brush over the image to refine it.</p>
 <div class="row"><select id="method" aria-label="Cutout method"><option value="auto">Auto cutout</option><option value="edge">Connected background</option><option value="alpha">Transparency only</option><option value="full">Use entire frame</option></select>
 <label>Threshold <input type="range" min="1" max="160" id="threshold"></label></div>
 <div class="row tools"><button class="outline" id="cutAI" hidden>AI cutout</button><button class="outline" id="dust">Clear specks</button><button class="outline" id="carve">Carve depth</button><label id="insetLabel" hidden>Depth <input type="range" min="2" max="100" value="25" id="inset"><output>25%</output></label></div>
 <div class="row tools channelBrush" ${p.certainty ? '' : 'hidden'}>
 <select id="paintChannel" aria-label="Brush channel"><option value="">Edit cutout</option><option value="certainty">G2 · Confidence</option><option value="roughness">G2 · Roughness</option><option value="gradient">G2 · Depth</option></select>
 <label id="amountLabel" hidden>Value <input id="paintValue" type="range" min="0" max="100" value="0"><output id="brushAmount">0%</output></label>
 </div><div class="paintbox"><canvas id="paint"></canvas></div>
 <div class="row tools"><button class="outline" id="guided">Guided cut</button><button class="outline chosen" id="erase">${icon('Eraser')}Erase</button><button class="outline" id="restore">${icon('Brush')}Restore</button><label>Size <input type="range" id="radius" min="1" max="70" value="14"></label></div>
 <div class="row tools"><button id="rotate">${icon('RotateCw')}Rotate</button><button id="flip">${icon('FlipHorizontal2')}Flip</button><button id="undo">${icon('Undo2')}Undo</button><button id="invert">Invert</button></div>
 <div class="actions"><button id="remove" class="danger icon" title="Remove view">${icon('Trash2')}</button><button class="outline" id="replace">${icon('Replace')}Replace</button><span class="spacer"></span><button class="primary" id="apply">Apply changes</button></div>`,
    'editor'
  )
  const c = $('#paint'),
    ctx = c.getContext('2d')
  function draw() {
    c.width = p.w
    c.height = p.h
    ctx.drawImage(raster(p, 'overlay'), 0, 0)
    if (channel) {
      const img = ctx.getImageData(0, 0, p.w, p.h)
      for (let k = 0; k < p.mask.length; k++) {
        if (!p.mask[k] || !p.gradient[k]) continue
        const v = p[channel][k] / 255,
          a = img.data,
          j = k * 4
        const rgb =
          channel === 'certainty'
            ? [255 - 225 * v, 75 + 150 * v, 35 + 130 * v]
            : channel === 'roughness' && !v
              ? [61, 90, 143]
              : [255 * v, 255 * v, 255 * v]
        for (let d = 0; d < 3; d++) a[j + d] = 0.34 * a[j + d] + 0.66 * rgb[d]
      }
      ctx.putImageData(img, 0, 0)
    }
    if (!channel && p.depth) {
      const img = ctx.getImageData(0, 0, p.w, p.h)
      for (let k = 0; k < p.depth.length; k++)
        if (p.depth[k]) {
          img.data[k * 4] *= 0.3
          img.data[k * 4 + 1] = 205
          img.data[k * 4 + 2] = 255
        }
      ctx.putImageData(img, 0, 0)
    }
    if (seeds) {
      const img = ctx.getImageData(0, 0, p.w, p.h)
      for (let j = 0; j < seeds.length; j++)
        if (seeds[j]) {
          img.data[4 * j] = seeds[j] === 1 ? 36 : 255
          img.data[4 * j + 1] = seeds[j] === 1 ? 215 : 66
          img.data[4 * j + 2] = 102
        }
      ctx.putImageData(img, 0, 0)
    }
    $('#cutAI').hidden = !hasAI || !!p.surface || !!p.gradient || !!seeds || carving
    $('#method').disabled = !!seeds || !!channel
    $('#paintChannel').disabled = !!seeds || carving
    $('#method').value = p.mode
    $('#threshold').value = p.threshold
    $('#threshold').disabled =
      !!channel || !!seeds || ['alpha', 'full'].includes(p.mode) || (p.mode === 'auto' && hasAlpha(p))
    $('#undo').disabled = !history.length
  }
  function hasAlpha(p) {
    let count = 0
    for (let k = 3; k < p.rgba.length; k += 4)
      if (p.rgba[k] < 128 && ++count > p.w * p.h * 0.002) return true
    return false
  }
  function push() {
    history.push({ p: { ...p, depth: p.depth?.slice(), mask: p.mask.slice() }, seeds: seeds?.slice() })
    if (history.length > 6) history.shift()
  }
  $('#cutAI').onclick = () =>
    isolateInDialog($('#cutAI'), [p], ([mask]) => {
      push()
      p.mask = mask
      draw()
    })
  $('#method').onchange = () => {
    push()
    p.mode = $('#method').value
    p.mask = cutout(p, p.mode, p.threshold)
    draw()
  }
  $('#threshold').onpointerdown = push
  $('#threshold').oninput = () => {
    p.threshold = +$('#threshold').value
    p.mask = cutout(p, p.mode, p.threshold)
    draw()
  }
  $('#undo').onclick = () => {
    if (history.length) {
      const last = history.pop()
      p = last.p
      seeds = last.seeds
    }
    draw()
  }
  $('#rotate').onclick = () => {
    push()
    p = transform(p)
    draw()
  }
  $('#flip').onclick = () => {
    push()
    p = transform(p, true)
    draw()
  }
  $('#invert').onclick = () => {
    push()
    p.mask = p.mask.map((x) => 1 - x)
    draw()
  }
  $('#dust').onclick = () => {
    push()
    p.mask = cleanMask(p, 0.004)
    draw()
  }
  $('#inset').oninput = (e) => ($('#insetLabel output').textContent = e.target.value + '%')
  $('#paintValue').oninput = () => ($('#brushAmount').textContent = $('#paintValue').value + '%')
  $('#paintChannel').onchange = () => {
    channel = $('#paintChannel').value
    const instructions = {
      certainty:
        'Paint 0% to ignore unreliable depth, or increase confidence up to 100%. Green indicates stronger influence. Red areas have less.',
      roughness:
        'Paint low values on glossy areas and high values on matte surfaces. Zero uses automatic finish, shown in blue.',
      gradient:
        'Paint the source depth channel. White is near by default. Black outside the subject stays protected.',
    }
    $('#content p').textContent =
      instructions[channel] ||
      'Purple is removed. Adjust the cutout first, then brush over the image to refine it.'
    $('#amountLabel').hidden = !channel
    $('#paintValue').value = channel === 'certainty' ? 0 : 50
    $('#paintValue').oninput()
    for (const id of ['#guided', '#dust', '#invert', '#carve']) $(id).disabled = !!channel
    $('#erase').textContent = channel ? 'Paint' : 'Erase'
    $('#restore').textContent = channel === 'roughness' ? 'Auto' : channel ? '100%' : 'Restore'
    $('#erase').click()
    draw()
  }
  $('#carve').onclick = () => {
    if (seeds) $('#guided').click()
    carving = !carving
    $('#insetLabel').hidden = !carving
    $('#guided').disabled = carving
    $('#carve').classList.toggle('chosen', carving)
    $('#carve').textContent = carving ? 'Finish depth' : 'Carve depth'
    $('#content p').textContent = carving
      ? 'Paint a recess in cyan. Depth is a fraction of local thickness. Restore clears it. Generate again to see the result.'
      : 'Purple is removed. Cyan marks painted recesses.'
    $('#erase').textContent = carving ? 'Carve' : 'Erase'
    $('#erase').click()
  }
  $('#guided').onclick = () => {
    history.length = 0
    seeds = seeds ? null : new Uint8Array(p.w * p.h)
    $('#guided').classList.toggle('chosen', !!seeds)
    $('#guided').textContent = seeds ? 'Finish guide' : 'Guided cut'
    $('#content p').textContent = seeds
      ? 'Mark the subject with Keep (green) and unwanted areas with Erase (red). Purple is removed. Add strokes to refine, then finish the guide.'
      : 'Purple is removed. Brush to make final adjustments. Changing the threshold or cutout method resets the mask.'
    for (const id of ['#rotate', '#flip', '#invert']) $(id).disabled = !!seeds
    $('#restore').innerHTML = icon('Brush') + (seeds ? 'Keep' : 'Restore')
    $('#restore').click()
    draw()
  }
  for (const [j, id] of ['#erase', '#restore'].entries())
    $(id).onclick = () => {
      tool = j
      $('#erase').classList.toggle('chosen', !tool)
      $('#restore').classList.toggle('chosen', !!tool)
    }
  const stroke = (e) => {
    const box = c.getBoundingClientRect(),
      s = p.w / box.width,
      r = +$('#radius').value * s
    const x = (e.clientX - box.left) * s,
      y = (e.clientY - box.top) * s
    const [u, v] = previous || [x, y]
    const steps = Math.max(1, Math.ceil(Math.hypot(x - u, y - v) / Math.max(0.5, r * 0.5)))
    for (let k = 1; k <= steps; k++) {
      const a = u + ((x - u) * k) / steps,
        b = v + ((y - v) * k) / steps
      for (let row = Math.max(0, Math.floor(b - r)); row <= Math.min(p.h - 1, b + r); row++)
        for (let col = Math.max(0, Math.floor(a - r)); col <= Math.min(p.w - 1, a + r); col++)
          if ((col - a) ** 2 + (row - b) ** 2 <= Math.max(r * r, 1)) {
            if (channel) {
              const j = row * p.w + col
              if (p.mask[j] && p.gradient[j]) {
                const v = tool
                  ? channel === 'roughness'
                    ? 0
                    : 255
                  : Math.round((+$('#paintValue').value * 255) / 100)
                p[channel][j] = channel === 'gradient' ? Math.max(1, v) : v
              }
            } else if (carving) {
              p.depth ??= new Uint8Array(p.w * p.h)
              p.depth[row * p.w + col] = tool ? 0 : Math.round(+$('#inset').value * 2.55)
            } else if (seeds) seeds[row * p.w + col] = tool ? 1 : 2
            else p.mask[row * p.w + col] = tool
          }
    }
    previous = [x, y]
    draw()
  }
  c.onpointerdown = (e) => {
    push()
    if (channel) p[channel] = p[channel].slice()
    previous = null
    c.setPointerCapture(e.pointerId)
    stroke(e)
  }
  c.onlostpointercapture = () => {
    if (seeds) {
      p.mask = guidedMask(p, seeds)
      draw()
    }
  }
  c.onpointermove = (e) => {
    if (c.hasPointerCapture(e.pointerId)) stroke(e)
  }
  $('#remove').onclick = () => {
    photos[i] = null
    modal.close()
    changed()
  }
  $('#replace').onclick = () => {
    modal.close()
    choose(i)
  }
  $('#apply').onclick = () => {
    try {
      bounds(p)
    } catch (e) {
      $('#content p').textContent = e.message
      return
    }
    photos[i] = p
    modal.close()
    changed()
  }
  draw()
}
function closeMenus() {
  all('.menu').forEach((menu) => (menu.hidden = true))
}
for (const [button, menu] of [
  ['#projects', '#projectMenu'],
  ['#export', '#exportMenu'],
]) {
  $(button).onclick = (e) => {
    e.stopPropagation()
    const show = $(menu).hidden
    closeMenus()
    $(menu).hidden = !show
  }
}
document.addEventListener('click', closeMenus)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMenus()
    document.body.classList.remove('expanded')
    $('#expand').innerHTML = icon('Maximize')
  }
})
$('#new').onclick = () => setProject(Array(6).fill(null), 'Untitled')
$('#sample').onclick = $('#demo').onclick = demo
$('#save').onclick = () => {
  const list = photos.map((p) =>
    p
      ? {
          anatomy: p.anatomy,
          mapKind: mapType(p),
          mapImage: mapType(p) ? mapCanvas(p, false).toDataURL() : undefined,
          depth: p.depth ? raster({ ...p, mask: p.depth }, 'depth').toDataURL() : undefined,
          image: raster(p).toDataURL(),
          mask: raster(p, 'mask').toDataURL(),
          mode: p.mode,
          threshold: p.threshold,
        }
      : null
  )
  download(
    new Blob(
      [
        JSON.stringify({
          version: 1,
          name: $('#name').value,
          photos: list,
          detail,
          shape: $('#shape').value,
          blend,
          balance,
          refine,
          lighting: [viewer.rig, viewer.angle, viewer.power],
          makeMaps,
          high,
          finish,
          coat,
          strength,
          wall,
          exportMm: $('#mm').checkValidity() && +$('#mm').value ? +$('#mm').value : 100,
          reverse,
          roughnessHints,
          ai: $('#withAI').checked,
          ratio,
          slack,
        }),
      ],
      { type: 'application/json' }
    ),
    'anyto3d'
  )
}
$('#open').onclick = () => $('#projectFile').click()
$('#projectFile').onchange = async (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  try {
    if (f.size > 140 * 1024 * 1024) throw Error('Project too large.')
    const v = JSON.parse(await f.text())
    if (
      v.version !== 1 ||
      !Array.isArray(v.photos) ||
      v.photos.length !== 6 ||
      typeof v.name !== 'string' ||
      ![88, 160, 240, 320].includes(v.detail) ||
      ![
        'auto',
        'vehicle',
        'blocks',
        'building',
        'winged',
        'organic',
        'wildlife',
        'sculpt',
        'vessel',
        'hard',
        'x',
        'y',
        'z',
      ].includes(v.shape) ||
      ![0, 2].includes(v.slack) ||
      (v.ratio !== null &&
        (!Array.isArray(v.ratio) ||
          v.ratio.length !== 3 ||
          v.ratio.some((x) => !Number.isFinite(x) || x <= 0)))
    )
      throw Error('Invalid project settings.')
    const list = []
    for (const item of v.photos) {
      if (!item) {
        list.push(null)
        continue
      }
      const p = await readImage(await urlBlob(item.image)),
        mask = await readImage(await urlBlob(item.mask))
      if (
        p.w !== mask.w ||
        p.h !== mask.h ||
        !['auto', 'edge', 'alpha', 'full'].includes(item.mode) ||
        !Number.isFinite(item.threshold)
      )
        throw Error('Invalid saved mask.')
      p.mask = p.mask.map((_, k) => +(mask.rgba[4 * k] > 127))
      if (item.anatomy) p.anatomy = validateGuide(item.anatomy)
      if (item.mapImage) await attachMap(p, await urlBlob(item.mapImage), item.mapKind, false)
      else if (item.gradient) await attachMap(p, await urlBlob(item.gradient), 'gradient', false)
      else if (item.surface) await attachMap(p, await urlBlob(item.surface), 'depth', false)
      if (item.depth) {
        const depth = await readImage(await urlBlob(item.depth))
        if (depth.w !== p.w || depth.h !== p.h) throw Error('Invalid depth image')
        p.depth = p.mask.map((_, j) => depth.rgba[4 * j])
      }
      p.mode = item.mode
      p.threshold = item.threshold
      list.push(p)
    }
    setProject(list, v.name.slice(0, 48))
    blend = v.blend !== false
    refine = v.refine !== false
    if (Array.isArray(v.lighting)) {
      const [i, a, p] = v.lighting
      if (Number.isInteger(i) && rigs[i] && Number.isFinite(a) && Number.isFinite(p)) {
        light = Math.round(Math.max(0.25, Math.min(1.8, p)) * 100)
        viewer.lighting(light / 100, i, Math.max(-180, Math.min(180, a)))
      }
    }
    balance = v.balance !== false
    makeMaps = v.makeMaps !== false
    high = v.high === true
    finish = v.finish ? finishSettings(v.finish) : null
    coat = ['auto', 'off', 'short', 'long'].includes(v.coat) ? v.coat : 'auto'
    if (Number.isFinite(v.exportMm) && v.exportMm >= 0.01 && v.exportMm <= 1e7)
      $('#mm').value = v.exportMm
    wall = Number.isFinite(v.wall) ? Math.max(0.015, Math.min(0.16, v.wall)) : 0.055
    strength = Number.isFinite(v.strength) ? Math.max(0.2, Math.min(2, v.strength)) : 1
    roughnessHints = v.roughnessHints !== false
    reverse = !!v.reverse
    $('#withAI').checked = (hasAI || hasGradients()) && !!v.ai
    if (!hasAI && !hasGradients() && v.ai)
      toast('AI detail is available in the full offline edition. Building from silhouettes.')
    settings(v.detail, v.shape, v.ratio, v.slack)
    status()
    if (list.every(Boolean)) build()
  } catch {
    error(Error('Unable to open project. Choose a valid .anyto3d or .mech3d file.'))
  }
}
all('[data-format]').forEach(
  (b) =>
    (b.onclick = async () => {
      const format = b.dataset.format
      if (!$('#finishPanel').hidden) applyFinish()
      $('#export').disabled = true
      try {
        if (format === 'maps')
          return download(await viewer.texturePack(), 'zip', ($('#name').value || 'Model') + '-textures')
        const mm = +$('#mm').value
        if (!$('#mm').checkValidity() || !mm) throw Error('Enter a positive export length in mm.')
        download(
          format === 'zip' || format === 'depthzip'
            ? await pack(
                result.imported
                  ? viewer.captureViews(format === 'depthzip')
                  : format === 'depthzip'
                    ? photos
                    : photos.map((p) => ({ ...p, surface: null, gradient: null, anatomy: null }))
              )
            : await viewer.export(format, mm),
          format === 'depthzip' ? 'zip' : format
        )
      } catch (e) {
        error(e)
      } finally {
        status()
      }
    })
)
all('[data-mode]').forEach(
  (b) =>
    (b.onclick = () => {
      viewer?.setMode(b.dataset.mode)
      showSupport()
      $('#flat').classList.remove('active')
      $('#lit').classList.toggle('active', b.dataset.mode === 'texture')
      all('[data-mode]').forEach((tab) => tab.classList.toggle('active', tab === b))
    })
)
$('#expand').onclick = () => {
  const expanded = document.body.classList.toggle('expanded')
  $('#expand').innerHTML = icon(expanded ? 'Minimize' : 'Maximize')
}
$('#center').onclick = () => viewer?.home()
$('#plus').onclick = () => viewer?.zoom(0.82)
$('#minus').onclick = () => viewer?.zoom(1.22)
$('#grid').onclick = () => {
  if (viewer) {
    viewer.grid.visible = $('#grid').classList.toggle('active')
    viewer.invalidate()
  }
}
$('#spin').onclick = () => {
  if (viewer) {
    viewer.orbit.autoRotate = $('#spin').classList.toggle('active')
    viewer.invalidate()
  }
}
try {
  viewer = new Viewer($('#viewport'))
  loadExample('Tiger')
} catch {
  $('#generate').disabled = true
  $('#empty').hidden = false
  renderCards()
  $('#empty h2').textContent = 'WebGL 2 is unavailable'
  $('#empty p').textContent = 'Enable hardware acceleration or use a current browser.'
  $('#demo').hidden = true
}
$('#prompt').onclick = () => {
  dialog(
    'AI prompt · 3D.md',
    '<p>Copy this prompt into an AI that can render images and create files. Answer its question, then upload its ZIP with six views and six matching depth maps. Six views alone also work.</p><textarea readonly id="promptText" aria-label="Six-view prompt"></textarea><div class="actions"><button id="copyPrompt" class="outline">Copy prompt</button><button id="getPrompt" class="outline">Download 3D.md</button><button id="loadZip" class="primary">Upload ZIP</button></div>',
    'editor'
  )
  $('#promptText').value = EXAMPLE_MD
  $('#copyPrompt').onclick = async () => {
    try {
      await navigator.clipboard.writeText(EXAMPLE_MD)
      $('#copyPrompt').textContent = 'Copied'
    } catch {
      $('#promptText').select()
      $('#copyPrompt').textContent = document.execCommand('copy') ? 'Copied' : 'Press Ctrl/Cmd + C'
    }
  }
  $('#getPrompt').onclick = () => download(new Blob([EXAMPLE_MD], { type: 'text/markdown' }), 'md', '3D')
  $('#loadZip').onclick = () => {
    modal.close()
    $('#zipfile').click()
  }
}
$('#archive').onclick = () => $('#zipfile').click()
$('#zipfile').onchange = (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (f) importArchive(f)
}
async function importArchive(file, example = false) {
  try {
    const files = await unpack(file)
    const order = names.map((n) =>
      files.find((f) => new RegExp('(^|[^a-z])' + n + '([^a-z]|$)', 'i').test(f.name))
    )
    if (!order.every(Boolean) || new Set(order).size !== 6) return batch(files)
    const list = []
    for (const f of order) {
      const p = await readImage(f)
      if (f.mapKind) await attachMap(p, f.gradientFile || f.surfaceFile, f.mapKind)
      list.push(p)
    }
    if (!example && !files.anatomy && !list.some((p) => p.surface) && list.some(needsReview))
      return batch(order, file.name.slice(0, -4).slice(0, 48), list)
    for (const [i, p] of list.entries()) {
      try {
        bounds(p)
      } catch {
        throw Error(
          names[i] + ' has no detectable subject. Import the individual images and edit its mask.'
        )
      }
    }
    if (files.anatomy) list[0].anatomy = files.anatomy
    setProject(list, file.name.slice(0, -4).slice(0, 48), example)
    settings(240, recommend(list))
    status()
    build()
  } catch (e) {
    error(e)
  }
}
$('#model').onclick = $('#other').onclick = () => $('#modelFile').click()
$('#modelFile').onchange = (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (f) openModel(f)
}
async function openModel(file) {
  try {
    const { root, triangles, ext, extent } = await loadModel(file)
    setProject(Array(6).fill(null), file.name.replace(/\.[^.]+$/, '').slice(0, 48))
    viewer.wildlife = false
    viewer.organic = false
    viewer.useModel(root)
    result = { imported: true, triangles }
    $('#mm').value = +(extent * (ext === 'glb' ? 1000 : 1)).toFixed(3) || 100
    $('#fileInfo').textContent = file.name + ' · ' + triangles.toLocaleString() + ' triangles'
    status()
  } catch (e) {
    error(e)
  }
}
$('#convert').onclick = () => {
  try {
    const list = viewer.captureViews(true)
    setProject(list, $('#name').value)
    settings(240)
    build()
  } catch (e) {
    error(e)
  }
}
$('#back').onclick = $('#new').onclick
all('[data-axis]').forEach((b) => (b.onclick = () => viewer.turn(b.dataset.axis)))
$('#iso').onclick = () => viewer.home()
names.forEach((name, i) => {
  const b = document.createElement('button')
  b.textContent = name
  b.onclick = () => {
    if (viewer.orbit.autoRotate) $('#spin').click()
    viewer.face(i)
  }
  $('#angles').append(b)
})
let light = 100
function lampOptions() {
  return rigs
    .map(
      (r, i) =>
        '<option value="' + i + '" ' + (viewer.rig === i ? 'selected' : '') + '>' + r[1] + '</option>'
    )
    .join('')
}
function showSupport() {
  const enabled = viewer?.mode === 'support'
  $('#supportKey').hidden = !enabled
  $('#support').classList.toggle('active', enabled)
}
$('#support').onclick = () => {
  if (viewer.mode === 'support') return $('[data-mode=texture]').click()
  viewer.setMode('support')
  all('[data-mode],#flat,#lit').forEach((b) => b.classList.remove('active'))
  showSupport()
}
$('#look').onclick = () => {
  dialog(
    'Viewport lighting',
    '<label for="rig">Light environment</label><select id="rig">' +
      lampOptions() +
      '</select><label>Rotation <output id="turnVal">' +
      viewer.angle +
      '°</output></label><input id="turnLight" type="range" min="-180" max="180" value="' +
      viewer.angle +
      '"><h3>Backdrop</h3><div class="row swatches"></div><label>Light intensity <output id="powerValue">' +
      light +
      '%</output></label><input id="exposure" type="range" value="' +
      light +
      '" min="25" max="180"><p>These settings only affect the preview. PNG snapshots have a transparent background.</p>'
  )
  for (const color of ['#e9ebef', '#fff', '#f7e6d7', '#d5ebde', '#232a38']) {
    const b = document.createElement('button')
    b.style.background = color
    b.title = color
    b.onclick = () => viewer.background(color)
    $('.swatches').append(b)
  }
  $('#rig').onchange = () => {
    viewer.lighting(undefined, +$('#rig').value)
    $('#studioPreset').value = String(viewer.rig)
  }
  $('#turnLight').oninput = (e) => {
    $('#turnVal').value = e.target.value + '°'
    viewer.lighting(undefined, undefined, +e.target.value)
  }
  $('#exposure').oninput = (e) => {
    light = +e.target.value
    viewer.lighting(light / 100)
    $('#powerValue').textContent = light + '%'
  }
}

$('#classic').onclick = async () => {
  const panel = $('#classicPanel')
  const views = result?.imported ? viewer.captureViews() : photos
  const files = []
  for (const i of [0, 3, 1, 2, 4, 5]) {
    if (!views[i]) continue
    const blob = await new Promise((ok) => raster(views[i], 'cut').toBlob(ok))
    files.push(new File([blob], names[i] + '.png', { type: 'image/png' }))
  }
  const frame = document.createElement('iframe')
  frame.title = 'Original Image to 3D'
  frame.sandbox = 'allow-scripts allow-downloads allow-modals'
  frame.onload = () => frame.contentWindow?.postMessage({ type: 'six-views', files }, '*')
  frame.srcdoc = CLASSIC
  panel.hidden = false
  panel.append(frame)
  $('#return').onclick = () => {
    frame.remove()
    panel.hidden = true
  }
}

function exampleZip(id) {
  const base64 = $('#pack' + id).textContent
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(base64)
    : Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  return new File([bytes], id + '.zip', { type: 'application/zip' })
}
function loadExample(id) {
  if (id === 'Camera') return demo()
  return importArchive(exampleZip(id), true)
}
$('#animals').onclick = () => {
  dialog(
    'Example library',
    '<p>Choose a subject to replace this project, or download its source ZIP. Sprint uses six AI-generated images with paired depth estimates. The red supercar uses simulated relative gradients. The layered car uses measured surfaces and gaps. The five mammals, winged statue, 4×4, buildings, arch and jar use AI-generated views. The ranger uses an original pixel skin. The tiger also has a hand-measured anatomy guide. Additional objects use Poly Haven materials and meshes (CC0) rendered to color images. Cher Ami uses renders and depth from a Smithsonian Open Access scan (CC0).</p><div class="animalGallery"></div><details><summary>Calibrated depth tests</summary><div class="animalGallery calibration"></div></details>',
    'library'
  )
  for (const { id, title, description, thumbnail, url } of EXAMPLES) {
    const card = document.createElement('div')
    card.className = 'sampleCard'
    const b = document.createElement('button')
    b.dataset.example = id
    b.innerHTML =
      '<img alt="" src="' + thumbnail + '"><b>' + title + '</b><small>' + description + '</small>'
    b.onclick = async () => {
      if (!url) {
        modal.close()
        return loadExample(id)
      }
      // Keep the library open until the ZIP is available. Closing it
      // cancels the request so a slow response cannot replace a new project.
      const controller = new AbortController()
      const cancel = () => controller.abort()
      modal.addEventListener('close', cancel, { once: true })
      const buttons = all('[data-example]')
      for (const button of buttons) button.disabled = true
      const label = b.querySelector('small')
      label.textContent = 'Loading…'
      try {
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) throw Error('Failed to load example')
        const blob = await response.blob()
        if (!modal.open || !b.isConnected || controller.signal.aborted) return
        modal.close()
        await importArchive(new File([blob], id + '.zip', { type: 'application/zip' }), true)
      } catch {
        if (!controller.signal.aborted && b.isConnected)
          label.textContent = 'Download failed. Click to retry.'
      } finally {
        modal.removeEventListener('close', cancel)
        for (const button of buttons) button.disabled = false
        if (label.textContent === 'Loading…') label.textContent = description
      }
    }
    card.append(b)
    {
      const get = document.createElement('button')
      get.className = 'sampleZip'
      get.title = 'Download ' + id + '.zip'
      get.setAttribute('aria-label', get.title)
      get.innerHTML = icon('Download')
      get.onclick = async () => {
        if (id === 'Camera') {
          const list = await Promise.all(SAMPLES.map(async (url) => readImage(await urlBlob(url))))
          download(await pack(list), 'zip', id)
        } else if (url) {
          const a = document.createElement('a')
          a.href = url
          a.download = id + '.zip'
          a.click()
        } else download(exampleZip(id), 'zip', id)
      }
      card.append(get)
    }
    $(description === 'Calibrated depth' ? '.calibration' : '.animalGallery').append(card)
  }
}
