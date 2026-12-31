import { unzipSync, zipSync } from 'fflate'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync, readFileSync as read, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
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
  const wolf = unzipSync(read('samples/Wolf.zip'))
  const parts = ['Right', 'Back', 'Bottom', 'Left', 'Front', 'Top'].map((id, i) => ({
    name: 'image-' + i + '.png',
    mimeType: 'image/png',
    buffer: Buffer.from(wolf[id + '.png']),
  }))
  await page.setInputFiles('#photos', parts)
  await page.waitForSelector('#pairViews')
  assert.match(await page.innerText('#pairViews'), /Restore/)
  await click('#pairViews')
  await click('#pairViews')
  await click('#confirm')
  assert.equal(await page.inputValue('#shape'), 'wildlife')
  console.log('Shuffled wolf suggested correctly')
  await click('#projects')
  await click('#new')
  const picture = process.env.PET_IMAGE || 'samples/Grizzly-Front.png'
  if (process.env.PET_IMAGE) {
    const pack = zipSync(
      Object.fromEntries(
        ['Front', 'Back', 'Left', 'Right', 'Top', 'Bottom'].map((name) => [name + '.jpg', read(picture)])
      )
    )
    await page.setInputFiles('#zipfile', {
      name: 'Uncut.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(pack),
    })
    await page.waitForSelector('#confirm')
    assert.match(await page.innerText('#content'), /Background detected/)
    await click('#close')
    console.log('Photo ZIP review OK')
  }
  await page.setInputFiles('#photos', picture)
  await page.waitForSelector('#confirm')
  const run = async (selector) => {
    await click(selector)
    await page.waitForFunction(() => !document.querySelector('#content').inert)
    assert.doesNotMatch(await page.innerText(selector), /Retry/)
  }
  const preview = await page.locator('#review img').first().getAttribute('src')
  await run('#isolateAll')
  await page.screenshot({ path: output + 'Cut.png' })
  assert.match(await page.innerText('#isolateAll'), /Undo/)
  await click('#isolateAll')
  assert.equal(await page.locator('#review img').first().getAttribute('src'), preview)
  await click('#confirm')
  await click('.card:first-child')
  await run('#cutAI')
  assert.ok(await page.isEnabled('#undo'))
  await click('#undo')
  await click('#close')
  console.log('AI cutout and undo OK')
  await page.setInputFiles('#zipfile', 'samples/Porcelain.zip')
  await page.waitForFunction(() => document.querySelector('#name').value === 'Porcelain')
  await ready()
  await click('[data-res="88"]')
  await click('#withAI')
  await click('#generate')
  await ready()
  await click('#fit')
  assert.match(await page.innerText('#content'), /Local AI relief/)
  await click('#close')
  console.log('Local depth OK')
  await click('#withAI')
  await page.selectOption('#shape', 'vessel')
  await click('#advanced')
  await page.fill('#wall', '4.5')
  await click('#apply')
  await click('#generate')
  await ready()
  await click('#export')
  await page.fill('#mm', '385')
  await click('#export')
  await click('#projects')
  const bytes = await download('#save', 'Vessel.mech3d')
  assert.equal(JSON.parse(bytes).wall, 0.045)
  await click('#projects')
  await click('#new')
  await page.setInputFiles('#projectFile', output + 'Vessel.mech3d')
  await ready()
  assert.equal(await page.inputValue('#mm'), '385')
  assert.equal(await page.inputValue('#shape'), 'vessel')
  await click('#projects')
  await click('#classic')
  await page.frameLocator('#classicPanel iframe').locator('.mv-card').nth(5).waitFor()
  await click('#return')
  console.log('Vessel, export scale and legacy transfer OK')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(450)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log('Mobile width and offline check passed')
} finally {
  await browser.close()
  server.close()
}
