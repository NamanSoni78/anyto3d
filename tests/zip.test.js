import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zipSync } from 'fflate'
import { unpack } from '../src/archive.js'
import { views, cleanMask } from '../src/images.js'
test('normal ZIPs with folders, extra text and macOS metadata', async () => {
  const items = Object.fromEntries(views.map(([v]) => ['nested/' + v + '.png', new Uint8Array([2, 1])]))
  items['__MACOSX/._Front.png'] = new Uint8Array()
  items['readme.txt'] = new Uint8Array()
  const files = await unpack(new Blob([zipSync(items)]))
  assert.deepEqual(
    files.map((f) => f.name),
    views.map(([n]) => n + '.png')
  )
  delete items['nested/Front.png']
  await assert.rejects(unpack(new Blob([zipSync(items)])), /Found 5/)
})
test('isolated noisy pixels removed while separate components survive', () => {
  const mask = Uint8Array.from(
    { length: 10000 },
    (_, i) => +(i === 1 || (i > 1500 && i < 3600) || (i > 5200 && i < 5500))
  )
  const out = cleanMask({ w: 100, h: 100, mask })
  assert.equal(out[1], 0)
  assert.equal(out[5300], 1)
  assert.equal(out[2000], 1)
})
test('a depth set must contain each of the six matching filenames', async () => {
  const files = {}
  for (const [name] of views) {
    files[name + '.png'] = new Uint8Array([2])
    files[name + '.depth.png'] = new Uint8Array([1])
  }
  const archive = () => new Blob([zipSync(files)])
  const input = await unpack(archive())
  assert.equal(input.length, 6)
  for (const f of input) assert.equal(f.surfaceFile.name, f.name.replace('.png', '.depth.png'))
  delete files['Left.depth.png']
  await assert.rejects(unpack(archive()), /Left.depth.png/)
})
test('relative gradients stay separate from calibrated depth and cannot be mixed', async () => {
  const files = {}
  for (const [name] of views) {
    files[name + '.png'] = new Uint8Array([1])
    files[name + '.gradient.png'] = new Uint8Array([2])
  }
  const archive = () => new Blob([zipSync(files)])
  for (const p of await unpack(archive())) {
    assert.equal(p.gradientFile.name, p.name.replace('.png', '.gradient.png'))
    assert.equal(p.surfaceFile, undefined)
  }
  delete files['Front.gradient.png']
  await assert.rejects(unpack(archive()), /Front.gradient.png/)
  files['Front.depth.png'] = new Uint8Array([3])
  await assert.rejects(unpack(archive()), /either six gradient/)
})
