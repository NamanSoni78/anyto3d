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
  for (const name of ['Fox', 'Elephant']) {
    if (name === 'Fox') {
      await click('#animals')
      await click('details summary')
      await click('[data-example=Fox]')
    } else await page.setInputFiles('#zipfile', 'samples/' + name + '.zip')
    await page.waitForFunction((n) => document.querySelector('#name').value === n, name)
    await ready()
    assert.match(await page.innerText('#shape option[value=auto]'), /6 maps/)
    await page.screenshot({ path: output + name + '.png' })
    await click('#export')
    const glb = await download('[data-format=glb]', name + '.glb')
    console.log(name, await page.innerText('footer'))
    assert.equal((await validateBytes(glb)).issues.numErrors, 0)
    if (name === 'Fox') {
      await click('#projects')
      await download('#save', 'fox.mech3d')
      await click('#projects')
      await click('#new')
      await page.setInputFiles('#projectFile', output + 'fox.mech3d')
      await ready()
      assert.match(await page.innerText('#shape option[value=auto]'), /6 maps/)
    }
    await page.selectOption('#shape', 'organic')
    await click('#generate')
    await ready()
    await page.screenshot({ path: output + name + '-organic.png' })
  }
  await page.setInputFiles('#modelFile', 'samples/Bicycle.glb')
  await page.waitForSelector('#meshPanel', { state: 'visible' })
  await click('#export')
  const pack = await download('[data-format=depthzip]', 'DepthBike.zip')
  assert.equal(Object.keys(unzipSync(pack)).length, 12)
  await page.setInputFiles('#zipfile', output + 'DepthBike.zip')
  await page.waitForSelector('#meshPanel', { state: 'hidden' })
  await ready()
  assert.match(await page.innerText('#shape option[value=auto]'), /6 maps/)
  await page.screenshot({ path: output + 'DepthBike.png' })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
}
