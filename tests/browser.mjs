import { validateBytes } from 'gltf-validator'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync, readFileSync as read, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { PNG } from 'pngjs'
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
  page.setDefaultTimeout(90000)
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
  await page.screenshot({ path: output + 'Studio.png' })
  await click('#projects')
  await click('#sample')
  await page.waitForFunction(() => document.querySelector('#name').value === 'Studio camera')
  await ready()
  await click('#fit')
  assert.equal(await page.locator('.score').count(), 6)
  await click('#close')
  await click('#export')
  const glb = await download('[data-format=glb]', 'Camera.glb')
  const validation = await validateBytes(glb)
  assert.equal(validation.issues.numErrors, 0)
  assert.equal(validation.issues.numWarnings, 0)
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(glb.readUInt32LE(8), glb.length)
  const end = 20 + glb.readUInt32LE(12),
    asset = JSON.parse(glb.toString('utf8', 20, end))
  assert.equal(asset.meshes.length, 1)
  const prim = asset.meshes[0].primitives[0]
  const texcoords = asset.accessors[prim.attributes.TEXCOORD_0]
  assert.ok(texcoords.min.every((x) => x >= 0) && texcoords.max.every((x) => x <= 1))
  const img = asset.bufferViews[asset.images[0].bufferView]
  const offset = end + 8 + (img.byteOffset || 0)
  const raw = glb.subarray(offset, offset + img.byteLength)
  const atlas = PNG.sync.read(raw.subarray(0, raw.lastIndexOf('IEND') + 8))
  const names = ['Front', 'Back', 'Left', 'Right', 'Top', 'Bottom']
  for (const [i, name] of names.entries()) {
    const src = PNG.sync.read(read('samples/' + name + '.png'))
    let error = 0,
      total = 0
    for (let y = 1; y < 20; y++)
      for (let x = 1; x < 20; x++) {
        const pixel =
          (Math.floor(33 + ((src.height - 66) * y) / 20) * src.width +
            Math.floor(33 + ((src.width - 66) * x) / 20)) *
          4
        if (src.data[pixel + 3] < 250) continue
        const u = ((i % 3) + 0.012 + (0.976 * x) / 20) / 3,
          v = (Math.floor(i / 3) + 0.012 + (0.976 * y) / 20) / 2
        const at = (Math.floor((1 - v) * atlas.height) * atlas.width + Math.floor(u * atlas.width)) * 4
        for (let c = 0; c < 3; c++) error += Math.abs(atlas.data[at + c] - src.data[pixel + c])
        total += 3
      }
    console.log(name, 'mean texture error', (error / total).toFixed(2))
    assert.ok(error / total < 15, name + ' texture mismatch')
  }
  await click('[data-mode=wire]')
  await click('#export')
  const stl = await download('[data-format=stl]', 'Camera.stl')
  assert.equal(stl.readUInt32LE(80) * 50 + 84, stl.length)
  assert.equal(stl.readUInt32LE(80) * 3, asset.accessors[prim.indices].count)
  await click('[data-mode=solid]')
  await click('#plus')
  await click('#minus')
  await click('#center')
  await click('[data-mode=texture]')
  await click('#projects')
  await click('#new')
  assert.ok(await page.isDisabled('#generate'))
  await page.setInputFiles(
    '#photos',
    names.toReversed().map((n) => 'samples/' + n + '.png')
  )
  await click('#confirm')
  assert.ok(await page.isEnabled('#generate'))
  await click('.card:first-child')
  await click('#rotate')
  await click('#undo')
  await click('#flip')
  await click('#flip')
  await click('#guided')
  await click('#paint')
  await click('#undo')
  await click('#guided')
  await click('#erase')
  await click('#paint')
  await click('#undo')
  await click('#apply')
  await click('[data-res="88"]')
  await click('#advanced')
  await click('#tolerance')
  await click('#apply')
  await click('#generate')
  await ready()
  await page.locator('#name').fill('Camera test')
  await click('#projects')
  const project = JSON.parse(await download('#save', 'camera.mech3d'))
  assert.equal(project.photos.length, 6)
  assert.equal(project.slack, 2)
  assert.equal(project.detail, 88)
  assert.equal(project.name, 'Camera test')
  const triangleCount = await page.innerText('#stats')
  await click('#projects')
  await click('#new')
  await page.setInputFiles('#projectFile', output + 'camera.mech3d')
  await ready()
  assert.equal(await page.innerText('#stats'), triangleCount)
  await click('[data-res="240"]')
  await click('#generate')
  await ready()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await page.screenshot({ path: output + 'Mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: output + 'Laptop.png' })
  assert.deepEqual(errors, [])
  console.log('Passed GLB, STL, upload, edit, project round-trip, all detail levels, desktop and mobile')
} finally {
  await browser.close()
  server.close()
}
