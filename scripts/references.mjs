import { readFileSync as read, writeFileSync as write, existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { zipSync } from 'fflate'
import { join } from 'node:path'
const input = process.argv[2] || 'references',
  dir = 'test-output/'
mkdirSync(dir, { recursive: true })
const items = Object.fromEntries(
  read(process.env.SUITE === 'extended' ? 'validation/extended.txt' : 'validation/assets.txt', 'utf8')
    .trim()
    .split(/\s+/)
    .map((s) => s.split(':'))
)
const script = (
  await build({
    stdin: {
      contents: `
import * as T from 'three'
import {loadModel} from './src/models.js'
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
const c=new T.OrthographicCamera()
const scene=new T.Scene()
window.capture=async (id)=>{
 const {root,extent:fullExtent}=await loadModel(new File([await (await fetch('/'+id)).blob()],'model.glb'))
 const b=new T.Box3().setFromObject(root,true)
 let extent=fullExtent
 if(${process.env.SUITE === 'extended'}){
   b.makeEmpty()
   root.traverse(o=>{if(o.isMesh&&!(o.material.transparent&&/glass/i.test(o.material.name)))b.expandByObject(o,true)})
   extent=Math.max(...b.getSize(new T.Vector3()).toArray())
 }
 const size=b.getSize(new T.Vector3()).divideScalar(extent).toArray()
 const g=new T.Group()
 g.add(root)
 g.scale.setScalar(1/extent)
 g.position.copy(b.getCenter(new T.Vector3())).multiplyScalar(-1/extent)
 scene.add(g)
 root.traverse(o=>{if(o.isMesh){
   const m=o.material
   if(m.transparent&&/glass/i.test(m.name))o.visible=false
   o.material=new T.MeshBasicMaterial({map:m.map,color:m.color,side:T.DoubleSide,vertexColors:m.vertexColors,alphaTest:m.alphaTest})
 }})
 const images={}
 function snap(name,x,y,z,r,w,dep){
  renderer.setSize(w,w)
  c.position.set(x,y,z).normalize().multiplyScalar(2)
  c.near=2-dep*.5001;c.far=2+dep*.5001
  c.top=c.right=r;c.left=c.bottom=-r;c.updateProjectionMatrix()
  c.up.set(0,Math.abs(y)===1?0:1,Math.abs(y)===1?-y:0)
  c.lookAt(0,0,0)
  renderer.render(scene,c)
  images[name+'.png']=renderer.domElement.toDataURL().split(',')[1]
 }
 ;['Front','Back','Left','Right','Top','Bottom'].forEach((name,i)=>{
   const d=[[0,0,1],[0,0,-1],[-1,0,0],[1,0,0],[0,1,0],[0,-1,0]][i]
   snap(name,...d,.56,896,size[i<2?2:i<4?0:1])
 })
 let j=0
 for(const pitch of [-23,31])for(const angle of [33,119,212,313]){
  const a=angle*Math.PI/180,t=pitch*Math.PI/180
  snap('check'+j++,Math.sin(a)*Math.cos(t),Math.sin(t),Math.cos(a)*Math.cos(t),.87,256,1.77)
 }
 scene.remove(g)
 g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.dispose();o.material.dispose()}})
 return images
}`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    minify: true,
    write: false,
  })
).outputFiles[0].text
const server = createServer((req, res) => {
  const id = req.url.slice(1)
  if (Object.hasOwn(items, id)) return res.end(read(join(input, id + '.glb')))
  res.setHeader('Content-Type', 'text/html')
  res.end('<!doctype html><body></body>')
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.addScriptTag({ content: script })
  for (const [id, name] of Object.entries(items)) {
    if (process.argv.length > 3 && !process.argv.slice(3).includes(name)) continue
    if (!existsSync(join(input, id + '.glb'))) continue
    try {
      const data = await page.evaluate((id) => window.capture(id), id)
      const views = {},
        checks = {}
      for (const [key, raw] of Object.entries(data))
        (key.startsWith('check') ? checks : views)[key] = Buffer.from(raw, 'base64')
      write(dir + name + '.zip', zipSync(views, { level: 0 }))
      write(dir + name + '-checks.zip', zipSync(checks, { level: 0 }))
      write(dir + name + '-ref.png', checks['check7.png'])
      console.log(id, name)
    } catch (e) {
      console.error(id, e.message.slice(0, 240))
    }
  }
} finally {
  await browser.close()
  server.close()
}
