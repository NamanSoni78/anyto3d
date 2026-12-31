import { validateBytes } from 'gltf-validator'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync, readFileSync as read, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { unzipSync } from 'fflate'
const output = 'test-output/'
mkdirSync(output, { recursive: true })
const html = read('dist/index.html')
const server = createServer((req, res) => {
  res.setHeader('content-type', 'text/html')
  res.end(html)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const executablePath =
  process.env.CHROME || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  page.on('request', (req) => {
    if (!req.url().startsWith('http://127.0.0.1:') && !/^(blob|data):/.test(req.url()))
      errors.push(req.url())
  })
  page.setDefaultTimeout(180000)
  const click = (s) => page.locator(s).click()
  const ready = async () => {
    await page.waitForSelector('#state.ready')
    await page.waitForTimeout(500)
  }
  const download = async (id, path) => {
    const event = page.waitForEvent('download')
    await click(id)
    await (await event).saveAs(output + path)
    return read(output + path)
  }
  await page.goto('http://127.0.0.1:' + server.address().port)
  await ready()
  page.on('pageerror', (e) => console.log(e.message))
  const shot = async (id) => page.screenshot({ path: output + id + '-Studio.png' })
  const save = async (id, mm) => {
    await shot(id)
    await click('#export')
    await page.fill('#mm', String(mm))
    const glb = await download('[data-format=glb]', id + '.glb')
    const validation = await validateBytes(glb, { maxIssues: 10 })
    const issues = validation.issues
    console.log(id, await page.innerText('footer'), glb.length, issues.numErrors, issues.numWarnings)
    if (issues.numErrors || issues.numWarnings) console.log(issues.messages.slice(0, 4))
    assert.equal(issues.numErrors, 0)
    assert.equal(issues.numWarnings, 0)
    const asset = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
    assert.ok(asset.images?.length && asset.meshes.length)
    if (await page.isVisible('#finish')) {
      const m = asset.materials[0]
      assert.equal(asset.images.length, 3)
      assert.ok(asset.images.every((image) => image.mimeType === 'image/png'))
      assert.equal(m.occlusionTexture.index, m.pbrMetallicRoughness.metallicRoughnessTexture.index)
      assert.ok(m.normalTexture.scale > 0)
      assert.ok('TANGENT' in asset.meshes[0].primitives[0].attributes)
    }
    if ((await page.inputValue('#shape')) === 'wildlife') assert.ok(asset.meshes.length >= 2)
  }
  const load = async (id) => {
    await page.waitForFunction((id) => document.querySelector('#name').value === id, id)
    await ready()
  }
  const sizes = {
    Tiger: 2200,
    FieldGlass: 175,
    Rat: 400,
    Boots: 850,
    Plant: 570,
    Whale: 390,
    Lamp: 320,
    Radio: 540,
    OpenJug: 290,
    Watering: 600,
    Clock: 170,
    Shell: 210,
    VideoCam: 430,
    Croissant: 155,
    Jug: 290,
    Cake: 240,
    WildTiger: 2200,
    Villa: 12500,
    Arch: 22000,
    Angel: 2500,
    Zebra: 2340,
    Ranger: 1800,
    Wolf: 1460,
    Horse: 2370,
    Grizzly: 2090,
    Pigeon: 320,
    Bridge: 18000,
    Cottage: 8000,
    Expedition: 4600,
    Porcelain: 320,
    Bicycle: 1770,
  }
  const selected = process.argv.slice(2)
  for (const id of selected.length ? selected : Object.keys(sizes)) {
    if (id === 'WildTiger' && (await page.inputValue('#name')) !== 'Tiger') {
      await click('#animals')
      await click('[data-example=Tiger]')
      await load('Tiger')
    }
    if (id === 'OpenJug') {
      await click('#animals')
      await click('[data-example=Jug]')
      await load('Jug')
      await page.selectOption('#shape', 'vessel')
      await click('#generate')
      await ready()
    } else if (id === 'WildTiger') {
      await click('#export')
      const bytes = await download('[data-format=zip]', 'WildTiger.zip')
      assert.equal(Object.keys(unzipSync(bytes)).length, 6)
      await page.setInputFiles('#zipfile', output + 'WildTiger.zip')
      await load(id)
    } else if ((await page.inputValue('#name')) !== id) {
      await click('#animals')
      await click('[data-example=' + id + ']')
      await load(id)
    }
    await save(id, sizes[id])
  }
  await click('#prompt')
  assert.equal((await download('#getPrompt', '3D.md')).toString(), read('3D.md', 'utf8'))
  await click('#close')
  await page.setInputFiles('#photos', 'samples/Wolf-sheet.png')
  await page.waitForSelector('#confirm')
  assert.equal(await page.locator('#review img').count(), 6)
  await click('#confirm')
  await load('Wolf-sheet')
  assert.equal(await page.inputValue('#shape'), 'wildlife')
  await shot('Sheet')
  assert.deepEqual(errors, [])
  console.log('Passed studio exports, prompt, contact sheet, offline check')
} finally {
  await browser.close()
  server.close()
}
