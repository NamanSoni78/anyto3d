// Render the actual exported GLBs through the same Three.js loader as the studio.
import { readFileSync as read, writeFileSync as write, existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { build } from 'esbuild'
import { chromium } from 'playwright'
const dir = 'test-output/'
const args = process.argv.slice(2)
const frames = Number(process.env.FRAMES || 1)
const script = (
  await build({
    stdin: {
      contents: `
import * as T from 'three'
import {makeShadow,updateShadow} from './src/shadow.js'
import {loadModel} from './src/models.js'
const scene=new T.Scene()
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
const W=${frames > 1 ? 960 : 1440},H=${frames > 1 ? 640 : 960}
renderer.setSize(W,H)
renderer.toneMapping=T.NeutralToneMapping
const output=document.createElement('canvas')
output.width=W;output.height=H
const ctx=output.getContext('2d')
const camera=new T.PerspectiveCamera(16,W/H,.01,20)
const bg=ctx.createRadialGradient(W*.48,H*.42,0,W*.48,H*.42,W*.73)
bg.addColorStop(0,'#fefefe')
bg.addColorStop(1,'#dbdfe4')
const shadow=makeShadow()
scene.add(shadow)
scene.add(new T.HemisphereLight(0xffffff,0xf6f6f6,1.94))
for(const [x,y,z,power] of [[-2,4,4,1.46],[3,1.6,1,.76],[2,3,-3,1.05]]){
 const light=new T.DirectionalLight(0xffffff,power)
 light.position.set(x,y,z)
 scene.add(light)
}
let mesh,range,tilt
window.openSubject=async(id,animal)=>{
 if(mesh){scene.remove(mesh);mesh.traverse(o=>{if(o.isMesh){o.geometry.dispose();for(const t of new Set(Object.values(o.material)))if(t?.isTexture){t.dispose();t.image?.close?.()}o.material.dispose()}})}
 const data=await fetch('/'+id+'.glb')
 const {root,extent,triangles}=await loadModel(new File([await data.blob()],id+'.glb'))
 const box=new T.Box3().setFromObject(root,true)
 const size=box.getSize(new T.Vector3()).divideScalar(extent)
 mesh=new T.Group()
 mesh.add(root)
 mesh.scale.setScalar(1/extent)
 mesh.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-1/extent)
 mesh.updateMatrixWorld(true)
 scene.add(mesh)
 shadow.position.y=-size.y/2-.002
 updateShadow(shadow,mesh,size.toArray())
 tilt=animal?.094:id==="OpenJug"?.5:.275
 range=Math.max(Math.hypot(size.x,size.z)/(1.5*.855),(size.y+(animal?.065:.25)*Math.hypot(size.x,size.z))/.85)/(2*Math.tan(8*Math.PI/180))+.09
 return [triangles,extent]
}
window.frame=(angle,label)=>{
 camera.position.set(Math.sin(angle),tilt,Math.cos(angle)).normalize().multiplyScalar(range)
 camera.lookAt(0,0,0)
 renderer.render(scene,camera)
 ctx.fillStyle=bg
 ctx.fillRect(0,0,W,H)
 ctx.drawImage(renderer.domElement,0,0)
 if(label){
  ctx.fillStyle='#fb5b1f';ctx.fillRect(29,27,8,23)
  ctx.font='bold 18px sans-serif'
  ctx.fillStyle='#20232c';ctx.fillText(label,49,45)
  ctx.font='13px monospace'
  ctx.fillStyle='#4d5360';ctx.fillText('anyto3d    /    SIX VIEWS',29,H-26)
 }
 return output.toDataURL('image/jpeg',.96).split(',')[1]
}`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    minify: true,
  })
).outputFiles[0].text
const server = createServer((req, res) => {
  const file = req.url.slice(1)
  if (args.some((id) => file === id + '.glb')) return res.end(read(dir + file))
  res.setHeader('Content-Type', 'text/html')
  res.end('<!doctype html><html><body></body></html>')
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const executablePath =
  process.env.CHROME || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.addScriptTag({ content: script })
  for (const id of args) {
    const animal = ['Rat', 'Tiger', 'WildTiger', 'Grizzly', 'Horse', 'Wolf', 'Zebra'].includes(id)
    console.log(id, await page.evaluate(([name, wild]) => window.openSubject(name, wild), [id, animal]))
    const name =
      {
        Angel: 'Guardian angel',
        Villa: 'Cedar villa',
        Arch: 'Triumphal arch',
        Ranger: 'Voxel ranger',
        Zebra: 'Plains zebra',
        WildTiger: 'Bengal tiger',
        Grizzly: 'Grizzly bear',
        Wolf: 'Gray wolf',
        Horse: 'Chestnut horse',
      }[id] || id
    if (frames > 1) mkdirSync(dir + id + '-turn', { recursive: true })
    console.time(id)
    for (let j = 0; j < frames; j++) {
      const angle =
        ({
          Rat: -1.12,
          FieldGlass: -0.5,
          Boots: -0.26,
          Plant: 0.43,
          Whale: -0.96,
          Radio: 0.42,
          Watering: 1.04,
          Jug: -0.67,
          VideoCam: -0.92,
          Shell: -0.69,
          Croissant: -0.48,
        }[id] ?? (animal ? 0.57 : -0.59)) +
        (2 * Math.PI * j) / frames
      const encoded = await page.evaluate(
        ([a, title]) => window.frame(a, title),
        [angle, frames > 1 ? name : '']
      )
      write(
        dir + id + (frames > 1 ? '-turn/' + String(j).padStart(4, '0') : '-render') + '.jpg',
        Buffer.from(encoded, 'base64')
      )
    }
    console.timeEnd(id)
  }
} finally {
  await browser.close()
  server.close()
}
