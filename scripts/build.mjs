import { library } from './library.mjs'
import { packAI } from './pack-ai.mjs'
import { build } from 'esbuild'
import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs'
const data = (file, mime) => 'data:' + mime + ';base64,' + read(file).toString('base64')
const bundle = async (name, define = {}) =>
  (
    await build({
      entryPoints: ['src/' + name + '.js'],
      bundle: true,
      minify: true,
      format: name === 'neural' ? 'esm' : 'iife',
      target: 'es2021',
      write: false,
      define,
      legalComments: 'inline',
    })
  ).outputFiles[0].text
const worker = await bundle('worker')
const neural = await bundle('neural')
// The web build is independent of the single-file downloads and any
// locally installed model weights. Only the startup example is embedded.
const web = process.argv.includes('--web')
const output = web ? 'dist/web' : 'dist'
mkdirSync(web ? output + '/examples' : output, { recursive: true })
const payload = web || process.env.LITE ? '' : packAI()
const samples = ['Front', 'Back', 'Left', 'Right', 'Top', 'Bottom'].map((name) =>
  data('samples/' + name + '.png', 'image/png')
)
// Preserve the extracted file as supplied. Only adapt the embedded copy.
const classic = read('original/Image-to-3D.html', 'utf8')
  .replace('alt="${im.name}"', 'alt="Source image"')
  .replace(
    "loadExample('villa');",
    `
  window.addEventListener('message', e=>{
    if(e.source!==parent || e.data?.type!=='six-views')return;
    if(e.data.files.length===6){
      state.cfg.mvProjection=$('selMvProj').value='ortho';
      state.cfg.quality=$('selQuality').value='fine';
      state.cfg.mvDepthCarve=0;
      $('rngMvCarve').value=0;
      $('valMvCarve').textContent='0.00';
    }
    if(e.data.files.length)loadFiles(e.data.files);else loadExample('villa');
  });
`
  )
const { scripts, examples } = library(
  web ? (url, bytes) => writeFileSync(output + '/' + url, bytes) : null
)
const lights = ['studio_small_08', 'kloppenheim_06', 'qwantani_dusk_2']
  .map(
    (id) =>
      '<script type="application/octet-stream" id="' +
      id +
      '">' +
      read('lighting/' + id + '.hdr').toString('base64') +
      '</script>'
  )
  .join('')
const app = await bundle('app', {
  EXAMPLES: JSON.stringify(examples),
  CLASSIC: JSON.stringify(classic),
  WORKER: JSON.stringify(worker),
  NEURAL: JSON.stringify(neural),
  SAMPLES: JSON.stringify(samples),
  EXAMPLE_MD: JSON.stringify(read('3D.md', 'utf8')),
})
const css = read('src/style.css', 'utf8')
  .replace(
    'INTER_FONT',
    data('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'font/woff2')
  )
  .replace(
    'MONO_FONT',
    data(
      'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
      'font/woff2'
    )
  )
const notices =
  ['three', 'fflate', 'lucide', '@fontsource-variable/inter', '@fontsource/ibm-plex-mono']
    .map((name) => name + '\n' + read('node_modules/' + name + '/LICENSE', 'utf8'))
    .join('\n\n') +
  '\n\n' +
  ['depth-small', 'u2netp', 'Apache-2.0', 'onnxruntime', 'onnxruntime-notices']
    .map((name) => read('licenses/' + name + '.txt', 'utf8'))
    .join('\n\n')
const html = read('src/index.html', 'utf8')
  .replace(
    '</body>',
    () =>
      '<template id="third-party-licenses">' +
      notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</template></body>'
  )
  .replace('<!--ARCHIVES-->', () => scripts + lights)
  .replace('/*CSS*/', () => css)
  .replace('/*APP*/', () => app.replaceAll(/<\/script/gi, '<\\/script'))
if (!web) writeFileSync('dist/lite.html', html)
writeFileSync(
  output + '/index.html',
  payload ? html.replace('<script>', () => payload + '<script>') : html
)
console.log(
  web
    ? 'Static site built in dist/web.'
    : payload
      ? 'Full offline depth and compact editions built.'
      : 'Compact edition built. Run npm run model for an offline AI build.'
)
