import { views, raster, bounds, canvas } from './images.js'
// Fit the actual cutout and its matching orthographic reconstruction to
// identical projected extents. The divider never changes the orbit camera.
export function comparePhoto(viewer, photos, dialog) {
  dialog(
    'Compare with source',
    `
 <div class="compareBar">
 <select aria-label="Source view" id="sourceSide">${views.map(([name], i) => '<option value="' + i + '">' + name + '</option>').join('')}</select>
 <select aria-label="Mesh material" id="compareMode"><option value="texture">Textured</option><option value="solid">Solid</option></select>
 </div>
 <div id="comparison">
 <div id="renders"></div>
 <div id="splitLine"></div>
 <input type="range" aria-label="Reveal source photo" id="wipe" min="0" max="100" value="50">
 </div>
 <div class="compareKey"><b>Source</b><span>Drag to compare</span><b>3D model</b></div>
 <p>Both views are fitted to the model proportions. Perspective and pose changes can shift details.</p>`,
    'compare'
  )
  const get = (id) => document.getElementById(id)
  const update = () => {
    const i = Number(get('sourceSide').value)
    const p = photos[i],
      b = bounds(p)
    const [, u, v] = views[i]
    const dx = viewer.size[Math.abs(u) - 1],
      dy = viewer.size[Math.abs(v) - 1]
    const scale = (1024 * 0.88) / Math.max(dx, dy)
    const shot = canvas(1024, 1024)
    const ctx = shot.getContext('2d')
    ctx.drawImage(
      raster(p, 'cut'),
      b.x,
      b.y,
      b.w,
      b.h,
      (1024 - dx * scale) * 0.5,
      (1024 - dy * scale) * 0.5,
      dx * scale,
      dy * scale
    )
    const render = viewer.comparison(i, scale, get('compareMode').value)
    get('renders').replaceChildren(render, shot)
  }
  get('sourceSide').onchange = update
  get('compareMode').onchange = update
  get('wipe').oninput = (e) => get('comparison').style.setProperty('--divider', e.target.value + '%')
  update()
}
