import { validateBytes } from 'gltf-validator'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync, readFileSync as read, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
const output = 'test-output/'
mkdirSync(output, { recursive: true })
const html = read(process.env.LITE ? 'dist/lite.html' : 'dist/index.html')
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
  await page.goto(process.env.LOCAL_URL || 'http://127.0.0.1:' + server.address().port)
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
    if ((await page.inputValue('#shape')) === 'wildlife') assert.ok(asset.meshes.length >= 2)
  }
  const load = async (id) => {
    await page.waitForFunction((id) => document.querySelector('#name').value === id, id)
    await ready()
  }

  await click('#compare')
  await page.locator('#wipe').fill('43')
  await page.selectOption('#compareMode', 'solid')
  await shot('Compare')
  assert.equal(await page.locator('#renders canvas').count(), 2)
  await page.selectOption('#sourceSide', '3')
  await page.selectOption('#compareMode', 'texture')
  await shot('FaceCompare')
  await click('#close')
  await click('#projects')
  await click('#skin')
  await page.setInputFiles('#skinFile', 'samples/Ranger-skin.png')
  await page.waitForSelector('#skinClassic')
  assert.equal(await page.locator('#skinPreview canvas').count(), 3)
  await shot('Skin')
  await click('#skinClassic')
  await load('Ranger-skin')
  assert.equal(await page.inputValue('#shape'), 'blocks')
  assert.equal(await page.innerText('[data-res="88"]'), '32 cells')
  assert.match(await page.innerText('footer'), /44 triangles/)
  await save('ClassicSkin', 1800)
  await click('#projects')
  const project = JSON.parse(await download('#save', 'ClassicSkin.mech3d'))
  assert.equal(project.shape, 'blocks')
  await click('#projects')
  await click('#new')
  await page.setInputFiles('#projectFile', output + 'ClassicSkin.mech3d')
  await load('Ranger-skin')
  assert.equal(await page.inputValue('#shape'), 'blocks')
  await page.setInputFiles('#photos', 'samples/Ranger-skin.png')
  await page.waitForSelector('#plainPhoto')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('SkinPhone')
  assert.ok(
    await page.evaluate(
      () =>
        document.body.scrollWidth <= innerWidth &&
        document.querySelector('#content').scrollWidth <=
          document.querySelector('#content').clientWidth + 1
    )
  )
  await click('#skinSlim')
  await ready()
  await click('#fit')
  assert.match(await page.innerText('#content'), /14 × 32 × 8/)
  await click('#close')
  await page.setViewportSize({ width: 1440, height: 900 })
  if (!process.env.QUICK)
    for (const [id, shape] of Object.entries({
      Angel: 'winged',
      Arch: 'building',
      Villa: 'building',
      Ranger: 'blocks',
      Zebra: 'wildlife',
    })) {
      await page.setInputFiles('#zipfile', 'samples/' + id + '.zip')
      await load(id)
      assert.equal(await page.inputValue('#shape'), shape)
      console.log(id, await page.innerText('footer'))
    }
  await click('#animals')
  await shot('Collection')
  assert.deepEqual(errors, [])
  console.log('Skin import, project reload, mobile layout and offline check passed.')
} finally {
  await browser.close()
  server.close()
}
