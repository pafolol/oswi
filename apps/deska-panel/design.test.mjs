import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  ACTIONS,
  STORAGE_KEY,
  applyAction,
  checkDesign,
  componentOf,
  cost,
  emptyResult,
  emptyState,
  sampleState,
  toSharedDesign,
} from './design.js'

const here = dirname(fileURLToPath(import.meta.url))
const catalog = JSON.parse(readFileSync(join(here, 'catalog.json'), 'utf8'))
const manifest = JSON.parse(readFileSync(join(here, 'panel.json'), 'utf8'))
const NOW = new Date('2026-01-02T03:04:05.000Z')

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}
// States are frozen before every call: a mutation inside applyAction throws.
const act = (state, action, input) => applyAction(deepFreeze(structuredClone(state)), catalog, action, input, NOW)
const ok = (state, action, input) => {
  const r = act(state, action, input)
  assert.deepEqual(r.result, { ok: true }, `${action} ${JSON.stringify(input)}`)
  return r.state
}
const fail = (state, action, input, error) => {
  const r = act(state, action, input)
  assert.deepEqual(r.result, { ok: false, error }, `${action} ${JSON.stringify(input)}`)
  assert.deepEqual(r.state, state, 'a failed write leaves the state untouched')
}
const read = (state, action, input = {}) => act(state, action, input).result
const rules = (state) => checkDesign(state, catalog).map((f) => f.rule)
const finding = (state, rule) => checkDesign(state, catalog).find((f) => f.rule === rule)

const add = (state, id, catalog_id) => ok(state, 'add_part', { id, name: id, catalog_id })
const wire = (state, a, b) => ok(state, 'connect', { from_part: a[0], from_pin: a[1], to_part: b[0], to_pin: b[1] })
const withDesign = (steps) => steps.reduce((s, f) => f(s), ok(emptyState(), 'new_design', { name: 'Test' }))

// ---------------------------------------------------------------- basics

test('emptyState is an empty OSWI design with no budget and no log', () => {
  const s = emptyState()
  assert.equal(STORAGE_KEY, 'state')
  assert.equal(s.design.format, 'oswi.design')
  assert.equal(s.design.version, 1)
  assert.deepEqual(s.design.graph, { requirements: [], assumptions: [], parts: [], wires: [], firmware: [] })
  assert.deepEqual(s.design.guide, [])
  assert.equal(s.budget, null)
  assert.deepEqual(s.log, [])
})

test('componentOf finds catalog parts and returns null for custom or unknown ones', () => {
  assert.equal(componentOf({ catalog_id: 'dht22' }, catalog).name, catalog.components.find((c) => c.id === 'dht22').name)
  assert.equal(componentOf({ catalog_id: null }, catalog), null)
  assert.equal(componentOf({ catalog_id: 'nope' }, catalog), null)
})

test('toSharedDesign returns a deep copy of the design', () => {
  const s = sampleState(catalog)
  const shared = toSharedDesign(s)
  assert.deepEqual(shared, s.design)
  shared.graph.parts[0].name = 'changed'
  assert.notEqual(s.design.graph.parts[0].name, 'changed')
  JSON.stringify(shared)
})

test('unknown action is invalid and returns the same state', () => {
  const s = emptyState()
  const r = act(s, 'launch_rocket', {})
  assert.deepEqual(r, { state: s, result: { ok: false, error: 'invalid' } })
})

test('ACTIONS lists the thirteen actions with kinds and roles in manifest order', () => {
  assert.deepEqual(
    ACTIONS.map((a) => [a.name, a.kind, a.role]),
    [
      ['search_catalog', 'read', 'economist'],
      ['get_component', 'read', 'electronics'],
      ['get_design', 'read', 'chief'],
      ['check_design', 'read', 'quality'],
      ['get_firmware', 'read', 'firmware'],
      ['new_design', 'write', 'chief'],
      ['add_part', 'write', 'electronics'],
      ['add_custom_part', 'write', 'mechanical'],
      ['remove_part', 'write', 'electronics'],
      ['connect', 'write', 'electronics'],
      ['disconnect', 'write', 'electronics'],
      ['write_firmware', 'write', 'firmware'],
      ['add_step', 'write', 'chief'],
    ],
  )
})

// ---------------------------------------------------------------- new_design

test('new_design replaces everything and restarts the log', () => {
  const s = ok(sampleState(catalog), 'new_design', {
    name: 'Lamp',
    prompt: 'A desk lamp',
    budget_usd: 50,
    requirements: ['Warm light', 'USB powered'],
  })
  assert.equal(s.design.name, 'Lamp')
  assert.equal(s.design.prompt, 'A desk lamp')
  assert.equal(s.budget, 50)
  assert.deepEqual(s.design.graph.requirements, [
    { id: 'r1', text: 'Warm light' },
    { id: 'r2', text: 'USB powered' },
  ])
  assert.deepEqual(s.design.graph.parts, [])
  assert.deepEqual(s.design.graph.wires, [])
  assert.deepEqual(s.design.graph.firmware, [])
  assert.deepEqual(s.design.guide, [])
  assert.equal(s.log.length, 1)
  assert.deepEqual(Object.keys(s.log[0]), ['at', 'role', 'text'])
  assert.equal(s.log[0].at, NOW.toISOString())
  assert.equal(s.log[0].role, 'chief')
  assert.match(s.log[0].text, /Lamp/)
})

test('new_design without optional fields clears the budget', () => {
  const s = ok(sampleState(catalog), 'new_design', { name: 'Bare' })
  assert.equal(s.budget, null)
  assert.equal(s.design.prompt, '')
})

test('new_design rejects bad input', () => {
  const s = sampleState(catalog)
  for (const input of [
    {},
    { name: '' },
    { name: '   ' },
    { name: 'x'.repeat(81) },
    { name: 42 },
    { name: 'A', prompt: 'x'.repeat(501) },
    { name: 'A', budget_usd: -1 },
    { name: 'A', budget_usd: 100001 },
    { name: 'A', budget_usd: 'ten' },
    { name: 'A', budget_usd: NaN },
    { name: 'A', requirements: Array.from({ length: 13 }, () => 'r') },
    { name: 'A', requirements: ['x'.repeat(201)] },
    { name: 'A', requirements: 'nope' },
    null,
  ]) fail(s, 'new_design', input, 'invalid')
})

test('new_design accepts the boundary values', () => {
  ok(emptyState(), 'new_design', { name: 'x'.repeat(80), prompt: 'p'.repeat(500), budget_usd: 0, requirements: Array.from({ length: 12 }, () => 'r'.repeat(200)) })
  ok(emptyState(), 'new_design', { name: 'A', budget_usd: 100000 })
})

// ---------------------------------------------------------------- add_part / add_custom_part / remove_part

test('add_part adds a catalog part and logs it in Spanish', () => {
  const s = ok(emptyState(), 'add_part', { id: 'sensor', name: 'Sensor DHT22', catalog_id: 'dht22' })
  assert.deepEqual(s.design.graph.parts, [
    { id: 'sensor', name: 'Sensor DHT22', catalog_id: 'dht22', custom: null, position: [0, 0, 0], rotation: [0, 0, 0] },
  ])
  assert.equal(s.log.length, 1)
  assert.equal(s.log[0].role, 'electronics')
  assert.equal(s.log[0].text, 'Agregó Sensor DHT22')
})

test('add_part errors: unknown catalog id, duplicate id, bad id, bad name', () => {
  const s = add(emptyState(), 'a', 'dht22')
  fail(s, 'add_part', { id: 'b', name: 'B', catalog_id: 'no-such-part' }, 'not_found')
  fail(s, 'add_part', { id: 'a', name: 'Again', catalog_id: 'dht22' }, 'conflict')
  for (const id of ['', 'A', '1a', 'a-b', 'a b', 'x'.repeat(25), 7, null]) {
    fail(s, 'add_part', { id, name: 'B', catalog_id: 'dht22' }, 'invalid')
  }
  fail(s, 'add_part', { id: 'b', name: '', catalog_id: 'dht22' }, 'invalid')
  fail(s, 'add_part', { id: 'b', name: 'x'.repeat(61), catalog_id: 'dht22' }, 'invalid')
  fail(s, 'add_part', { id: 'b', name: 'B' }, 'invalid')
  ok(s, 'add_part', { id: 'x'.repeat(24), name: 'x'.repeat(60), catalog_id: 'dht22' })
})

test('add_part stops at 60 parts', () => {
  let s = emptyState()
  for (let i = 0; i < 60; i++) s = add(s, `p${i}`, 'dht22')
  fail(s, 'add_part', { id: 'extra', name: 'Extra', catalog_id: 'dht22' }, 'conflict')
})

test('add_custom_part adds an enclosure with default color', () => {
  const s = ok(emptyState(), 'add_custom_part', { id: 'case', name: 'Carcasa', shape: 'box', size_mm: [80, 50, 30] })
  const [part] = s.design.graph.parts
  assert.equal(part.catalog_id, null)
  assert.deepEqual(part.custom, { shape: 'box', size: [80, 50, 30], color: part.custom.color })
  assert.match(part.custom.color, /^#[0-9a-f]{6}$/i)
  assert.equal(s.log[0].role, 'mechanical')
  assert.equal(s.log[0].text, 'Agregó Carcasa')
})

test('add_custom_part keeps a valid color and rejects bad input', () => {
  const s = ok(emptyState(), 'add_custom_part', { id: 'peg', name: 'Peg', shape: 'cylinder', size_mm: [5, 5, 20], color: '#FF8800' })
  assert.equal(s.design.graph.parts[0].custom.color, '#FF8800')
  for (const input of [
    { id: 'c', name: 'C', shape: 'sphere', size_mm: [1, 1, 1] },
    { id: 'c', name: 'C', shape: 'box', size_mm: [1, 1] },
    { id: 'c', name: 'C', shape: 'box', size_mm: [1, 1, 1, 1] },
    { id: 'c', name: 'C', shape: 'box', size_mm: [0, 1, 1] },
    { id: 'c', name: 'C', shape: 'box', size_mm: [1, 2001, 1] },
    { id: 'c', name: 'C', shape: 'box', size_mm: [1, 'x', 1] },
    { id: 'c', name: 'C', shape: 'box', size_mm: [1, 1, 1], color: 'red' },
    { id: 'C', name: 'C', shape: 'box', size_mm: [1, 1, 1] },
  ]) fail(s, 'add_custom_part', input, 'invalid')
  fail(s, 'add_custom_part', { id: 'peg', name: 'Dup', shape: 'box', size_mm: [1, 1, 1] }, 'conflict')
})

test('remove_part drops the part, its wires and its mentions in guide steps', () => {
  let s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'dht', 'dht22'),
    (x) => wire(x, ['mcu', 'GPIO4'], ['dht', 'DATA']),
    (x) => wire(x, ['mcu', 'GND'], ['dht', 'GND']),
    (x) => ok(x, 'add_step', { title: 'Place', parts: ['mcu', 'dht'] }),
  ])
  s = ok(s, 'remove_part', { id: 'dht' })
  assert.deepEqual(s.design.graph.parts.map((p) => p.id), ['mcu'])
  assert.deepEqual(s.design.graph.wires, [])
  assert.deepEqual(s.design.guide[0].parts, ['mcu'])
  assert.equal(s.log.at(-1).role, 'electronics')
  assert.match(s.log.at(-1).text, /^Quitó /)
  fail(s, 'remove_part', { id: 'dht' }, 'not_found')
  fail(s, 'remove_part', { id: 5 }, 'invalid')
})

// ---------------------------------------------------------------- connect / disconnect

const twoParts = () => withDesign([(x) => add(x, 'mcu', 'esp32-c3-mini'), (x) => add(x, 'dht', 'dht22')])

test('connect stores the catalog spelling of pins and logs the wire', () => {
  const s = ok(twoParts(), 'connect', { from_part: 'mcu', from_pin: 'gpio4', to_part: 'dht', to_pin: 'data' })
  assert.deepEqual(s.design.graph.wires.length, 1)
  const [w] = s.design.graph.wires
  assert.equal(w.id, 'w1')
  assert.deepEqual(w.from, { part: 'mcu', pin: 'GPIO4' })
  assert.deepEqual(w.to, { part: 'dht', pin: 'DATA' })
  assert.match(w.color, /^#[0-9a-f]{6}$/i)
  assert.equal(s.log.at(-1).role, 'electronics')
  assert.equal(s.log.at(-1).text, 'Conectó mcu.GPIO4 → dht.DATA')
})

test('connect keeps a custom color and numbers wires without reusing ids', () => {
  let s = ok(twoParts(), 'connect', { from_part: 'mcu', from_pin: 'GPIO4', to_part: 'dht', to_pin: 'DATA', color: '#00ff00' })
  assert.equal(s.design.graph.wires[0].color, '#00ff00')
  s = wire(s, ['mcu', 'GND'], ['dht', 'GND'])
  s = ok(s, 'disconnect', { from_part: 'mcu', from_pin: 'GPIO4', to_part: 'dht', to_pin: 'DATA' })
  s = wire(s, ['mcu', '3V3'], ['dht', 'VDD'])
  assert.deepEqual(s.design.graph.wires.map((w) => w.id), ['w2', 'w3'])
})

test('connect errors: missing part, unknown pin, duplicate in either direction, bad input', () => {
  const s = wire(twoParts(), ['mcu', 'GPIO4'], ['dht', 'DATA'])
  fail(s, 'connect', { from_part: 'ghost', from_pin: 'X', to_part: 'dht', to_pin: 'DATA' }, 'not_found')
  fail(s, 'connect', { from_part: 'mcu', from_pin: 'GPIO4', to_part: 'ghost', to_pin: 'X' }, 'not_found')
  fail(s, 'connect', { from_part: 'mcu', from_pin: 'NOPE', to_part: 'dht', to_pin: 'DATA' }, 'invalid')
  fail(s, 'connect', { from_part: 'mcu', from_pin: 'GPIO5', to_part: 'dht', to_pin: 'NOPE' }, 'invalid')
  fail(s, 'connect', { from_part: 'mcu', from_pin: 'GPIO4', to_part: 'dht', to_pin: 'DATA' }, 'conflict')
  fail(s, 'connect', { from_part: 'dht', from_pin: 'data', to_part: 'mcu', to_pin: 'gpio4' }, 'conflict')
  fail(s, 'connect', { from_part: 'mcu', from_pin: 'GPIO4', to_part: 'mcu', to_pin: 'gpio4' }, 'invalid')
  fail(s, 'connect', { from_part: 'mcu', from_pin: 'GPIO5', to_part: 'dht', to_pin: 'DATA', color: 'blue' }, 'invalid')
  fail(s, 'connect', { from_part: 'mcu', from_pin: '', to_part: 'dht', to_pin: 'DATA' }, 'invalid')
  fail(s, 'connect', { from_part: 'mcu', to_part: 'dht', to_pin: 'DATA' }, 'invalid')
})

test('connect accepts simple pin names on custom parts', () => {
  let s = withDesign([(x) => add(x, 'mcu', 'esp32-c3-mini')])
  s = ok(s, 'add_custom_part', { id: 'case', name: 'Case', shape: 'box', size_mm: [10, 10, 10] })
  s = ok(s, 'connect', { from_part: 'mcu', from_pin: 'GND', to_part: 'case', to_pin: 'mount' })
  assert.deepEqual(s.design.graph.wires[0].to, { part: 'case', pin: 'mount' })
  for (const pin of ['+', '-', 'V+', 'pin_1', 'x'.repeat(24)]) ok(s, 'connect', { from_part: 'mcu', from_pin: 'GPIO4', to_part: 'case', to_pin: pin })
})

test('connect rejects odd pin names on custom parts', () => {
  let s = withDesign([(x) => add(x, 'mcu', 'esp32-c3-mini')])
  s = ok(s, 'add_custom_part', { id: 'case', name: 'Case', shape: 'box', size_mm: [10, 10, 10] })
  for (const pin of ['x'.repeat(25), 'a b', 'a.b', 'a/b', 'ñ', '<b>', 'a\nb']) {
    fail(s, 'connect', { from_part: 'mcu', from_pin: 'GND', to_part: 'case', to_pin: pin }, 'invalid')
    fail(s, 'connect', { from_part: 'case', from_pin: pin, to_part: 'mcu', to_pin: 'GND' }, 'invalid')
  }
})

test('connect stops at 200 wires', () => {
  let s = withDesign([(x) => add(x, 'a', 'esp32-c3-mini'), (x) => ok(x, 'add_custom_part', { id: 'b', name: 'B', shape: 'box', size_mm: [1, 1, 1] })])
  for (let i = 0; i < 200; i++) s = ok(s, 'connect', { from_part: 'a', from_pin: 'GND', to_part: 'b', to_pin: `p${i}` })
  fail(s, 'connect', { from_part: 'a', from_pin: 'GND', to_part: 'b', to_pin: 'last' }, 'conflict')
})

test('disconnect removes the wire in either direction', () => {
  let s = wire(twoParts(), ['mcu', 'GPIO4'], ['dht', 'DATA'])
  const back = ok(s, 'disconnect', { from_part: 'dht', from_pin: 'data', to_part: 'mcu', to_pin: 'GPIO4' })
  assert.deepEqual(back.design.graph.wires, [])
  assert.equal(back.log.at(-1).text, 'Desconectó mcu.GPIO4 → dht.DATA')
  fail(back, 'disconnect', { from_part: 'mcu', from_pin: 'GPIO4', to_part: 'dht', to_pin: 'DATA' }, 'not_found')
  fail(s, 'disconnect', { from_part: 'mcu', from_pin: 1, to_part: 'dht', to_pin: 'DATA' }, 'invalid')
})

// ---------------------------------------------------------------- firmware

test('write_firmware creates, replaces and appends', () => {
  let s = ok(emptyState(), 'write_firmware', { path: 'sketch/sketch.ino', content: 'void setup() {}\n' })
  assert.deepEqual(s.design.graph.firmware, [{ path: 'sketch/sketch.ino', content: 'void setup() {}\n' }])
  assert.equal(s.log.at(-1).role, 'firmware')
  assert.equal(s.log.at(-1).text, 'Escribió sketch/sketch.ino')
  s = ok(s, 'write_firmware', { path: 'sketch/sketch.ino', content: 'void loop() {}\n', append: true })
  assert.equal(s.design.graph.firmware[0].content, 'void setup() {}\nvoid loop() {}\n')
  s = ok(s, 'write_firmware', { path: 'sketch/sketch.ino', content: 'new' })
  assert.deepEqual(s.design.graph.firmware, [{ path: 'sketch/sketch.ino', content: 'new' }])
  s = ok(s, 'write_firmware', { path: 'other.h', content: 'x', append: true })
  assert.equal(s.design.graph.firmware.length, 2)
})

test('write_firmware rejects unsafe paths and oversized content', () => {
  const s = emptyState()
  for (const path of ['', '/etc/passwd', '../x', 'a/../b', '..', 'a/..', 'x'.repeat(121), 3, 'a\\..\\b']) {
    fail(s, 'write_firmware', { path, content: 'x' }, 'invalid')
  }
  // blank, backslash, colon, empty segment, trailing slash and dot-segments
  for (const path of ['   ', ' ', 'a\\b.ino', 'C:x.ino', 'a:b', 'a//b.ino', 'a/', 'a/b/', '.hidden', 'a/.git/config', 'a/.env', './a.ino']) {
    fail(s, 'write_firmware', { path, content: 'x' }, 'invalid')
  }
  fail(s, 'write_firmware', { path: 'a.ino', content: 'x'.repeat(4001) }, 'invalid')
  fail(s, 'write_firmware', { path: 'a.ino' }, 'invalid')
  ok(s, 'write_firmware', { path: 'a.ino', content: '' })
  ok(s, 'write_firmware', { path: 'x'.repeat(120), content: 'x'.repeat(4000) })
  ok(s, 'write_firmware', { path: 'a..b.ino', content: 'x' })
  ok(s, 'write_firmware', { path: 'weather/src/main.cpp', content: 'x' })
})

test('write_firmware limits files to 20 and a file to 60000 characters', () => {
  let s = emptyState()
  for (let i = 0; i < 20; i++) s = ok(s, 'write_firmware', { path: `f${i}.ino`, content: 'x' })
  fail(s, 'write_firmware', { path: 'f20.ino', content: 'x' }, 'conflict')
  s = ok(s, 'write_firmware', { path: 'f0.ino', content: 'y' })
  let big = emptyState()
  for (let i = 0; i < 15; i++) big = ok(big, 'write_firmware', { path: 'big.ino', content: 'x'.repeat(4000), append: true })
  fail(big, 'write_firmware', { path: 'big.ino', content: 'x'.repeat(4000), append: true }, 'conflict')
})

test('get_firmware returns content, truncated to 4000 characters', () => {
  assert.deepEqual(read(emptyState(), 'get_firmware', { path: 'nope.ino' }), { found: false, content: '' })
  let s = emptyState()
  s = ok(s, 'write_firmware', { path: 'a.ino', content: 'x'.repeat(4000), append: true })
  s = ok(s, 'write_firmware', { path: 'a.ino', content: 'y'.repeat(100), append: true })
  const r = read(s, 'get_firmware', { path: 'a.ino' })
  assert.equal(r.found, true)
  assert.equal(r.content.length, 4000)
  assert.deepEqual(read(s, 'get_firmware', {}), { found: false, content: '' })
})

// ---------------------------------------------------------------- guide

test('add_step appends steps and validates part ids', () => {
  let s = withDesign([(x) => add(x, 'dht', 'dht22')])
  s = ok(s, 'add_step', { title: 'Place the sensor', details: 'Press it into the breadboard.', parts: ['dht'] })
  s = ok(s, 'add_step', { title: 'Power up' })
  assert.deepEqual(s.design.guide, [
    { title: 'Place the sensor', details: 'Press it into the breadboard.', parts: ['dht'] },
    { title: 'Power up', details: '', parts: [] },
  ])
  assert.equal(s.log.at(-1).role, 'chief')
  assert.equal(s.log.at(-1).text, 'Agregó el paso: Power up')
  fail(s, 'add_step', { title: 'Bad', parts: ['ghost'] }, 'not_found')
  for (const input of [
    {},
    { title: '' },
    { title: 'x'.repeat(81) },
    { title: 'T', details: 'x'.repeat(601) },
    { title: 'T', parts: Array.from({ length: 13 }, () => 'dht') },
    { title: 'T', parts: [3] },
  ]) fail(s, 'add_step', input, 'invalid')
})

test('add_step stops at 40 steps', () => {
  let s = emptyState()
  for (let i = 0; i < 40; i++) s = ok(s, 'add_step', { title: `Step ${i}` })
  fail(s, 'add_step', { title: 'One more' }, 'conflict')
})

// ---------------------------------------------------------------- log

test('log is newest last and capped at 60 entries', () => {
  let s = emptyState()
  for (let i = 0; i < 70; i++) s = ok(s, 'write_firmware', { path: `f${i % 20}.ino`, content: String(i) })
  assert.equal(s.log.length, 60)
  assert.equal(s.log.at(-1).text, 'Escribió f9.ino')
  assert.equal(s.log[0].text, 'Escribió f10.ino')
})

// ---------------------------------------------------------------- read actions

test('search_catalog matches ignoring case and diacritics, over several fields', () => {
  const byName = read(emptyState(), 'search_catalog', { query: 'DHT22' }).items
  assert.ok(byName.some((i) => i.id === 'dht22'))
  const accents = read(emptyState(), 'search_catalog', { query: 'resistencia de 1 kΩ' }).items
  assert.ok(accents.some((i) => i.id === 'resistor-1k'))
  const noAccent = read(emptyState(), 'search_catalog', { query: 'termometro' }).items
  assert.ok(noAccent.some((i) => i.id === 'ds18b20'))
  const keyword = read(emptyState(), 'search_catalog', { query: 'wi-fi bluetooth' }).items
  assert.ok(keyword.length > 0)
  assert.deepEqual(read(emptyState(), 'search_catalog', { query: 'zzzzzzzz' }), { items: [] })
})

test('search_catalog items carry price and pin names; unknown prices are omitted', () => {
  const [dht] = read(emptyState(), 'search_catalog', { query: 'dht22' }).items.filter((i) => i.id === 'dht22')
  assert.deepEqual(Object.keys(dht), ['id', 'name', 'category', 'description', 'price_low', 'price_high', 'pins'])
  assert.equal(dht.price_low, 4)
  assert.equal(dht.price_high, 10)
  assert.equal(typeof dht.pins, 'string')
  assert.match(dht.pins, /DATA/)
  const unpriced = catalog.components.find((c) => !c.price)
  const [item] = read(emptyState(), 'search_catalog', { query: unpriced.id }).items.filter((i) => i.id === unpriced.id)
  assert.deepEqual(Object.keys(item), ['id', 'name', 'category', 'description', 'pins'])
})

test('search_catalog caps at 12 items and filters by category', () => {
  assert.equal(read(emptyState(), 'search_catalog', { query: '' }).items.length, 12)
  assert.equal(read(emptyState(), 'search_catalog', { query: 'a' }).items.length, 12)
  const mcus = read(emptyState(), 'search_catalog', { query: '', category: 'microcontroller' }).items
  assert.equal(mcus.length, 11)
  assert.ok(mcus.every((i) => i.category === 'microcontroller'))
  const both = read(emptyState(), 'search_catalog', { query: 'esp32', category: 'microcontroller' }).items
  assert.ok(both.length > 0 && both.every((i) => i.category === 'microcontroller'))
  assert.deepEqual(read(emptyState(), 'search_catalog', { query: 'esp32', category: 'display' }), { items: [] })
  assert.deepEqual(read(emptyState(), 'search_catalog', { query: 'x'.repeat(81) }), { items: [] })
  assert.deepEqual(read(emptyState(), 'search_catalog', {}).items.length, 12)
})

test('get_component returns pins with numbers; unknown values are omitted, never 0', () => {
  const r = read(emptyState(), 'get_component', { id: 'ssd1306-oled' })
  assert.equal(r.found, true)
  assert.equal(r.id, 'ssd1306-oled')
  assert.equal(r.supply_current_ma, 20)
  const vcc = r.pins.find((p) => p.name === 'VCC')
  assert.deepEqual(vcc, { name: 'VCC', kind: 'power_in', voltage: 3.3, max_voltage: 5.5, required: true })
  assert.deepEqual(r.pins.find((p) => p.name === 'SDA'), { name: 'SDA', kind: 'digital_io', max_voltage: 5.5, required: false })
  assert.deepEqual(r.pins.find((p) => p.name === 'GND'), { name: 'GND', kind: 'ground', required: true })
  assert.equal(read(emptyState(), 'get_component', { id: 'dht22' }).supply_current_ma, 1.5)
  const bme = read(emptyState(), 'get_component', { id: 'bme280' })
  assert.equal('supply_current_ma' in bme, false)
  assert.equal(bme.found, true)
})

test('get_component for an unknown id is found:false with empty values', () => {
  assert.deepEqual(read(emptyState(), 'get_component', { id: 'nope' }), {
    found: false, id: '', name: '', category: '', description: '', pins: [],
  })
  assert.equal(read(emptyState(), 'get_component', {}).found, false)
})

test('get_design summarises the design', () => {
  const s = sampleState(catalog)
  const r = read(s, 'get_design')
  assert.equal(r.name, s.design.name)
  assert.equal(r.budget_usd, 30)
  const c = cost(s, catalog)
  assert.equal(r.cost_low, c.low)
  assert.equal(r.cost_high, c.high)
  assert.deepEqual(r.requirements, s.design.graph.requirements.map((x) => x.text))
  assert.deepEqual(r.parts[0], { id: s.design.graph.parts[0].id, name: s.design.graph.parts[0].name, catalog_id: s.design.graph.parts[0].catalog_id })
  assert.match(r.wires[0].from, /^[a-z0-9_]+\.[^.]+$/)
  assert.match(r.wires[0].to, /^[a-z0-9_]+\.[^.]+$/)
  assert.equal(r.firmware[0].chars, s.design.graph.firmware[0].content.length)
  assert.deepEqual(r.guide, s.design.guide.map((g) => ({ title: g.title })))
  assert.equal(read(emptyState(), 'get_design').budget_usd, 0)
})

test('get_design sums priced parts and lists the unpriced ones', () => {
  assert.equal(read(emptyState(), 'get_design').unpriced, '')
  const s = withDesign([
    (x) => add(x, 'dht', 'dht22'),
    (x) => add(x, 'bearing', 'bearing-608'),
    (x) => add(x, 'bearing2', 'bearing-608'),
    (x) => ok(x, 'add_custom_part', { id: 'case', name: 'Case', shape: 'box', size_mm: [1, 1, 1] }),
  ])
  const r = read(s, 'get_design')
  assert.equal(r.unpriced, 'bearing, bearing2')
  assert.equal(r.cost_low, 4)
  assert.equal(r.cost_high, 10)
})

test('get_design truncates lists to their schema limits', () => {
  let s = emptyState()
  for (let i = 0; i < 60; i++) s = ok(s, 'add_custom_part', { id: `c${i}`, name: 'C', shape: 'box', size_mm: [1, 1, 1] })
  for (let i = 0; i < 150; i++) s = ok(s, 'connect', { from_part: 'c0', from_pin: 'a', to_part: 'c1', to_pin: `p${i}` })
  const r = read(s, 'get_design')
  assert.equal(r.parts.length, 60)
  assert.equal(r.wires.length, 100)
})

test('check_design reports ok and findings with Spanish text', () => {
  const clean = read(sampleState(catalog), 'check_design')
  assert.deepEqual(clean, { ok: true, findings: clean.findings })
  assert.ok(clean.findings.every((f) => f.severity === 'info'))
  const bad = read(add(withDesign([]), 'dht', 'dht22'), 'check_design')
  assert.equal(bad.ok, false)
  const f = bad.findings.find((x) => x.severity === 'error')
  assert.deepEqual(Object.keys(f), ['severity', 'message', 'suggestion', 'parts'])
  assert.equal(typeof f.parts, 'string')
  assert.match(f.parts, /dht/)
})

// ---------------------------------------------------------------- cost

test('cost sums priced catalog parts and lists unpriced ones', () => {
  const s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'dht', 'dht22'),
    (x) => add(x, 'dht2', 'dht22'),
    (x) => ok(x, 'add_custom_part', { id: 'case', name: 'Case', shape: 'box', size_mm: [1, 1, 1] }),
    (x) => add(x, 'bearing', 'bearing-608'),
  ])
  const mcu = catalog.components.find((c) => c.id === 'esp32-c3-mini').price
  const dht = catalog.components.find((c) => c.id === 'dht22').price
  const c = cost(s, catalog)
  assert.ok(Math.abs(c.low - (mcu.low + 2 * dht.low)) < 1e-9)
  assert.ok(Math.abs(c.high - (mcu.high + 2 * dht.high)) < 1e-9)
  assert.deepEqual(c.unpriced, ['bearing'])
  assert.deepEqual(cost(emptyState(), catalog), { low: 0, high: 0, unpriced: [] })
})

// ---------------------------------------------------------------- sample

test('sampleState is a complete, check-clean design built from real catalog ids and pins', () => {
  const s = sampleState(catalog)
  const g = s.design.graph
  assert.equal(s.budget, 30)
  assert.equal(s.design.format, 'oswi.design')
  assert.ok(g.requirements.length >= 2)
  assert.ok(g.firmware.length >= 1 && g.firmware[0].content.length > 100)
  assert.ok(s.design.guide.length >= 4 && s.design.guide.length <= 5)
  const ids = new Set(g.parts.map((p) => p.id))
  assert.equal(ids.size, g.parts.length)
  for (const step of s.design.guide) step.parts.forEach((p) => assert.ok(ids.has(p), `guide part ${p}`))
  for (const p of g.parts) assert.ok(componentOf(p, catalog), `catalog id of ${p.id}`)
  const catIds = g.parts.map((p) => p.catalog_id)
  for (const id of ['esp32-c3-mini', 'dht22', 'ssd1306-oled']) assert.ok(catIds.includes(id), id)
  assert.ok(catIds.some((id) => catalog.components.find((c) => c.id === id).category === 'resistor'))
  for (const w of g.wires) {
    for (const end of [w.from, w.to]) {
      const part = g.parts.find((p) => p.id === end.part)
      assert.ok(part, `wire part ${end.part}`)
      assert.ok(componentOf(part, catalog).pins.some((pin) => pin.name === end.pin), `${end.part}.${end.pin} exists`)
    }
  }
  const findings = checkDesign(s, catalog)
  assert.deepEqual(findings.filter((f) => f.severity !== 'info'), [])
  assert.equal(cost(s, catalog).unpriced.length, 0)
  assert.ok(cost(s, catalog).low <= 30)
  assert.equal(s.log.length > 0, true)
})

// ---------------------------------------------------------------- checkDesign rules

test('rule empty: an empty design only gets an info', () => {
  assert.deepEqual(rules(emptyState()), ['empty'])
  const f = finding(emptyState(), 'empty')
  assert.equal(f.severity, 'info')
  assert.deepEqual(Object.keys(f), ['rule', 'severity', 'message', 'suggestion', 'parts'])
  assert.deepEqual(f.parts, [])
})

test('rule unpowered: a part with a power input and no source on its net', () => {
  const s = add(withDesign([]), 'dht', 'dht22')
  assert.deepEqual(finding(s, 'unpowered').parts, ['dht'])
  assert.equal(finding(s, 'unpowered').severity, 'error')
  // powered by a 3.3 V board output: no longer flagged
  const powered = wire(add(s, 'mcu', 'esp32-c3-mini'), ['mcu', '3V3'], ['dht', 'VDD'])
  assert.ok(!rules(powered).includes('unpowered'))
})

test('rule unpowered: a microcontroller board is its own source via USB', () => {
  assert.ok(!rules(add(withDesign([]), 'mcu', 'esp32-c3-mini')).includes('unpowered'))
})

test('rule unpowered: a battery powers a part through any power_out pin', () => {
  const s = withDesign([
    (x) => add(x, 'bat', 'battery-9v'),
    (x) => add(x, 'buck', 'buck-5v'),
    (x) => wire(x, ['bat', '+'], ['buck', 'VIN']),
  ])
  assert.ok(!rules(s).includes('unpowered'))
})

test('rule no_ground: a part whose ground does not reach a source ground', () => {
  const s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'dht', 'dht22'),
    (x) => wire(x, ['mcu', '3V3'], ['dht', 'VDD']),
  ])
  const f = finding(s, 'no_ground')
  assert.equal(f.severity, 'error')
  assert.deepEqual(f.parts, ['dht'])
  const grounded = wire(s, ['mcu', 'GND2'], ['dht', 'GND'])
  assert.ok(!rules(grounded).includes('no_ground'))
})

test('rule no_ground: grounds joined through a third part still count', () => {
  const s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'dht', 'dht22'),
    (x) => add(x, 'oled', 'ssd1306-oled'),
    (x) => wire(x, ['mcu', 'GND'], ['oled', 'GND']),
    (x) => wire(x, ['oled', 'GND'], ['dht', 'GND']),
  ])
  assert.ok(!rules(s).includes('no_ground'))
})

test('rule overvoltage: a supply above a pin max_voltage', () => {
  const s = withDesign([
    (x) => add(x, 'bat', 'battery-4aa'),
    (x) => add(x, 'dht', 'dht22'),
    (x) => wire(x, ['bat', 'V+'], ['dht', 'VDD']),
  ])
  const f = finding(s, 'overvoltage')
  assert.equal(f.severity, 'error')
  assert.deepEqual([...f.parts].sort(), ['bat', 'dht'])
})

test('rule overvoltage: a 5 V pin on a 3.3 V board data line', () => {
  const s = withDesign([
    (x) => add(x, 'uno', 'arduino-uno-r3'),
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => wire(x, ['uno', '5V'], ['mcu', 'GPIO4']),
  ])
  assert.ok(rules(s).includes('overvoltage'))
})

test('rule overvoltage: a power input far from its nominal voltage', () => {
  // 9 V into a 5 V fan input that declares no maximum
  const wrongHigh = withDesign([
    (x) => add(x, 'bat', 'battery-9v'),
    (x) => add(x, 'fan', 'fan-30mm'),
    (x) => wire(x, ['bat', '+'], ['fan', 'V+']),
  ])
  assert.ok(rules(wrongHigh).includes('overvoltage'))
  // 5 V from the regulator into the same fan is within 10 %
  const right = withDesign([
    (x) => add(x, 'buck', 'buck-5v'),
    (x) => add(x, 'fan', 'fan-30mm'),
    (x) => wire(x, ['buck', 'VOUT'], ['fan', 'V+']),
  ])
  assert.ok(!rules(right).includes('overvoltage'))
  // 3.3 V into a 7-20 V regulator input is far too low
  const tooLow = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'buck', 'buck-5v'),
    (x) => wire(x, ['mcu', '3V3'], ['buck', 'VIN']),
  ])
  assert.ok(rules(tooLow).includes('overvoltage'))
})

test('rule overvoltage: a 3.3 V supply on a 5 V sensor that accepts it is fine', () => {
  const s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'dht', 'dht22'),
    (x) => wire(x, ['mcu', '3V3'], ['dht', 'VDD']),
  ])
  assert.ok(!rules(s).includes('overvoltage'))
})

test('rule outputs_shorted: two supplies of different voltage on one net', () => {
  const s = withDesign([
    (x) => add(x, 'uno', 'arduino-uno-r3'),
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => wire(x, ['uno', '5V'], ['mcu', '3V3']),
  ])
  const f = finding(s, 'outputs_shorted')
  assert.equal(f.severity, 'error')
  assert.deepEqual([...f.parts].sort(), ['mcu', 'uno'])
})

test('rule outputs_shorted: two supplies of the same voltage are allowed', () => {
  const s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'uno', 'arduino-uno-r3'),
    (x) => wire(x, ['mcu', '3V3'], ['uno', '3V3']),
  ])
  assert.ok(!rules(s).includes('outputs_shorted'))
})

test('rule outputs_shorted: two digital outputs on one net', () => {
  const s = withDesign([
    (x) => add(x, 'sonar', 'hc-sr04'),
    (x) => add(x, 'gps', 'gps-neo6m'),
    (x) => wire(x, ['sonar', 'ECHO'], ['gps', 'TX']),
  ])
  assert.ok(rules(s).includes('outputs_shorted'))
})

test('rule short_circuit: a power output wired to a ground', () => {
  // 3.3 V of the board straight into the ground of the display
  const s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'oled', 'ssd1306-oled'),
    (x) => wire(x, ['mcu', '3V3'], ['oled', 'GND']),
  ])
  const f = finding(s, 'short_circuit')
  assert.equal(f.severity, 'error')
  assert.deepEqual([...f.parts].sort(), ['mcu', 'oled'])
  assert.match(f.message, /mcu\.3V3/)
  assert.match(f.message, /oled\.GND/)
  assert.ok(f.suggestion.length > 5)
  // a battery plus into a board ground, wired through a third pin of the same net
  const bat = withDesign([
    (x) => add(x, 'bat', 'battery-9v'),
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => wire(x, ['bat', '+'], ['mcu', 'GND']),
  ])
  assert.deepEqual([...finding(bat, 'short_circuit').parts].sort(), ['bat', 'mcu'])
  // the ground of the same battery
  assert.ok(rules(withDesign([(x) => add(x, 'bat', 'battery-9v'), (x) => wire(x, ['bat', '+'], ['bat', '-'])])).includes('short_circuit'))
})

test('rule short_circuit: normal power and ground wiring is not flagged', () => {
  assert.ok(!rules(sampleState(catalog)).includes('short_circuit'))
  const s = withDesign([
    (x) => add(x, 'bat', 'battery-9v'),
    (x) => add(x, 'buck', 'buck-5v'),
    (x) => wire(x, ['bat', '+'], ['buck', 'VIN']),
    (x) => wire(x, ['bat', '-'], ['buck', 'GND']),
  ])
  assert.ok(!rules(s).includes('short_circuit'))
})

test('rule outputs_shorted: motor outputs count as drivers', () => {
  const two = withDesign([
    (x) => add(x, 'a', 'tb6612fng'),
    (x) => add(x, 'b', 'l298n-driver'),
    (x) => wire(x, ['a', 'AO1'], ['b', 'OUT1']),
  ])
  const f = finding(two, 'outputs_shorted')
  assert.equal(f.severity, 'error')
  assert.deepEqual([...f.parts].sort(), ['a', 'b'])
  const mixed = withDesign([
    (x) => add(x, 'a', 'tb6612fng'),
    (x) => add(x, 'sonar', 'hc-sr04'),
    (x) => wire(x, ['a', 'AO1'], ['sonar', 'ECHO']),
  ])
  assert.ok(rules(mixed).includes('outputs_shorted'))
  // one motor output alone on a net is fine
  const one = withDesign([
    (x) => add(x, 'a', 'tb6612fng'),
    (x) => ok(x, 'add_custom_part', { id: 'motor', name: 'Motor', shape: 'cylinder', size_mm: [10, 10, 10] }),
    (x) => wire(x, ['a', 'AO1'], ['motor', 'M1']),
  ])
  assert.ok(!rules(one).includes('outputs_shorted'))
})

test('rule required_pin: a required pin without a wire', () => {
  const s = withDesign([
    (x) => add(x, 'mcu', 'esp32-c3-mini'),
    (x) => add(x, 'oled', 'ssd1306-oled'),
    (x) => wire(x, ['mcu', '3V3'], ['oled', 'VCC']),
    (x) => wire(x, ['mcu', 'GPIO8'], ['oled', 'SDA']),
  ])
  const f = checkDesign(s, catalog).filter((x) => x.rule === 'required_pin')
  assert.equal(f.length, 1)
  assert.equal(f[0].severity, 'warning')
  assert.deepEqual(f[0].parts, ['oled'])
  assert.match(f[0].message, /GND/)
  const done = wire(s, ['mcu', 'GND'], ['oled', 'GND'])
  assert.ok(!rules(done).includes('required_pin'))
})

test('rule floating_part: a catalog part with pins and no wires; custom parts are exempt', () => {
  let s = add(withDesign([]), 'dht', 'dht22')
  assert.deepEqual(finding(s, 'floating_part').parts, ['dht'])
  assert.equal(finding(s, 'floating_part').severity, 'warning')
  s = ok(s, 'add_custom_part', { id: 'case', name: 'Case', shape: 'box', size_mm: [1, 1, 1] })
  s = add(s, 'bearing', 'bearing-608')
  assert.deepEqual(finding(s, 'floating_part').parts, ['dht'])
})

test('rule no_firmware: a microcontroller with no firmware file', () => {
  let s = add(withDesign([]), 'mcu', 'esp32-c3-mini')
  assert.equal(finding(s, 'no_firmware').severity, 'warning')
  assert.deepEqual(finding(s, 'no_firmware').parts, ['mcu'])
  s = ok(s, 'write_firmware', { path: 'a.ino', content: 'void setup(){}' })
  assert.ok(!rules(s).includes('no_firmware'))
  assert.ok(!rules(add(withDesign([]), 'dht', 'dht22')).includes('no_firmware'))
})

test('rule over_budget: cost above the budget cap', () => {
  let s = withDesign([(x) => add(x, 'mcu', 'esp32-c3-mini')])
  assert.ok(!rules(s).includes('over_budget'))
  s = ok(s, 'new_design', { name: 'Cheap', budget_usd: 5 })
  s = add(s, 'mcu', 'esp32-c3-mini')
  const f = finding(s, 'over_budget')
  assert.equal(f.severity, 'warning')
  assert.match(f.message, /5/)
  s = ok(emptyState(), 'new_design', { name: 'Rich', budget_usd: 500 })
  assert.ok(!rules(add(s, 'mcu', 'esp32-c3-mini')).includes('over_budget'))
})

test('rule no_guide: parts exist but no assembly steps', () => {
  let s = add(withDesign([]), 'dht', 'dht22')
  assert.equal(finding(s, 'no_guide').severity, 'info')
  s = ok(s, 'add_step', { title: 'Place it', parts: ['dht'] })
  assert.ok(!rules(s).includes('no_guide'))
  assert.ok(!rules(emptyState()).includes('no_guide'))
})

test('findings have Spanish message and suggestion text', () => {
  const s = add(withDesign([]), 'dht', 'dht22')
  for (const f of checkDesign(s, catalog)) {
    assert.ok(f.message.length > 5 && f.suggestion.length > 5, f.rule)
    assert.ok(['error', 'warning', 'info'].includes(f.severity))
    assert.ok(Array.isArray(f.parts))
  }
})

// ---------------------------------------------------------------- panel.json

const SCHEMA_KEYWORDS = {
  object: ['type', 'properties', 'required', 'additionalProperties'],
  string: ['type', 'maxLength', 'enum'],
  number: ['type', 'minimum', 'maximum'],
  integer: ['type', 'minimum', 'maximum'],
  boolean: ['type'],
  array: ['type', 'items', 'maxItems'],
}

// Mirrors the subset Deska's manifest reader accepts; returns a list of problems.
function schemaProblems(schema, at = 'schema', depth = 1) {
  if (depth > 4) return [`${at}: deeper than 4 levels`]
  const allowed = SCHEMA_KEYWORDS[schema?.type]
  if (!allowed) return [`${at}: bad type`]
  const out = Object.keys(schema).filter((k) => !allowed.includes(k)).map((k) => `${at}: keyword ${k} not allowed`)
  if (schema.type === 'object') {
    const props = schema.properties ?? {}
    if (Object.keys(props).length > 32) out.push(`${at}: more than 32 properties`)
    if (schema.additionalProperties !== undefined && schema.additionalProperties !== false) out.push(`${at}: additionalProperties`)
    for (const r of schema.required ?? []) if (!(r in props)) out.push(`${at}: required ${r} not in properties`)
    for (const [k, v] of Object.entries(props)) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(k)) out.push(`${at}.${k}: bad property name`)
      out.push(...schemaProblems(v, `${at}.${k}`, depth + 1))
    }
  } else if (schema.type === 'string') {
    if (!Number.isInteger(schema.maxLength) || schema.maxLength < 1 || schema.maxLength > 4000) out.push(`${at}: string needs maxLength 1..4000`)
    if (schema.enum && (schema.enum.length > 50 || schema.enum.some((v) => !/^[A-Za-z0-9 ._-]{1,64}$/.test(v) || v.length > schema.maxLength))) out.push(`${at}: bad enum`)
  } else if (schema.type === 'array') {
    if (!Number.isInteger(schema.maxItems) || schema.maxItems < 1 || schema.maxItems > 100) out.push(`${at}: array needs maxItems 1..100`)
    out.push(...(schema.items ? schemaProblems(schema.items, `${at}[]`, depth + 1) : [`${at}: array needs items`]))
  }
  return out
}

// Validates a value against that same subset; closed objects, every bound enforced.
function validate(schema, value, at = 'value') {
  switch (schema.type) {
    case 'object': {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return [`${at}: not an object`]
      const props = schema.properties ?? {}
      const out = Object.keys(value).filter((k) => !(k in props)).map((k) => `${at}: unexpected key ${k}`)
      for (const r of schema.required ?? []) if (!(r in value)) out.push(`${at}: missing ${r}`)
      for (const k of Object.keys(value)) if (k in props) out.push(...validate(props[k], value[k], `${at}.${k}`))
      return out
    }
    case 'string':
      if (typeof value !== 'string') return [`${at}: not a string`]
      return [...(value.length > schema.maxLength ? [`${at}: longer than ${schema.maxLength}`] : []), ...(schema.enum && !schema.enum.includes(value) ? [`${at}: not in enum`] : [])]
    case 'number':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value) || (schema.type === 'integer' && !Number.isInteger(value))) return [`${at}: not a ${schema.type}`]
      return [...(value < (schema.minimum ?? -Infinity) ? [`${at}: below minimum`] : []), ...(value > (schema.maximum ?? Infinity) ? [`${at}: above maximum`] : [])]
    case 'boolean':
      return typeof value === 'boolean' ? [] : [`${at}: not a boolean`]
    case 'array':
      if (!Array.isArray(value)) return [`${at}: not an array`]
      return [...(value.length > schema.maxItems ? [`${at}: more than ${schema.maxItems} items`] : []), ...value.flatMap((v, i) => validate(schema.items, v, `${at}[${i}]`))]
    default:
      return [`${at}: unknown type`]
  }
}

// One input per action, reused to prove the input schemas accept what the tests send.
const INPUTS = {
  search_catalog: { query: 'sensor', category: 'environment_sensor' },
  get_component: { id: 'dht22' },
  get_design: {},
  check_design: {},
  get_firmware: { path: 'weather/weather.ino' },
  new_design: { name: 'Lamp', prompt: 'A desk lamp', budget_usd: 50, requirements: ['Warm light'] },
  add_part: { id: 'led1', name: 'Status LED', catalog_id: 'resistor-220' },
  add_custom_part: { id: 'case', name: 'Case', shape: 'box', size_mm: [80, 50, 30], color: '#112233' },
  remove_part: { id: 'led1' },
  connect: { from_part: 'a', from_pin: 'GPIO4', to_part: 'b', to_pin: 'DATA', color: '#00ff00' },
  disconnect: { from_part: 'a', from_pin: 'GPIO4', to_part: 'b', to_pin: 'DATA' },
  write_firmware: { path: 'a/b.ino', content: 'void setup() {}', append: true },
  add_step: { title: 'Place it', details: 'Press firmly.', parts: ['a'] },
}

test('panel.json has only the allowed top-level fields and no network-ish permissions', () => {
  assert.deepEqual(
    Object.keys(manifest).sort(),
    ['agent', 'author', 'category', 'color', 'contributes', 'description', 'icon', 'id', 'name', 'permissions', 'schema', 'sdk', 'version'],
  )
  assert.deepEqual(manifest.permissions, ['agent'])
  assert.equal(manifest.id, 'oswi')
  assert.equal(manifest.sdk, 8)
  assert.ok(manifest.agent.summary.length <= 200 && !/[\n\r]/.test(manifest.agent.summary))
  assert.deepEqual(Object.keys(manifest.agent).sort(), ['actions', 'summary'])
})

test('manifest actions match ACTIONS in name, kind and order', () => {
  assert.deepEqual(manifest.agent.actions.map((a) => [a.name, a.kind]), ACTIONS.map((a) => [a.name, a.kind]))
  assert.equal(new Set(manifest.agent.actions.map((a) => a.name)).size, manifest.agent.actions.length)
})

test('manifest actions only use the allowed fields, names and description lengths', () => {
  for (const a of manifest.agent.actions) {
    assert.deepEqual(Object.keys(a).filter((k) => !['name', 'description', 'kind', 'input', 'output'].includes(k)), [], a.name)
    assert.match(a.name, /^[a-z][a-z0-9_]{0,39}$/)
    assert.ok(a.description.length >= 1 && a.description.length <= 300, `${a.name} description length ${a.description.length}`)
    assert.ok(!/[\n\r\t]/.test(a.description))
    assert.equal('output' in a, a.kind === 'read', `${a.name} output presence`)
    assert.equal(a.input.type, 'object')
    assert.deepEqual(schemaProblems(a.input, `${a.name}.input`), [])
    if (a.output) {
      assert.equal(a.output.type, 'object')
      assert.deepEqual(schemaProblems(a.output, `${a.name}.output`), [])
    }
  }
  assert.ok(manifest.agent.actions.length <= 16)
})

test('write action descriptions say that the caller chooses ids', () => {
  for (const name of ['add_part', 'add_custom_part']) {
    assert.match(manifest.agent.actions.find((a) => a.name === name).description, /id/i)
  }
})

test('input schemas accept the inputs used by the tests', () => {
  for (const a of manifest.agent.actions) assert.deepEqual(validate(a.input, INPUTS[a.name], a.name), [], a.name)
})

test('input schemas reject out-of-range values', () => {
  const input = (name) => manifest.agent.actions.find((a) => a.name === name).input
  assert.notDeepEqual(validate(input('new_design'), { name: 'x'.repeat(81) }), [])
  assert.notDeepEqual(validate(input('new_design'), { name: 'A', budget_usd: -1 }), [])
  assert.notDeepEqual(validate(input('add_custom_part'), { id: 'c', name: 'C', shape: 'sphere', size_mm: [1, 1, 1] }), [])
  assert.notDeepEqual(validate(input('add_custom_part'), { id: 'c', name: 'C', shape: 'box', size_mm: [0, 1, 1] }), [])
  assert.notDeepEqual(validate(input('add_step'), { title: 'T', parts: Array.from({ length: 13 }, () => 'a') }), [])
  assert.notDeepEqual(validate(input('get_design'), { extra: 1 }), [])
})

test('read results on the sample state validate against their output schemas', () => {
  const state = sampleState(catalog)
  for (const a of manifest.agent.actions.filter((x) => x.kind === 'read')) {
    const inputs = {
      ...INPUTS,
      get_component: { id: 'esp32-c3-mini' },
      get_firmware: { path: state.design.graph.firmware[0].path },
      search_catalog: { query: 'e' },
    }
    const result = act(state, a.name, inputs[a.name]).result
    assert.deepEqual(validate(a.output, result, a.name), [], a.name)
    assert.ok(JSON.stringify(result).length < 65536, `${a.name} answer size`)
  }
})

test('read results also validate for empty state, not-found lookups and a broken design', () => {
  const broken = add(add(withDesign([]), 'dht', 'dht22'), 'mcu', 'esp32-c3-mini')
  const cases = [
    ['get_design', {}, emptyState()],
    ['check_design', {}, emptyState()],
    ['check_design', {}, broken],
    ['get_component', { id: 'nope' }, emptyState()],
    ['get_firmware', { path: 'nope' }, emptyState()],
    ['search_catalog', { query: 'zzzz' }, emptyState()],
    ['search_catalog', { query: '' }, emptyState()],
    ['get_component', { id: 'raspberry-pi-5' }, emptyState()],
  ]
  for (const [name, input, state] of cases) {
    const action = manifest.agent.actions.find((a) => a.name === name)
    assert.deepEqual(validate(action.output, act(state, name, input).result, name), [], name)
  }
})

test('optional read fields are in properties but not required, and the descriptions say missing means unknown', () => {
  const output = (name) => manifest.agent.actions.find((a) => a.name === name).output
  const optional = {
    search_catalog: [output('search_catalog').properties.items.items, ['price_low', 'price_high']],
    get_component: [output('get_component'), ['supply_current_ma']],
    get_component_pins: [output('get_component').properties.pins.items, ['voltage', 'max_voltage']],
  }
  for (const [schema, keys] of Object.values(optional)) {
    for (const k of keys) {
      assert.ok(k in schema.properties, `${k} stays in properties`)
      assert.ok(!(schema.required ?? []).includes(k), `${k} is optional`)
    }
  }
  for (const name of ['search_catalog', 'get_component', 'get_design']) {
    assert.match(manifest.agent.actions.find((a) => a.name === name).description, /unknown/i, name)
  }
  assert.deepEqual(output('get_design').properties.unpriced, { type: 'string', maxLength: 2000 })
  assert.ok(output('get_design').required.includes('unpriced'))
  assert.ok(output('get_design').required.includes('cost_low') && output('get_design').required.includes('cost_high'))
})

test('emptyResult is a failed write for writes and a schema-valid empty answer for every read', () => {
  for (const a of manifest.agent.actions) {
    const result = emptyResult(a.name)
    if (a.kind === 'write') assert.deepEqual(result, { ok: false, error: 'failed' }, a.name)
    else assert.deepEqual(validate(a.output, result, a.name), [], a.name)
  }
  assert.deepEqual(emptyResult('launch_rocket'), { ok: false, error: 'failed' })
  assert.deepEqual(emptyResult('search_catalog'), { items: [] })
  assert.deepEqual(emptyResult('get_component').found, false)
  const check = emptyResult('check_design')
  assert.equal(check.ok, false)
  assert.equal(check.findings[0].severity, 'error')
  assert.match(check.findings[0].message, /El panel no pudo/)
  assert.equal(emptyResult('get_firmware').found, false)
  assert.notEqual(emptyResult('check_design'), emptyResult('check_design'), 'a fresh object each time')
})

test('a full write sequence succeeds with the documented inputs', () => {
  let state = sampleState(catalog)
  const sequence = [
    ['new_design', INPUTS.new_design],
    ['add_part', { id: 'a', name: 'A', catalog_id: 'esp32-c3-mini' }],
    ['add_part', { id: 'b', name: 'B', catalog_id: 'dht22' }],
    ['connect', INPUTS.connect],
    ['write_firmware', INPUTS.write_firmware],
    ['add_step', INPUTS.add_step],
    ['disconnect', INPUTS.disconnect],
    ['add_custom_part', INPUTS.add_custom_part],
    ['remove_part', { id: 'a' }],
  ]
  for (const [name, input] of sequence) {
    const r = act(state, name, input)
    assert.deepEqual(r.result, { ok: true }, name)
    state = r.state
  }
})
