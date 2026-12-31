// Draw six independent orthographic product illustrations as input fixtures.
import { chromium } from 'playwright'
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
const rect = (x, y, w, h, r, fill, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`
const circle = (x, y, r, fill, extra = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`
const label = (x, y, s, text, fill = '#181819', space = 1) =>
  `<text x="${x}" y="${y}" fill="${fill}" font-family="Liberation Sans" font-weight="bold" font-size="${s}" letter-spacing="${space}">${text}</text>`
const gradient = (name, colors, horizontal = false) =>
  `<linearGradient id="${name}" x2="${+horizontal}" y2="${+!horizontal}">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
const black = 'url(#black)',
  orange = 'url(#orange)',
  rim = 'url(#rim)',
  silver = 'url(#silver)'
const defs = `<defs>
${gradient('orange', ['#ffb064', '#ff7522', '#ff6712', '#ff6112', '#fa5308', '#ca3800'])}
${gradient('black', ['#565353', '#272726', '#171719', '#242325', '#111113'])}
${gradient('rim', ['#636263', '#101012', '#252527', '#101012', '#464647'])}
${gradient('silver', ['#ffffff', '#bebbb5', '#eeeeea', '#6a6a6e'])}
${gradient('barrel', ['#151517', '#37373a', '#111113', '#19191a', '#363536', '#09090b'], true)}
<radialGradient id="glass" cx=".38" cy=".3" r=".75"><stop stop-color="#282243"/><stop offset=".42" stop-color="#070711"/><stop offset=".78" stop-color="#201a2b"/><stop offset="1" stop-color="#070b12"/></radialGradient>
<pattern id="dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#060609" opacity=".65"/></pattern>
<path id="arc" d="M-111,0 A111,111 0 0,1 111,0"/><path id="arc2" d="M-122,0 A122,122 0 0,0 122,0"/>
</defs>`
const glass = (x, y, r) =>
  circle(x, y, r, 'url(#glass)') +
  circle(x - r * 0.32, y - r * 0.35, r * 0.23, '#92cfff55') +
  circle(x - r * 0.19, y - r * 0.4, r * 0.08, '#ffffffa0') +
  circle(x + r * 0.48, y + r * 0.32, r * 0.12, '#d682ff44')
const lens = `<g transform="translate(397,222)">
${[162, 157, 151, 146, 140, 136, 130, 104, 98, 90, 84, 74, 67, 59].map((r, i) => circle(0, 0, r, [black, '#080809', rim, '#39393b', '#111113', rim, '#18181a', rim, '#050508', black, '#090909', rim, '#262327', '#050508'][i])).join('')}
${repeat(144, (i) => rect(-1, -153, 2, 8, 1, '#717175', `transform="rotate(${i * 2.5})" opacity=".55"`))}
<g font-family="Liberation Sans" font-weight="bold" font-size="13" fill="#e9e6da" letter-spacing="2.5"><text><textPath href="#arc" startOffset="50%" text-anchor="middle">M E C H   •   O P T I C S</textPath></text><text><textPath href="#arc2" startOffset="50%" text-anchor="middle">1:2.8   /   35 mm</textPath></text></g>
${circle(-115, 0, 4, '#ff651c') + circle(115, 0, 4, '#ddd') + glass(0, 0, 56) + circle(0, 0, 24, '#05040a99')}
</g>`
const screw = (x, y) =>
  circle(x, y, 6, '#111') + circle(x, y, 4, '#555') + rect(x - 3, y - 1, 6, 2, 0, '#111')
const buttons = (a, b) =>
  rect(a - 47, 9, 94, 33, 7, black) +
  repeat(22, (i) => rect(a - 43 + i * 4, 10, 1.8, 17, 0.6, '#101012')) +
  rect(a - 30, 0, 60, 13, 5, silver) +
  rect(b - 44, 6, 88, 32, 6, black) +
  repeat(20, (i) => rect(b - 39 + i * 4, 2 + 6, 2, 23, 1, '#111'))
const body = (width) =>
  rect(0, 28, width, 392, 34, orange) +
  rect(3, 31, width - 6, 386, 31, 'none', 'stroke="#ffbd7940" stroke-width="3"') +
  rect(14, 402, width - 28, 2, 1, '#bf3b08')
const front =
  buttons(97, 570) +
  body(680) +
  rect(33, 64, 154, 64, 12, black) +
  rect(40, 71, 140, 50, 6, silver) +
  repeat(24, (i) => rect(44 + i * 5.6, 73, 2, 46, 1, '#ffffffaa')) +
  rect(27, 158, 137, 236, 23, black) +
  rect(29, 160, 133, 232, 22, 'url(#dots)') +
  repeat(6, (i) => rect(42 + i * 19, 179, 11, 193, 6, rim)) +
  rect(563, 67, 86, 54, 12, black) +
  rect(572, 74, 68, 38, 8, '#0c0a11') +
  glass(606, 93, 18) +
  circle(220, 96, 13, black) +
  circle(220, 96, 8, '#8d1d0c') +
  label(586, 361, 31, 'M6', '#181819', -1) +
  label(587, 377, 9, 'ANALOG', '#111', 2) +
  repeat(5, (i) => rect(591, 177 + i * 10, 38, 4, 2, '#3c1a10')) +
  lens
const back =
  buttons(583, 110) +
  body(680) +
  rect(21, 49, 638, 352, 26, black) +
  rect(43, 138, 422, 238, 10, '#151416', 'stroke="#444" stroke-width="5"') +
  rect(57, 151, 395, 211, 4, '#24252a') +
  rect(36, 59, 125, 68, 15, '#111') +
  rect(54, 71, 88, 43, 8, rim) +
  glass(98, 93, 19) +
  circle(557, 249, 69, rim) +
  circle(557, 249, 52, '#222') +
  circle(557, 249, 26, black) +
  label(545, 254, 14, 'OK', '#ddd') +
  repeat(3, (i) => circle(500 + i * 55, 105, 19, rim)) +
  label(489, 352, 14, 'M E C H', '#ddd') +
  screw(642, 369)
const barrel = (x, length) =>
  rect(x, 188, 324, 76, 3, black) +
  rect(x + 5, 249, 314, 57, 3, black) +
  rect(x + 11, 294, 302, 28, 6, black) +
  repeat(12, (i) => rect(x + 5, 218 + i * 5, 314, 2, 1, '#02020488')) +
  repeat(3, (i) => rect(x + 9, 302 + i * 5, 306, 2, 0, '#000')) +
  rect(x, 202, 324, 5, 1, '#ff6618') +
  repeat(62, (i) => rect(x + 9 + i * 5, 262, 2.5, 30, 1, '#080809'))
const side = (left) =>
  buttons(102, 102) +
  body(196) +
  rect(92, 31, 2, 369, 1, '#bd3f0c') +
  rect(41, 126, 112, 242, 18, black) +
  rect(44, 130, 106, 230, 16, 'url(#dots)') +
  rect(60, 67, 74, 32, 9, rim) +
  rect(68, 74, 58, 18, 6, '#0e0e0e') +
  screw(97, 385) +
  (left
    ? rect(71, 185, 54, 120, 8, black) +
      rect(81, 208, 34, 20, 3, '#000') +
      rect(81, 251, 34, 20, 3, '#000')
    : repeat(7, (i) => rect(69, 146 + i * 32, 55, 13, 6, rim))) +
  '<g transform="translate(0 654) rotate(-90)">' +
  barrel(270) +
  '</g>'
const top =
  rect(0, 0, 680, 196, 34, orange) +
  rect(12, 10, 656, 175, 26, 'none', 'stroke="#d64b09" stroke-width="2"') +
  barrel(235) +
  circle(97, 102, 50, black) +
  circle(97, 102, 39, rim) +
  circle(97, 102, 30, silver) +
  circle(570, 102, 47, black) +
  circle(570, 102, 39, rim) +
  repeat(12, (i) => rect(569, 66, 2, 9, 1, '#eee', `transform="rotate(${i * 30} 570 102)"`)) +
  label(551, 107, 14, 'ISO', '#ccc') +
  label(221, 109, 39, 'MECH', '#141416', -1) +
  rect(371, 60, 91, 80, 6, rim) +
  rect(385, 65, 63, 68, 4, '#151515') +
  circle(416, 99, 9, silver) +
  screw(30, 102) +
  screw(645, 102)
const bottom =
  rect(0, 0, 680, 196, 34, orange) +
  barrel(235) +
  rect(33, 24, 221, 148, 16, black) +
  circle(392, 98, 34, rim) +
  circle(392, 98, 22, silver) +
  circle(392, 98, 15, '#111') +
  screw(602, 98) +
  label(58, 101, 17, 'BATTERY', '#aaa')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const page = await browser.newPage({ deviceScaleFactor: 1.5 })
for (const [name, art, w, h, transform = ''] of [
  ['Front', front, 680, 420],
  ['Back', back, 680, 420],
  ['Left', side(true), 322, 420],
  ['Right', side(false), 322, 420, 'translate(322 0) scale(-1 1)'],
  ['Top', top, 680, 322],
  ['Bottom', bottom, 680, 322, 'translate(0 322) scale(1 -1)'],
]) {
  await page.setContent(
    `<style>*{margin:0}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w + 44}" height="${h + 44}" viewBox="-22 -22 ${w + 44} ${h + 44}">${defs}<g transform="${transform}">${art}</g></svg>`
  )
  await page.locator('svg').screenshot({ omitBackground: true, path: 'samples/' + name + '.png' })
}
await browser.close()
