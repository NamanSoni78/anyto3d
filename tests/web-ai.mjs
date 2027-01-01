import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync as read, existsSync } from 'node:fs'
import { createServer } from 'node:http'
const server = createServer((req, res) => {
  const path = req.url.split('?')[0]
  if (path === '/' || /^\/[a-z0-9-]+\.bin$/.test(path)) {
    res.setHeader('Content-Type', path === '/' ? 'text/html' : 'application/octet-stream')
    return res.end(read('dist/web' + (path === '/' ? '/index.html' : path)))
  }
  res.writeHead(404)
  res.end()
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const b = await chromium.launch({
  executablePath:
    process.env.CHROME || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 910 } })
  p.setDefaultTimeout(150000)
  const click = (s) => p.click(s)
  const ready = async () => {
    await p.waitForFunction(
      () => document.querySelector('#state.ready') || !document.querySelector('#toast').hidden
    )
    console.log(await p.innerText('footer'))
    if (await p.isVisible('#toast')) throw Error(await p.innerText('#toast'))
  }
  p.on('pageerror', (e) => console.log(e.message))
  p.on('response', (r) => {
    if (r.url().includes('.bin')) console.log(r.status(), r.url())
  })
  await p.goto('http://127.0.0.1:' + server.address().port)
  await ready()
  assert.ok(await p.isVisible('#depthRow'))
  await click('#projects')
  await click('#new')
  await p.setInputFiles('#photos', 'samples/Grizzly-Front.png')
  await click('#isolateAll')
  await p.waitForFunction(() => !document.querySelector('#content').inert)
  console.log('cutout', await p.innerText('#isolateAll'), await p.getAttribute('#isolateAll', 'title'))
  assert.match(await p.innerText('#isolateAll'), /Undo/)
  await click('#close')
  await p.setInputFiles('#zipfile', 'samples/Rat.zip')
  await p.waitForFunction(() => document.querySelector('#name').value === 'Rat')
  await ready()
  await click('[data-res="320"]')
  await click('#withAI')
  await click('#generate')
  await ready()
  await click('#fit')
  assert.match(await p.innerText('#content'), /Local AI relief/)
  await click('#close')
  await click('#finish')
  console.log('AI + Ultra', await p.innerText('#finishInfo'))
  assert.ok((await p.innerText('#finishInfo')).includes('px'))
} finally {
  await b.close()
  server.close()
}
