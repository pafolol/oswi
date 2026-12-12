// OSWI design logic for the Deska panel: pure functions, no DOM, no Deska, no fetch.
// Imported by the panel page (browser) and by the tests (Node).

export const STORAGE_KEY = 'state'

const LIMITS = { log: 60, parts: 60, wires: 200, files: 20, steps: 40, fileChars: 60000, requirements: 12, results: 12 }
const PART_ID = /^[a-z][a-z0-9_]{0,23}$/
const COLOR = /^#[0-9a-fA-F]{6}$/
const CUSTOM_PIN = /^[A-Za-z0-9_+-]{1,24}$/

export const ACTIONS = [
  { name: 'search_catalog', kind: 'read', role: 'economist' },
  { name: 'get_component', kind: 'read', role: 'electronics' },
  { name: 'get_design', kind: 'read', role: 'chief' },
  { name: 'check_design', kind: 'read', role: 'quality' },
  { name: 'get_firmware', kind: 'read', role: 'firmware' },
  { name: 'new_design', kind: 'write', role: 'chief' },
  { name: 'add_part', kind: 'write', role: 'electronics' },
  { name: 'add_custom_part', kind: 'write', role: 'mechanical' },
  { name: 'remove_part', kind: 'write', role: 'electronics' },
  { name: 'connect', kind: 'write', role: 'electronics' },
  { name: 'disconnect', kind: 'write', role: 'electronics' },
  { name: 'write_firmware', kind: 'write', role: 'firmware' },
  { name: 'add_step', kind: 'write', role: 'chief' },
]

// ------------------------------------------------------------------ small helpers

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const cut = (s, n) => String(s ?? '').slice(0, n)
const round2 = (n) => Math.round(n * 100) / 100
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const same = (a, b) => norm(a) === norm(b)
const uniq = (list) => [...new Set(list)]

class Failure extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}
const fail = (code) => {
  throw new Failure(code)
}

// Required text: trimmed, with a length range. Optional ones pass `required = false`.
const text = (v, max, required = true) => {
  if (v === undefined && !required) return ''
  if (typeof v !== 'string') return fail('invalid')
  const t = v.trim()
  return t.length > max || (required && !t) ? fail('invalid') : t
}
const color = (v, fallback) => (v === undefined ? fallback : typeof v === 'string' && COLOR.test(v) ? v : fail('invalid'))
const partId = (v) => (typeof v === 'string' && PART_ID.test(v) ? v : fail('invalid'))

const catalogIndex = new WeakMap()
const lookup = (catalog, id) => {
  if (!catalogIndex.has(catalog)) catalogIndex.set(catalog, new Map(catalog.components.map((c) => [c.id, c])))
  return catalogIndex.get(catalog).get(id) ?? null
}

export function componentOf(part, catalog) {
  return part?.catalog_id ? lookup(catalog, part.catalog_id) : null
}

const pinOf = (comp, name) => comp?.pins.find((p) => p.name === name) ?? comp?.pins.find((p) => same(p.name, name)) ?? null

// ------------------------------------------------------------------ state

export function emptyState() {
  return {
    design: {
      format: 'oswi.design',
      version: 1,
      name: '',
      prompt: '',
      graph: { requirements: [], assumptions: [], parts: [], wires: [], firmware: [] },
      guide: [],
    },
    budget: null,
    log: [],
  }
}

export function toSharedDesign(state) {
  return structuredClone(state.design)
}

export function cost(state, catalog) {
  let low = 0
  let high = 0
  const unpriced = []
  for (const part of state.design.graph.parts) {
    const comp = componentOf(part, catalog)
    if (!comp) continue
    if (comp.price) {
      low += comp.price.low
      high += comp.price.high
    } else unpriced.push(part.id)
  }
  return { low: round2(low), high: round2(high), unpriced }
}

// ------------------------------------------------------------------ writes
// Each write mutates the draft it is given (a clone) and returns the Spanish log sentence, or throws a Failure.

const findPart = (draft, id) => draft.design.graph.parts.find((p) => p.id === id)
const nodeName = (draft, end) => `${findPart(draft, end.part)?.name ?? end.part}.${end.pin}`
const sameEnd = (a, b) => a.part === b.part && same(a.pin, b.pin)
const sameWire = (w, a, b) => (sameEnd(w.from, a) && sameEnd(w.to, b)) || (sameEnd(w.from, b) && sameEnd(w.to, a))

function addPartTo(draft, part) {
  const { parts } = draft.design.graph
  if (parts.length >= LIMITS.parts || parts.some((p) => p.id === part.id)) fail('conflict')
  parts.push({ catalog_id: null, custom: null, position: [0, 0, 0], rotation: [0, 0, 0], ...part })
  return `Agregó ${part.name}`
}

// Reads { <prefix>_part, <prefix>_pin } from the input into a wire end; catalog pins are matched ignoring case.
function wireEnd(draft, catalog, input, prefix) {
  const id = text(input[`${prefix}_part`], 24)
  const pin = text(input[`${prefix}_pin`], 40)
  const part = findPart(draft, id)
  if (!part) return fail('not_found')
  const comp = componentOf(part, catalog)
  // Custom parts have no pin list (an enclosure has none, a battery holder might), so only the spelling is checked.
  if (!comp) return CUSTOM_PIN.test(pin) ? { part: id, pin } : fail('invalid')
  const def = pinOf(comp, pin)
  return def ? { part: id, pin: def.name } : fail('invalid')
}

const WRITES = {
  new_design(draft, _catalog, input) {
    const name = text(input.name, 80)
    const prompt = text(input.prompt, 500, false)
    const budget = input.budget_usd
    if (budget !== undefined && !(typeof budget === 'number' && Number.isFinite(budget) && budget >= 0 && budget <= 100000)) fail('invalid')
    const reqs = input.requirements ?? []
    if (!Array.isArray(reqs) || reqs.length > LIMITS.requirements) fail('invalid')
    const requirements = reqs.map((r, i) => ({ id: `r${i + 1}`, text: text(r, 200) }))
    Object.assign(draft, emptyState(), { budget: budget ?? null })
    Object.assign(draft.design, { name, prompt })
    draft.design.graph.requirements = requirements
    return `Empezó el diseño ${name}`
  },

  add_part(draft, catalog, input) {
    const id = partId(input.id)
    const name = text(input.name, 60)
    if (typeof input.catalog_id !== 'string' || !lookup(catalog, input.catalog_id)) fail(typeof input.catalog_id === 'string' ? 'not_found' : 'invalid')
    return addPartTo(draft, { id, name, catalog_id: input.catalog_id })
  },

  add_custom_part(draft, _catalog, input) {
    const id = partId(input.id)
    const name = text(input.name, 60)
    if (input.shape !== 'box' && input.shape !== 'cylinder') fail('invalid')
    const size = input.size_mm
    if (!Array.isArray(size) || size.length !== 3 || !size.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 2000)) fail('invalid')
    const custom = { shape: input.shape, size: [...size], color: color(input.color, '#9ca3af') }
    return addPartTo(draft, { id, name, custom })
  },

  remove_part(draft, _catalog, input) {
    const id = text(input.id, 24)
    const { graph } = draft.design
    const part = findPart(draft, id)
    if (!part) fail('not_found')
    graph.parts = graph.parts.filter((p) => p !== part)
    graph.wires = graph.wires.filter((w) => w.from.part !== id && w.to.part !== id)
    for (const step of draft.design.guide) step.parts = step.parts.filter((p) => p !== id)
    return `Quitó ${part.name}`
  },

  connect(draft, catalog, input) {
    const from = wireEnd(draft, catalog, input, 'from')
    const to = wireEnd(draft, catalog, input, 'to')
    const kinds = [from, to].map((e) => pinOf(componentOf(findPart(draft, e.part), catalog), e.pin)?.kind)
    const fallback = kinds.includes('ground') ? '#1f2937' : kinds.some((k) => k === 'power_in' || k === 'power_out') ? '#ef4444' : '#3b82f6'
    const wireColor = color(input.color, fallback)
    if (sameEnd(from, to)) fail('invalid')
    const { wires } = draft.design.graph
    if (wires.some((w) => sameWire(w, from, to)) || wires.length >= LIMITS.wires) fail('conflict')
    const next = Math.max(0, ...wires.map((w) => Number(/^w(\d+)$/.exec(w.id)?.[1] ?? 0))) + 1
    wires.push({ id: `w${next}`, from, to, color: wireColor })
    return `Conectó ${nodeName(draft, from)} → ${nodeName(draft, to)}`
  },

  disconnect(draft, _catalog, input) {
    const end = (prefix) => ({ part: text(input[`${prefix}_part`], 24), pin: text(input[`${prefix}_pin`], 40) })
    const from = end('from')
    const to = end('to')
    const { graph } = draft.design
    const wire = graph.wires.find((w) => sameWire(w, from, to))
    if (!wire) fail('not_found')
    graph.wires = graph.wires.filter((w) => w !== wire)
    return `Desconectó ${nodeName(draft, wire.from)} → ${nodeName(draft, wire.to)}`
  },

  write_firmware(draft, _catalog, input) {
    const { path, content } = input
    // Relative, forward slashes, no empty segments, no hidden or dot segments (which also rules out `..`).
    const clean = typeof path === 'string' && path.trim() !== '' && path.length <= 120 && !/[\u0000-\u001f\\:]/.test(path) && path.split('/').every((s) => s !== '' && !s.startsWith('.'))
    if (!clean || typeof content !== 'string' || content.length > 4000) fail('invalid')
    const { firmware } = draft.design.graph
    const file = firmware.find((f) => f.path === path)
    const append = input.append === true && file
    const merged = append ? file.content + content : content
    if (merged.length > LIMITS.fileChars || (!file && firmware.length >= LIMITS.files)) fail('conflict')
    if (file) file.content = merged
    else firmware.push({ path, content })
    return append ? `Siguió escribiendo ${path}` : `Escribió ${path}`
  },

  add_step(draft, _catalog, input) {
    const title = text(input.title, 80)
    const details = text(input.details, 600, false)
    const parts = input.parts ?? []
    if (!Array.isArray(parts) || parts.length > 12 || !parts.every((p) => typeof p === 'string')) fail('invalid')
    if (!parts.every((p) => findPart(draft, p))) fail('not_found')
    if (draft.design.guide.length >= LIMITS.steps) fail('conflict')
    draft.design.guide.push({ title, details, parts: [...parts] })
    return `Agregó el paso: ${title}`
  },
}

// ------------------------------------------------------------------ reads

const READS = {
  search_catalog(_state, catalog, input) {
    const tokens = norm(cut(typeof input.query === 'string' ? input.query : '', 80)).split(/\s+/).filter(Boolean)
    const category = typeof input.category === 'string' ? norm(cut(input.category, 40)) : ''
    const hits = catalog.components
      .filter((c) => !category || norm(c.category) === category)
      .map((c) => {
        const text = norm(`${c.id} ${c.name} ${c.category} ${c.description} ${c.keywords}`)
        const title = norm(`${c.id} ${c.name}`)
        return { c, match: tokens.every((t) => text.includes(t)), rank: tokens.every((t) => title.includes(t)) ? 0 : 1 }
      })
      .filter((h) => h.match)
      .sort((a, b) => a.rank - b.rank) // stable: catalog order inside each rank
      .slice(0, LIMITS.results)
    return {
      items: hits.map(({ c }) => ({
        id: cut(c.id, 40),
        name: cut(c.name, 120),
        category: cut(c.category, 40),
        description: cut(c.description, 300),
        // Unknown prices are left out, never 0: an agent would read 0 as "free".
        ...(c.price && { price_low: c.price.low, price_high: c.price.high }),
        // Deska schemas allow 4 levels, so the pin names travel as one comma-separated string.
        pins: cut(c.pins.map((p) => p.name).join(', '), 800),
      })),
    }
  },

  get_component(_state, catalog, input) {
    const c = typeof input.id === 'string' ? lookup(catalog, input.id) : null
    if (!c) return { found: false, id: '', name: '', category: '', description: '', pins: [] }
    return {
      found: true,
      id: cut(c.id, 40),
      name: cut(c.name, 120),
      category: cut(c.category, 40),
      description: cut(c.description, 300),
      ...(c.supply_current_ma != null && { supply_current_ma: c.supply_current_ma }),
      pins: c.pins.slice(0, 100).map((p) => ({
        name: cut(p.name, 40),
        kind: cut(p.kind, 20),
        ...(p.voltage != null && { voltage: p.voltage }),
        ...(p.max_voltage != null && { max_voltage: p.max_voltage }),
        required: p.required === true,
      })),
    }
  },

  get_design(state, catalog) {
    const { design, budget } = state
    const { graph } = design
    const total = cost(state, catalog)
    const end = (e) => cut(`${e.part}.${e.pin}`, 100)
    return {
      name: cut(design.name, 80),
      prompt: cut(design.prompt, 500),
      budget_usd: budget ?? 0,
      cost_low: total.low,
      cost_high: total.high,
      unpriced: cut(total.unpriced.join(', '), 2000),
      requirements: graph.requirements.slice(0, 12).map((r) => cut(r.text, 200)),
      parts: graph.parts.slice(0, 60).map((p) => ({ id: cut(p.id, 24), name: cut(p.name, 60), catalog_id: cut(p.catalog_id, 40) })),
      wires: graph.wires.slice(0, 100).map((w) => ({ id: cut(w.id, 12), from: end(w.from), to: end(w.to) })),
      firmware: graph.firmware.slice(0, 20).map((f) => ({ path: cut(f.path, 120), chars: f.content.length })),
      guide: design.guide.slice(0, 40).map((g) => ({ title: cut(g.title, 80) })),
    }
  },

  check_design(state, catalog) {
    const findings = checkDesign(state, catalog)
    return {
      ok: !findings.some((f) => f.severity === 'error'),
      findings: findings.slice(0, 50).map((f) => ({
        severity: f.severity,
        message: cut(f.message, 300),
        suggestion: cut(f.suggestion, 300),
        // Same 4-level limit as search_catalog: part ids travel comma-separated.
        parts: cut(f.parts.join(', '), 400),
      })),
    }
  },

  get_firmware(state, _catalog, input) {
    const file = state.design.graph.firmware.find((f) => f.path === input.path)
    return { found: Boolean(file), content: cut(file?.content, 4000) }
  },
}

// What an action answers when the panel could not even load its state: always valid for the action's output schema,
// so Deska accepts the answer instead of leaving the agent waiting. Reads say what happened in their own text fields.
const UNAVAILABLE = 'El panel no pudo cargar el diseño.'
const EMPTY_READS = {
  search_catalog: () => ({ items: [] }),
  get_component: () => ({ found: false, id: '', name: '', category: '', description: '', pins: [] }),
  get_design: () => ({
    name: '', prompt: UNAVAILABLE, budget_usd: 0, cost_low: 0, cost_high: 0, unpriced: '',
    requirements: [], parts: [], wires: [], firmware: [], guide: [],
  }),
  check_design: () => ({
    ok: false,
    findings: [{ severity: 'error', message: `${UNAVAILABLE} No se pudo revisar nada.`, suggestion: 'Vuelve a intentarlo en unos segundos; si sigue fallando, abre el panel de OSWI en Deska.', parts: '' }],
  }),
  get_firmware: () => ({ found: false, content: '' }),
}

export function emptyResult(action) {
  return EMPTY_READS[action]?.() ?? { ok: false, error: 'failed' }
}

export function applyAction(state, catalog, action, input, now = new Date()) {
  const def = ACTIONS.find((a) => a.name === action)
  if (!def) return { state, result: { ok: false, error: 'invalid' } }
  if (def.kind === 'read') return { state, result: READS[action](state, catalog, isObj(input) ? input : {}) }
  try {
    if (!isObj(input)) fail('invalid')
    const draft = structuredClone(state)
    const sentence = WRITES[action](draft, catalog, input)
    draft.log = [...draft.log, { at: now.toISOString(), role: def.role, text: sentence }].slice(-LIMITS.log)
    return { state: draft, result: { ok: true } }
  } catch (error) {
    return { state, result: { ok: false, error: error instanceof Failure ? error.code : 'failed' } }
  }
}

// ------------------------------------------------------------------ checks
// Wires join pins into nets (union-find); every rule reads those nets plus the catalog pin kinds.

function buildNets(state, catalog) {
  const { parts, wires } = state.design.graph
  const byId = new Map(parts.map((p) => [p.id, p]))
  const parent = new Map()
  const find = (k) => {
    if (!parent.has(k)) parent.set(k, k)
    return parent.get(k) === k ? k : (parent.set(k, find(parent.get(k))), parent.get(k))
  }
  const key = (e) => `${e.part}\u0000${e.pin}`
  for (const w of wires) parent.set(find(key(w.from)), find(key(w.to)))
  const nets = new Map() // root -> [{ part, pin, def }]
  const seen = new Set()
  for (const w of wires) {
    for (const e of [w.from, w.to]) {
      if (seen.has(key(e))) continue
      seen.add(key(e))
      const def = pinOf(componentOf(byId.get(e.part), catalog), e.pin)
      const root = find(key(e))
      nets.set(root, [...(nets.get(root) ?? []), { part: e.part, pin: e.pin, def }])
    }
  }
  const netOf = (partId, pin) => nets.get(find(key({ part: partId, pin }))) ?? []
  return { nets: [...nets.values()], netOf, wired: (id) => wires.some((w) => w.from.part === id || w.to.part === id) }
}

const volts = (v) => `${v} V`
const joined = (ids, names) => ids.map((id) => names.get(id) ?? id).join(', ')

export function checkDesign(state, catalog) {
  const { parts, firmware } = state.design.graph
  const findings = []
  const add = (rule, severity, message, suggestion, ids = []) => findings.push({ rule, severity, message, suggestion, parts: uniq(ids) })
  const names = new Map(parts.map((p) => [p.id, p.name]))
  const label = (m) => `${names.get(m.part) ?? m.part}.${m.pin}`
  const comps = parts.map((p) => ({ part: p, comp: componentOf(p, catalog) })).filter((x) => x.comp)
  const { nets, netOf, wired } = buildNets(state, catalog)
  const hasKind = (comp, kind) => comp.pins.some((p) => p.kind === kind)
  const sources = new Set(comps.filter((x) => hasKind(x.comp, 'power_out')).map((x) => x.part.id))

  if (parts.length === 0) add('empty', 'info', 'El diseño todavía no tiene piezas.', 'Busca piezas en el catálogo y agrégalas para empezar.')

  for (const { part, comp } of comps) {
    // 2. unpowered: a power input must share a net with a power output (a microcontroller board has its own USB supply).
    // ponytail: any one power_in per part counts; per-rail checks (motor vs logic supply) if a catalog part needs them.
    const powerIns = comp.pins.filter((p) => p.kind === 'power_in')
    const selfPowered = comp.category === 'microcontroller' && sources.has(part.id)
    if (powerIns.length && !selfPowered && !powerIns.some((p) => netOf(part.id, p.name).some((m) => m.def?.kind === 'power_out'))) {
      add('unpowered', 'error', `${part.name} no recibe alimentación.`, 'Conecta su pin de alimentación a una salida de voltaje, por ejemplo la salida de 3.3 V de la placa o una batería.', [part.id])
    }
    // 3. no_ground: the part's ground must reach the ground of a part that supplies power.
    const grounds = comp.pins.filter((p) => p.kind === 'ground')
    if (grounds.length && !sources.has(part.id) && !grounds.some((g) => netOf(part.id, g.name).some((m) => m.def?.kind === 'ground' && sources.has(m.part)))) {
      add('no_ground', 'error', `${part.name} no está conectado a tierra.`, 'Une su pin GND con el GND de la placa o de la fuente de energía.', [part.id])
    }
    // 6. required_pin (a part with no wires at all is reported once, by floating_part).
    const missing = comp.pins.filter((p) => p.required && !netOf(part.id, p.name).length)
    if (missing.length && wired(part.id)) {
      add('required_pin', 'warning', `A ${part.name} le faltan conexiones obligatorias: ${missing.map((p) => p.name).join(', ')}.`, 'Conecta esos pines para que la pieza funcione.', [part.id])
    }
    // 7. floating_part
    if (comp.pins.length && !wired(part.id)) {
      add('floating_part', 'warning', `${part.name} no tiene ningún cable.`, 'Conecta sus pines con el resto del circuito o quítala del diseño.', [part.id])
    }
  }

  for (const net of nets) {
    // 4. overvoltage: a supply above what another pin tolerates, or far from what a power input expects.
    for (const out of net.filter((m) => m.def?.kind === 'power_out' && m.def.voltage != null)) {
      const v = out.def.voltage
      for (const pin of net) {
        const d = pin.def
        if (!d || pin === out || d.kind === 'power_out') continue
        const max = d.max_voltage
        const nominal = d.kind === 'power_in' ? d.voltage : null
        const ids = [out.part, pin.part]
        if (max != null && v > max) {
          add('overvoltage', 'error', `${label(out)} entrega ${volts(v)}, pero ${label(pin)} aguanta como máximo ${volts(max)}.`, 'Baja la tensión con un regulador o usa otra salida de voltaje menor antes de conectarlo.', ids)
        } else if (nominal != null && max == null && Math.abs(v - nominal) > nominal * 0.1) {
          add('overvoltage', 'error', `${label(out)} entrega ${volts(v)}, pero ${label(pin)} espera unos ${volts(nominal)}.`, 'Usa una fuente o un regulador del voltaje que pide esa pieza.', ids)
        } else if (nominal != null && max != null && v < nominal * 0.6) {
          add('overvoltage', 'error', `${label(out)} entrega solo ${volts(v)}, pero ${label(pin)} necesita unos ${volts(nominal)}.`, 'Usa una fuente o un elevador de voltaje que llegue a lo que pide esa pieza.', ids)
        }
      }
    }
    // 5. outputs_shorted: outputs fighting each other on one net.
    const supplies = net.filter((m) => m.def?.kind === 'power_out' && m.def.voltage != null)
    if (supplies.some((m) => Math.abs(m.def.voltage - supplies[0].def.voltage) > 0.05)) {
      add('outputs_shorted', 'error', `Hay salidas de voltaje distinto unidas: ${supplies.map(label).join(', ')}.`, 'Separa esos cables: dos fuentes de distinto voltaje unidas pueden quemar las piezas.', supplies.map((m) => m.part))
    }
    const drivers = net.filter((m) => m.def?.kind === 'digital_out' || m.def?.kind === 'motor_out')
    if (drivers.length > 1) {
      add('outputs_shorted', 'error', `Hay salidas digitales unidas entre sí: ${drivers.map(label).join(', ')}.`, 'Conecta cada salida a una entrada distinta; dos salidas juntas pueden dañarse.', drivers.map((m) => m.part))
    }
    // 5b. short_circuit: a supply output joined to a ground.
    // ponytail: batteries wired in series (one's ground on another's power_out) are flagged too; OSWI's Rust checker exempts them.
    const source = net.find((m) => m.def?.kind === 'power_out')
    const ground = net.find((m) => m.def?.kind === 'ground')
    if (source && ground) {
      add('short_circuit', 'error', `${label(source)} está conectado a tierra a través de ${label(ground)}. Esto causa un cortocircuito en la fuente.`, 'Quita el cable que une la alimentación con la tierra.', [source.part, ground.part])
    }
  }

  // 8. no_firmware
  const mcus = comps.filter((x) => x.comp.category === 'microcontroller')
  if (mcus.length && firmware.length === 0) {
    add('no_firmware', 'warning', `${joined(mcus.map((x) => x.part.id), names)} no tiene programa.`, 'Pídele al equipo de firmware que escriba el programa de la placa.', mcus.map((x) => x.part.id))
  }
  // 9. over_budget
  const total = cost(state, catalog)
  if (state.budget != null && total.low > state.budget) {
    add('over_budget', 'warning', `El costo mínimo estimado (${total.low} USD) supera el presupuesto de ${state.budget} USD.`, 'Cambia alguna pieza por una más barata o sube el presupuesto.')
  }
  // 10. no_guide
  if (parts.length && state.design.guide.length === 0) {
    add('no_guide', 'info', 'Todavía no hay pasos de armado.', 'Agrega una guía paso a paso para quien vaya a construirlo.')
  }

  const order = { error: 0, warning: 1, info: 2 }
  return findings.sort((a, b) => order[a.severity] - order[b.severity])
}

// ------------------------------------------------------------------ sample

// A desk weather station built through the real actions, so it is check-clean by construction.
export function sampleState(catalog) {
  const at = new Date()
  let state = emptyState()
  const run = (action, input) => {
    const r = applyAction(state, catalog, action, input, at)
    if (!r.result.ok) throw new Error(`sampleState: ${action} failed (${r.result.error}) ${JSON.stringify(input)}`)
    state = r.state
  }
  run('new_design', {
    name: 'Estación de clima de escritorio',
    prompt: 'Una estación pequeña que mide temperatura y humedad y las muestra en una pantalla OLED.',
    budget_usd: 30,
    requirements: ['Mide temperatura y humedad cada 2 segundos', 'Muestra los valores en una pantalla OLED', 'Funciona con la alimentación USB de la placa'],
  })
  run('add_part', { id: 'mcu', name: 'ESP32-C3', catalog_id: 'esp32-c3-mini' })
  run('add_part', { id: 'dht', name: 'Sensor DHT22', catalog_id: 'dht22' })
  run('add_part', { id: 'oled', name: 'Pantalla OLED', catalog_id: 'ssd1306-oled' })
  run('add_part', { id: 'pullup', name: 'Resistencia pull-up', catalog_id: 'resistor-2k' })
  for (const [a, b] of [
    [['mcu', '3V3'], ['dht', 'VDD']],
    [['mcu', 'GND'], ['dht', 'GND']],
    [['mcu', 'GPIO4'], ['dht', 'DATA']],
    [['pullup', '1'], ['mcu', '3V3']],
    [['pullup', '2'], ['dht', 'DATA']],
    [['mcu', '3V3'], ['oled', 'VCC']],
    [['mcu', 'GND2'], ['oled', 'GND']],
    [['mcu', 'GPIO8'], ['oled', 'SDA']],
    [['mcu', 'GPIO9'], ['oled', 'SCL']],
  ]) run('connect', { from_part: a[0], from_pin: a[1], to_part: b[0], to_pin: b[1] })
  run('write_firmware', {
    path: 'weather/weather.ino',
    content: `#include <Wire.h>
#include <DHT.h>
#include <Adafruit_SSD1306.h>

DHT dht(4, DHT22);                       // DHT22 data line on GPIO4
Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Wire.begin(8, 9);                      // SDA = GPIO8, SCL = GPIO9
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  display.clearDisplay();
  display.setTextSize(2);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 8);
  display.printf("%.1f C\\n%.0f %%", t, h);
  display.display();
  delay(2000);                           // the DHT22 reads at most every 2 s
}
`,
  })
  run('add_step', { title: 'Prepara la placa', details: 'Pon la placa ESP32-C3 sobre la protoboard y conéctala por USB solo cuando termines el cableado.', parts: ['mcu'] })
  run('add_step', { title: 'Conecta el sensor', details: 'VDD a 3V3, GND a GND y DATA a GPIO4. Pon la resistencia entre DATA y 3V3.', parts: ['dht', 'pullup'] })
  run('add_step', { title: 'Conecta la pantalla', details: 'VCC a 3V3, GND a GND, SDA a GPIO8 y SCL a GPIO9.', parts: ['oled'] })
  run('add_step', { title: 'Sube el programa', details: 'Abre weather.ino en el IDE de Arduino, elige la placa ESP32C3 Dev Module y súbelo.', parts: ['mcu'] })
  run('add_step', { title: 'Pruébalo', details: 'La pantalla debe mostrar la temperatura y la humedad y actualizarse cada 2 segundos.', parts: ['oled', 'dht'] })
  return state
}
