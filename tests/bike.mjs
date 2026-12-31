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
  await click('#prompt')
  assert.ok((await download('#getPrompt', '3D.md')).equals(read('3D.md')))
  await click('#close')
  await page.setInputFiles('#modelFile', 'samples/Bicycle.glb')
  await page.waitForSelector('#meshPanel', { state: 'visible' })
  await click('#export')
  await download('[data-format=zip]', 'Bicycle.zip')
  await page.setInputFiles('#zipfile', output + 'Bicycle.zip')
  await page.waitForSelector('#meshPanel', { state: 'hidden' })
  await ready()
  await page.screenshot({ path: output + 'Bike.png' })
  await click('#export')
  const model = await download('[data-format=glb]', 'Rebuilt.glb')
  assert.equal((await validateBytes(model)).issues.numErrors, 0)
  await click('#projects')
  await click('#classic')
  const frame = page.frameLocator('#classicPanel iframe')
  await frame.locator('.mv-card').nth(5).waitFor()
  await page.waitForTimeout(1200)
  await page.screenshot({ path: output + 'Classic.png' })
  await click('#return')
  assert.deepEqual(errors, [])
  console.log(await page.innerText('footer'), errors)
} finally {
  await browser.close()
  server.close()
}
