import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync as read, existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'
import { validateBytes } from 'gltf-validator'
const server = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html')
    return res.end(read('dist/web/index.html'))
  }
  res.writeHead(404)
  res.end()
})
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
try {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const p = await browser.newPage({ viewport: { width: 1440, height: 910 } })
  p.setDefaultTimeout(180000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const click = (s) => p.click(s)
  const ready = async () => {
    await p.waitForFunction(
      () => document.querySelector('#state.ready') || !document.querySelector('#toast').hidden
    )
    if (await p.isVisible('#toast')) throw Error(await p.innerText('#toast'))
  }
  const getPack = async () => {
    await click('#depthTools')
    const event = p.waitForEvent('download')
    await click('#saveMaps')
    const zip = unzipSync(read(await (await event).path()))
    await click('#close')
    assert.equal(Object.keys(zip).length, 12)
    return zip
  }
  const pixels = (pack, file) => PNG.sync.read(Buffer.from(pack[file])).data
  await p.goto('http://127.0.0.1:' + server.address().port)
  await ready()
  await p.setInputFiles('#zipfile', 'samples/SprintG2.zip')
  await p.waitForFunction(() => document.querySelector('#name').value === 'SprintG2')
  await ready()
  console.log('Imported', await p.innerText('#depthBar'))
  assert.match(await p.innerText('#depthBar'), /[45]\/6/)
  mkdirSync('test-output', { recursive: true })
  await click('#export')
  await p.fill('#mm', '4600')
  const saved = p.waitForEvent('download')
  await click('[data-format=glb]')
  const output = 'test-output/SprintG2.glb'
  await (await saved).saveAs(output)
  const report = await validateBytes(new Uint8Array(read(output)))
  assert.equal(report.issues.numErrors, 0, JSON.stringify(report.issues.messages.slice(-3)))
  assert.equal(report.issues.numWarnings, 0)
  console.log('Validated exported GLB')
  await click('#depthTools')
  for (const mode of ['distance', 'confidence', 'roughness', 'packed', 'cuts', 'color']) {
    await click('[data-channel=' + mode + ']')
    assert.equal(await p.locator('.mapPreview canvas').count(), 6)
    if (mode === 'confidence' || mode === 'cuts') {
      if (mode === 'cuts') assert.match(await p.innerText('#mapNotes'), /[1-9].*occupied cells removed/)
      await p.locator('#modal').screenshot({ path: 'test-output/g2-sprint-' + mode + '.jpg' })
    }
  }
  await click('#close')
  const source = unzipSync(read('samples/SprintG2.zip'))
  const before = await getPack()
  for (const file of Object.keys(source).filter((file) => file.endsWith('.g2.png'))) {
    assert.ok(
      pixels(before, file).equals(pixels(source, file)),
      file + ' channels changed during import/export'
    )
  }
  await click('#cards .card:first-child')
  const paint = async (channel) => {
    await p.selectOption('#paintChannel', channel)
    const box = await p.locator('#paint').boundingBox()
    await p.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
  }
  await paint('gradient')
  await click('#undo')
  await paint('roughness')
  await paint('certainty')
  await click('#apply')
  const after = await getPack()
  const original = pixels(before, 'Front.g2.png'),
    edited = pixels(after, 'Front.g2.png')
  let changes = 0
  for (let k = 0; k < original.length; k += 4) {
    assert.equal(original[k], edited[k], 'undo did not restore original depth')
    if (original[k + 1] !== edited[k + 1] || original[k + 2] !== edited[k + 2]) {
      assert.equal(edited[k + 1], 0)
      assert.equal(edited[k + 2], 128)
      changes++
    }
  }
  assert.ok(changes > 10, 'No changes in the painted area')
  assert.ok(pixels(before, 'Back.g2.png').equals(pixels(after, 'Back.g2.png')))
  assert.deepEqual(errors, [])
  console.log(
    '12 PNGs, 6 RGB round trips, 6 inspector modes, depth undo and',
    changes,
    'edited pixels verified'
  )
} finally {
  await browser.close()
  server.close()
}
