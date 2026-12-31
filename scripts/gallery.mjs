import { readFileSync as read, existsSync } from 'node:fs'
import { chromium } from 'playwright'
const executablePath =
  process.env.CHROME || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch({ executablePath })
const creative = process.argv.includes('--creative')
const realism = process.argv.includes('--realism')
const any = process.argv.includes('--any')
const names = any
  ? {
      WildTiger: 'Bengal tiger',
      FieldGlass: 'Field binoculars',
      Whale: 'Bronze whale',
      Boots: 'Wellington boots',
      Rat: 'Street rat',
      Lamp: 'Oil lamp',
      Plant: 'Potted plant',
      Radio: 'Radio transceiver',
      Villa: 'Cedar villa',
    }
  : realism
    ? {
        WildTiger: 'Bengal tiger',
        Jug: 'Floral jug',
        VideoCam: 'Movie camera',
        Croissant: 'Croissant',
        Villa: 'Cedar villa',
        Shell: 'Spider conch',
        Watering: 'Watering can',
        Zebra: 'Plains zebra',
        Cake: 'Chocolate cake',
      }
    : creative
      ? {
          Zebra: 'Plains zebra',
          Angel: 'Guardian angel',
          Villa: 'Cedar villa',
          Arch: 'Triumphal arch',
          Ranger: 'Voxel ranger',
          Bridge: 'Stone bridge',
        }
      : {
          WildTiger: 'Bengal tiger',
          Grizzly: 'Grizzly bear',
          Wolf: 'Gray wolf',
          Horse: 'Chestnut horse',
          Bicycle: 'City bicycle',
          Expedition: 'Expedition 4×4',
          Porcelain: 'Porcelain jar',
          Camera: 'Studio camera',
          Bridge: 'Stone bridge',
          Cottage: 'Stone cottage',
          Pigeon: 'Cher Ami',
          Tiger: 'Bengal tiger',
        }
const b64 = (f) => read(f).toString('base64')
const page = await browser.newPage({ viewport: { width: 1776, height: 900 } })
try {
  const cards = Object.keys(names).map((id) => {
    const glb = read('test-output/' + id + '.glb')
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
    const count = json.meshes
      .flatMap((m) => m.primitives)
      .reduce((a, q) => a + json.accessors[q.indices ?? q.attributes.POSITION].count / 3, 0)
    const type = id === 'Tiger' ? '6 + anatomy guide' : id === 'Pigeon' ? '6 + scan depth' : '6 views'
    return (
      '<section><img src="data:image/jpeg;base64,' +
      b64('test-output/' + id + '-render.jpg') +
      '"><div><b>' +
      names[id] +
      '</b><small>' +
      type +
      ' · ' +
      (count < 1000 ? count : Math.round(count / 1000) + 'k') +
      ' tris</small></div></section>'
    )
  })
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
 @font-face{font-family:Inter;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')})}
 *{box-sizing:border-box}body{margin:0;font-family:Inter,sans-serif;padding:48px 48px 36px;color:#25262b;background:#fff}header,div,footer{display:flex;align-items:center;justify-content:space-between}header{margin-bottom:32px}h1{margin:0;font-size:45px;letter-spacing:-1.6px}header b{font-size:24px;letter-spacing:-.6px}i{display:inline-block;background:#ff5a16;width:14px;height:24px;margin-right:10px;vertical-align:-3px}main{display:grid;grid-template-columns:repeat(3,1fr);gap:23px 20px}img{width:100%;border-radius:12px;display:block}div{padding:11px 3px 4px;font-size:20px;letter-spacing:-.3px}small,footer{color:#555966;font-size:17px}footer{margin-top:30px;padding-top:22px;border-top:1px solid #ddd}
 </style><header><h1>Six-view reconstructions</h1><b><i></i>anyto3d</b></header><main>${cards.join('')}</main><footer><span>Rendered from exported GLB meshes. ${any || realism ? 'Six color views per object.</span><span>Poly Haven · CC0 &nbsp; / &nbsp; Generated wildlife and architecture' : creative ? 'Each model uses six color views alone.</span><span>Five generated reference sets &nbsp;·&nbsp; One original skin' : 'The first ten use six color images alone.</span><span>Cher Ami &nbsp;·&nbsp; Smithsonian Open Access, CC0'}</span></footer>`)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((i) => i.decode()))
  })
  await page.screenshot({
    path: any
      ? 'test-output/anyto3d.jpg'
      : realism
        ? 'test-output/Realism.jpg'
        : creative
          ? 'test-output/Creative.jpg'
          : 'test-output/Gallery.jpg',
    fullPage: true,
    quality: 96,
  })
} finally {
  await browser.close()
}
