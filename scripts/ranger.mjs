// Original pixel art reference. Render it through the same six-view
// converter used for imported skins, without a mesh or hidden depth files.
import { writeFileSync as write } from 'node:fs'
import { PNG } from 'pngjs'
import { zipSync } from 'fflate'
import { skinViews } from '../src/skin.js'
import { views } from '../src/images.js'
const rgba = new Uint8ClampedArray(64 * 64 * 4)
const ink = {
  a: '182232',
  b: '2c374d',
  c: '455a66',
  d: '79909d',
  e: 'cf562b',
  f: 'f78336',
  g: 'ffbd5e',
  h: 'e5fbfb',
  i: '349d9a',
  j: '60dec8',
  k: '165158',
  l: '09323f',
  m: 'a93e21',
  n: 'eeeddd',
}
function paint(x, y, rows) {
  for (const [j, row] of rows.entries())
    for (const [i, c] of [...row].entries()) {
      const color = ink[c]
      if (color) rgba.set([...Buffer.from(color, 'hex'), 255], 4 * (x + i + (y + j) * 64))
    }
}
const fill = (x, y, w, h, c) => paint(x, y, Array(h).fill(c.repeat(w)))
fill(0, 0, 32, 16, 'e')
fill(8, 0, 8, 8, 'f')
paint(8, 8, [
  'effffffe',
  'ffggfffe',
  'mffffffe',
  'elllllle',
  'akjjiika',
  'akiiikka',
  'malhhlae',
  'emaaaame',
])
paint(24, 8, [
  'effffffe',
  'fffffffe',
  'eeffffee',
  'meeeeeem',
  'mmmmmmmm',
  'aajjjjaa',
  'alikkila',
  'maaaaaam',
])
for (const x of [0, 16])
  paint(x, 8, [
    'effffffe',
    'effffffe',
    'eefffeee',
    'aaeeeaaa',
    'aaccdcaa',
    'aaccdcaa',
    'aaabbaaa',
    'memmmmme',
  ])
fill(16, 16, 24, 16, 'k')
paint(20, 20, [
  'mmeggemm',
  'fmeffemf',
  'gemmemeg',
  'geeaaeeg',
  'gggaaggg',
  'fefaaeef',
  'feeaaeef',
  'mmmccmmm',
  'aaaagaaa',
  'bccggccb',
  'kkkaakkk',
  'lllaalll',
])
paint(32, 20, [
  'eeggffee',
  'mgffffgm',
  'acccccca',
  'acaaaaca',
  'acajjaca',
  'acajjaca',
  'acaaaaca',
  'acccccca',
  'aabbbbaa',
  'kklkkllk',
  'kklkkllk',
  'aaaaaaaa',
])
for (const [x, y] of [
  [0, 16],
  [16, 48],
]) {
  fill(x, y, 16, 16, 'a')
  for (let i = 0; i < 4; i++)
    paint(x + 4 * i, y + 4, [
      'bbbb',
      'ccbb',
      'bbbb',
      'bbab',
      'baab',
      'cccc',
      'bkkb',
      'bbbb',
      'aaaa',
      'ccba',
      'bbaa',
      'aaaa',
    ])
}
for (const [x, y] of [
  [40, 16],
  [32, 48],
]) {
  fill(x, y, 16, 16, 'f')
  for (let i = 0; i < 4; i++)
    paint(x + i * 4, y + 4, [
      'eeee',
      'fffe',
      'ggge',
      'fefe',
      'effe',
      'kkkk',
      'iiik',
      'kkkk',
      'aaaa',
      'cbba',
      'bbba',
      'aaaa',
    ])
}
const png = (w, h, data) => PNG.sync.write({ width: w, height: h, data: Buffer.from(data) })
write('samples/Ranger-skin.png', png(64, 64, rgba))
const files = {}
skinViews({ w: 64, h: 64, rgba }).forEach(
  ({ w, h, rgba }, i) => (files[views[i][0] + '.png'] = png(w, h, rgba))
)
write('samples/Ranger.zip', zipSync(files))
