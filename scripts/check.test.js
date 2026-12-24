import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ist, slots, opened, calendar, wa, estimate } from '../logic.js'
import { C, read } from '../config.js'
import { messages } from '../translations.js'
import menu from '../menu.js'
const images = JSON.parse(fs.readFileSync('images.json', 'utf8'))
test('all 56 photo slots, no missing variants, no oversized textures', () => {
  assert.equal(images.length, 56)
  assert.equal(new Set(images.map((i) => i.id)).size, 56)
  for (const s of images) {
    if (!s.source) {
      assert.equal(s.files.length, 0)
      continue
    }
    assert.ok(s.alt.every(Boolean) && s.files.length)
    assert.ok(fs.existsSync('originals/' + s.source))
    for (const f of s.files) {
      assert.match(f.url, /^images\/[a-z0-9-]+\.webp$/)
      assert.ok(Math.max(f.w, f.h) <= 2048 && fs.existsSync('public/' + f.url))
    }
  }
})
test('pending listing values cannot pass the confirmation gate', () => {
  for (const [k, f] of Object.entries(C)) if (f?.status !== 'confirmed') assert.equal(read(k), null)
})
test('translated labels and unique dish IDs', () => {
  assert.deepEqual(
    Object.values(messages).filter((pair) => pair.length !== 2),
    [],
  )
  assert.equal(new Set(menu.map((item) => item.id)).size, menu.length)
  for (const m of menu) {
    assert.ok(
      typeof m.id === 'string' &&
        m.name.length === 2 &&
        m.description.length === 2 &&
        m.category.length === 2,
    )
  }
})
test('IST midnight and closing time are exclusive', () => {
  const t = new Date('2026-12-24T18:30:00Z')
  assert.deepEqual(ist(t), { date: '2026-12-25', day: 5, minutes: 0 })
  const week = Array(7).fill([660, 1440])
  assert.equal(opened(week, t), false)
  assert.equal(opened(null, t), null)
  assert.equal(opened(week, new Date(+t - 1)), true)
  assert.equal(opened(week, new Date(+t + 660 * 60000)), true)
  assert.deepEqual(slots('2026-12-25', [660, 1440], new Date(+t + 1380 * 60000)), ['23:30'])
  assert.deepEqual(slots('2026-12-24', [660, 1440], t), [])
  assert.deepEqual(slots('2026-12-25', null, t), [])
})
test('tentative iCalendar, correct UTC instant and folded UTF-8 lines', () => {
  const file = calendar('2027-01-04', '00:30', 'टेबल', 'Sector 19, ' + C.address.value[1])
  assert.match(file, /DTSTART:20270103T190000Z\r\n/)
  assert.match(file, /STATUS:TENTATIVE/)
  assert.ok(file.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  assert.equal(file.endsWith('END:VCALENDAR\r\n'), true)
})
test('WhatsApp URL encoding and missing destination, never opens external apps', () => {
  const message = 'टेबल & भोजन?\nDinner + event #1'
  const url = new URL(wa('+1 202 555 0100', message))
  assert.equal(url.origin, 'https://wa.me')
  assert.equal(url.pathname, '/12025550100')
  assert.equal(url.searchParams.get('text'), message)
  assert.equal(wa(null, message), null)
  assert.equal(wa('000', message), null)
})
test('estimates require a floor and never invent a ceiling', () => {
  assert.equal(estimate(100, null, null), '')
  assert.equal(estimate(100, 550, null), '₹55,000+')
  assert.equal(estimate(100, 550, 650), '₹55,000 – ₹65,000')
})
test('brand and lightweight rendering path', () => {
  const html = fs.readFileSync('index.html', 'utf8')
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  assert.equal(C.name.value, 'RESTRO GC04')
  assert.ok(html.includes(C.name.value))
  assert.equal(pkg.dependencies.three, undefined)
  assert.doesNotMatch(html, /<canvas/i)
  assert.ok(html.includes('id="portal"') && html.includes('id="flight"'))
})
