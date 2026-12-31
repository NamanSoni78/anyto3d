import { readFileSync as read, writeFileSync as write } from 'node:fs'
const current = process.argv.includes('--any')
const rows = read(current ? 'validation/anyto3d.csv' : 'validation/realism.csv', 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((row, i) => {
    const [name, mode, old, newScore, a, b, c, d] = row.split(',')
    const images = (
      current
        ? ['ref', i < 14 ? 'new' : 'base33', 'any', 'shift', 'anycast']
        : ['ref', 'before', 'new', 'cast31', 'shift']
    ).map(
      (k) => 'data:image/png;base64,' + read('test-output/' + name + '-' + k + '.png').toString('base64')
    )
    return { name, mode, old, newScore, a, b, c, d, images }
  })
const names = [
  'Floral jug',
  'Spider conch',
  'Gas mask',
  'Wired controller',
  'Shark statue',
  'Croissant',
  'Alarm clock',
  'Ginger root',
  'Wrench',
  'Watering can',
  'Metal jug',
  'Movie camera',
  'Horse bust',
  'Chocolate cake',
]
if (current)
  names.push(
    'Street rat',
    'Field binoculars',
    'Cat statue',
    'Stallion',
    'Bronze whale',
    'Wellington boots',
    'Suitcase',
    'Fishing hat',
    'Barrel stove',
    'Radio transceiver',
    'Binoculars',
    'Hand drill',
    'Avocado',
    'Wristwatch',
    'Potted plant',
    'Oil lamp'
  )
const oldVersion = current ? '3.2' : '3.1',
  release = current ? '3.3' : '3.2',
  brand = current ? 'anyto3d' : 'Mech3D'
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${brand} · ${release} review</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6f7;font:15px/1.5 system-ui;color:#25272d}main{max-width:1050px;margin:auto;padding:4vw 18px}
h1{font-size:clamp(25px,4vw,39px);letter-spacing:-1.3px;margin:6px 0}header{font-weight:750;color:#b4440e;letter-spacing:2px;font-size:12px}
section{display:grid;grid-template-columns:repeat(3,1fr);gap:1vw;margin:24px 0 14px}figure{margin:0;background:white;border:1px solid #dde2e6;border-radius:12px;padding:12px;min-width:0}img{display:block;width:100%;background:#e1e4e6;border-radius:6px}figcaption{margin-top:9px;font-weight:650}small{display:block;color:#5c6675;font-size:13px}nav{margin-top:20px;display:flex;flex-wrap:wrap;gap:12px;align-items:center}nav label{margin-left:auto}input{accent-color:#de541c}select,button{padding:9px 13px;border-radius:7px;border:1px solid #ced4db;background:white;color:inherit;font:inherit;cursor:pointer}
p{color:#535d67;max-width:880px;margin:6px 0 15px}table{width:100%;font-variant-numeric:tabular-nums;border-collapse:collapse;font-size:14px}td,th{text-align:right;padding:8px;border-bottom:1px solid #dce1e6}th:first-child,td:first-child{text-align:left}tbody tr{cursor:pointer}tbody tr.active{background:#ffebdc}tbody tr:hover{background:#fff}details{margin:16px 0}summary{cursor:pointer;font-weight:600}
@media(max-width:620px){nav label{margin-left:0}figure{padding:5px}small,table,figcaption{font-size:11px}td,th{padding:6px 3px}}
</style><main><header>${brand} &nbsp; / &nbsp; VALIDATION</header><h1>Beyond the six input views</h1>
<p>${rows.length} objects from Poly Haven · 8 unseen angles each · Unlit color comparison</p>
<nav><button id="prev" aria-label="Previous object">←</button><select id="pick" aria-label="Object"></select><button id="next" aria-label="Next object">→</button><label><input type="checkbox" id="cast" ${current ? '' : 'checked'}> Simulate two mismatched cameras</label></nav>
<section>${['Reference', 'Mech3D ' + oldVersion, brand + ' ' + release].map((t) => '<figure><img alt="' + t + '"><figcaption>' + t + '</figcaption><small></small></figure>').join('')}</section>
<p id="caption"></p>
<details><summary>How to read these results</summary><p>The image above is one camera, 313° azimuth and 31° elevation, enlarged from 256 pixels. The numbers below pool eight angles per object. The inputs are six orthographic color renders of each original asset. Reconstructed meshes use a 128-cell longest axis. The test samples the unlit atlas before GLB encoding, material lighting and texture filtering by a graphics engine. No supplied depth or anatomy.</p><p>Silhouette overlap is intersection over union. Higher is better. Color error is mean absolute difference per RGB channel, from 0 to 255, where both subjects overlap. Lower is better. The stress test dims and cools Front and warms Right. Both versions use the same inputs. These are development examples, and do not measure performance against commercial tools or photographs in the wild.</p></details>
<table><thead><tr><th>Subject</th><th>${oldVersion} overlap</th><th>${release} overlap</th><th>${oldVersion} error</th><th>${release} error</th></tr></thead><tbody></tbody><tfoot></tfoot></table>
</main><script>
const rows=${JSON.stringify(rows)},names=${JSON.stringify(names)}
const by=id=>document.getElementById(id),select=by('pick'),cast=by('cast')
names.forEach((s,i)=>select.add(new Option((i+1)+' / '+s,i)))
function show(i){
 i=(Number(i)+rows.length)%rows.length
 select.value=i
 const r=rows[i],k=cast.checked?3:1
 document.querySelectorAll('img').forEach((img,j)=>img.src=r.images[j===0?0:k+j-1])
 const keys=['old','newScore',cast.checked?'c':'a',cast.checked?'d':'b']
 document.querySelectorAll('small').forEach((s,j)=>s.textContent=j===0?'Original mesh':r[keys[j-1]]+'% · '+r[keys[j+1]]+' error')
 const delta=(r[keys[2]]-r[keys[3]])
 by('caption').textContent=names[i]+' · '+Math.abs(delta).toFixed(2)+(delta===0?' change in':delta>0?' lower':' higher')+' color error with ${release}. Overlap and error cover all eight angles.'
 const tr=(name,r)=>'<td>'+name+'</td>'+keys.map((key,j)=>'<td>'+r[key]+(j<2?'%':'')+'</td>').join('')
 document.querySelector('tbody').innerHTML=rows.map((r,j)=>'<tr class="'+(i===j?'active':'')+'">'+tr(names[j],r)+'</tr>').join('')
 document.querySelectorAll('tbody tr').forEach((e,j)=>e.onclick=()=>show(j))
 const means={}
 keys.forEach(key=>means[key]=(rows.reduce((s,r)=>s+Number(r[key]),0)/rows.length).toFixed(2))
 document.querySelector('tfoot').innerHTML='<tr>'+tr('Mean',means)+'</tr>'
}
select.onchange=cast.onchange=()=>show(select.value)
by('prev').onclick=()=>show(+select.value-1)
by('next').onclick=()=>show(+select.value+1)
show(${current ? 15 : 0})
</script></html>`
write(current ? 'test-output/anyto3d-Review.html' : 'test-output/Review.html', html)
