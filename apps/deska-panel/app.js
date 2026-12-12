// OSWI inside Deska. One page; every tab is rebuilt from `state` on each change.
// All design logic lives in design.js: people and agents go through the same applyAction().
import {
  STORAGE_KEY, emptyState, emptyResult, sampleState, ACTIONS, applyAction,
  checkDesign, cost, componentOf, toSharedDesign,
} from './design.js'

const deska = window.deska

const ROLES = {
  chief: { name: 'Arquitecto', color: '#7a5af8' },
  electronics: { name: 'Electrónica', color: '#f0505f' },
  mechanical: { name: 'Mecánica', color: '#e99700' },
  firmware: { name: 'Firmware', color: '#2478f0' },
  quality: { name: 'Calidad', color: '#0ca678' },
  economist: { name: 'Compras', color: '#d6428f' },
}
const TEAM = Object.keys(ROLES)
const EXAMPLE_PROMPT = 'Usa el panel de OSWI para diseñar una estación meteorológica de escritorio de menos de 30 USD: busca en el catálogo, agrega las piezas, conéctalas, escribe el firmware, agrega los pasos de montaje y ejecuta check_design hasta que no quede nada por corregir.'
const KIND_LABEL = {
  power_out: 'Sale energía', power_in: 'Entra energía', ground: 'Tierra',
  digital_in: 'Entrada digital', digital_out: 'Salida digital', digital_io: 'Digital',
  analog_in: 'Entrada analógica', passive: 'Pasivo', motor_out: 'Sale a motor', motor_terminal: 'Borne de motor',
}
const ERRORS = {
  not_found: 'Ya no existe: parece que cambió mientras lo mirabas.',
  conflict: 'Eso ya existe o no cabe en el diseño.',
  invalid: 'Ese cambio no es válido.',
  failed: 'No se pudo hacer ese cambio.',
}
const SEVERITY = {
  error: { title: 'Errores', icon: 'x', label: 'Error' },
  warning: { title: 'Por revisar', icon: 'alert', label: 'Aviso' },
  info: { title: 'Notas', icon: 'info', label: 'Nota' },
}

let state = null
let catalog = null
let place = 'panel'
let tab = 'team'
let openPart = null
let confirming = null
let file = null
let exporting = false
let derived = { findings: [], cost: { low: 0, high: 0, unpriced: [] } }
let acted = { role: null, until: 0 }
let queue = Promise.resolve()
let loaded
let toastTimer
let lastTitle = null

const root = document.getElementById('app')

// ---------- tiny DOM helpers ----------

const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'polygon', 'text', 'title'])

function h(tag, props, ...kids) {
  const node = SVG_TAGS.has(tag)
    ? document.createElementNS('http://www.w3.org/2000/svg', tag)
    : document.createElement(tag)
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value === true ? '' : value)
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) node.append(kid)
  return node
}

const ICONS = {
  download: 'M12 4v11|M7.5 11 12 15.5 16.5 11|M5 20h14',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z|M18.5 16.5v4|M16.5 18.5h4',
  plus: 'M12 5v14|M5 12h14',
  trash: 'M4 7h16|M9 7V4.5h6V7|M6.5 7l1 13h9l1-13|M10 11v5|M14 11v5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4.5 21 19.5H3z|M12 10v4|M12 17h.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M12 11v5|M12 8h.01',
  x: 'M6 6l12 12|M18 6 6 18',
  chevron: 'M9 6l6 6-6 6',
}

function icon(name) {
  return h('svg', {
    class: 'ico', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  }, ICONS[name].split('|').map(d => h('path', { d })))
}

// ---------- formatting ----------

const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 2 })
const nfMoney = new Intl.NumberFormat('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = n => '$' + (Number.isInteger(n) ? nf : nfMoney).format(n)
const range = (low, high) => (low === high ? money(low) : `${money(low)}–${money(high)}`)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const clip = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text)

function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (!(s >= 45)) return 'ahora'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`
  return `hace ${Math.round(s / 86400)} d`
}

function slug(text) {
  const base = (text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return base || 'diseno'
}

// ---------- state helpers ----------

const graph = () => state.design.graph
const partById = id => graph().parts.find(p => p.id === id)
const partName = id => partById(id)?.name ?? id
const wireLabel = w => `${partName(w.from.part)}.${w.from.pin} → ${partName(w.to.part)}.${w.to.pin}`
const compOf = part => componentOf(part, catalog)
const isBlank = () => {
  const d = state.design, g = d.graph
  return !d.name && !g.parts.length && !g.wires.length && !g.firmware.length && !d.guide.length && !(g.requirements ?? []).length
}
const changed = next => next !== state && JSON.stringify(next) !== JSON.stringify(state)
const counts = () => ({
  error: derived.findings.filter(f => f.severity === 'error').length,
  warning: derived.findings.filter(f => f.severity === 'warning').length,
})

// Everything that touches state or storage runs one at a time, so fast writes cannot clobber each other.
function serial(fn) {
  const run = queue.then(fn)
  queue = run.catch(() => {})
  return run
}

// Runs one action. A write first re-reads storage, so a change made by the other copy of the panel is not overwritten.
async function applyStored(action, input) {
  if (ACTIONS.find(a => a.name === action)?.kind === 'write') {
    try { state = (await deska.storage.get(STORAGE_KEY)) ?? state } catch {}
  }
  const out = applyAction(state, catalog, action, input)
  if (changed(out.state)) { await deska.storage.set(STORAGE_KEY, out.state); state = out.state }
  return out.result
}

const perform = (action, input) => serial(() => applyStored(action, input))

async function replaceState(next) {
  return serial(async () => { await deska.storage.set(STORAGE_KEY, next); state = next })
}

async function edit(action, input) {
  try {
    const result = await perform(action, input)
    if (result?.ok === false) toast(ERRORS[result.error] ?? ERRORS.failed)
  } catch { toast('No se pudo guardar el cambio.') }
  refresh()
}

async function replaceDesign(next) {
  try { await replaceState(next) } catch { toast('No se pudo guardar el cambio.') }
  openPart = null; file = null
  refresh()
}

// ---------- agent calls ----------

async function handleCall({ callId, action, input }) {
  const def = ACTIONS.find(a => a.name === action)
  const write = def?.kind === 'write'
  let result
  try {
    try { await loaded } catch (e) {
      // The hidden copy has no "Reintentar" button: the next call tries the load again.
      if (place !== 'connector') throw e
      loaded = start()
      await loaded
    }
    result = await applyStored(action, input ?? {})
  } catch {
    result = emptyResult(action) // always valid for the action's output schema, or Deska drops the answer
  }
  try { await deska.agent.respond(callId, result) } catch (e) { console.warn('respond failed', e) }
  if (!state) return
  if (def) markActed(def.role)
  refresh()
  const last = (state.log ?? []).at(-1)
  if (def && write && result?.ok !== false && tab !== 'team' && last?.role === def.role) toast(last.text, def.role)
}

// The acting mascot hops for a moment; the next render picks it up from `acted`.
function markActed(role) {
  if (place === 'connector') return
  acted = { role, until: Date.now() + 1400 }
  setTimeout(() => {
    acted = { role: null, until: 0 }
    document.querySelectorAll('.hop').forEach(n => n.classList.remove('hop', 'acted'))
  }, 1400)
}

// ---------- loading ----------

async function start() {
  if (!deska) throw new Error('Este panel se usa dentro de Deska. Para probarlo en un navegador abre index.html?mock desde un servidor local.')
  const ready = deska.ready()
  const catalogLoad = fetch('catalog.json').then(r => { if (!r.ok) throw new Error('catalog'); return r.json() })
  catalogLoad.catch(() => {})
  const init = await ready
  place = init.place
  applyTheme(init.theme)
  try { catalog = await catalogLoad } catch { throw new Error('No se pudo cargar el catálogo de piezas.') }
  state = (await deska.storage.get(STORAGE_KEY)) ?? emptyState()
  refresh()
}

function showLoadError(error) {
  if (place === 'connector') return
  root.replaceChildren(h('div', { class: 'boot error', role: 'alert' },
    h('h1', {}, 'No se pudo abrir el panel'),
    h('p', {}, error?.message ?? 'Algo falló al cargar.'),
    deska && h('button', { class: 'btn primary', type: 'button', onclick: retry }, 'Reintentar')))
}

function retry() {
  root.replaceChildren(h('p', { class: 'boot' }, 'Cargando…'))
  loaded = start()
  loaded.catch(showLoadError)
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme?.mode === 'dark' ? 'dark' : 'light'
  render() // wire colours are picked per theme
}

async function reloadFromStorage() {
  if (!catalog) return
  const next = (await deska.storage.get(STORAGE_KEY)) ?? emptyState()
  if (!changed(next)) return
  state = next
  const last = (state.log ?? []).at(-1)
  if (last && ROLES[last.role]) markActed(last.role)
  refresh()
}

// ---------- shell ----------

function refresh() {
  if (place === 'connector') return
  try {
    derived = { findings: checkDesign(state, catalog), cost: cost(state, catalog) }
  } catch (e) {
    console.warn('check failed', e)
    derived = { findings: [], cost: { low: 0, high: 0, unpriced: [] } }
  }
  const title = (state.design.name || 'OSWI').slice(0, 60)
  if (title !== lastTitle) { lastTitle = title; try { deska.setTitle(title)?.catch(() => {}) } catch {} }
  render()
}

function render(focusKey) {
  if (place === 'connector' || !state) return
  const key = focusKey ?? document.activeElement?.dataset?.fk
  const scrolls = [...root.querySelectorAll('[data-scroll]')].map(n => [n.dataset.scroll, n.scrollLeft, n.scrollTop])
  const current = TABS.find(t => t.id === tab)
  root.replaceChildren(topBar(), tabBar(), h('main', {
    id: 'panel', class: 'content', role: 'tabpanel', 'aria-labelledby': `tab-${tab}`, tabindex: '-1', 'data-scroll': `main:${tab}`,
  }, current.render()))
  for (const [id, left, top] of scrolls) {
    const node = root.querySelector(`[data-scroll="${CSS.escape(id)}"]`)
    if (node) { node.scrollLeft = left; node.scrollTop = top }
  }
  if (key) root.querySelector(`[data-fk="${CSS.escape(key)}"]`)?.focus()
}

function setTab(id, focusKey = `tab:${id}`) {
  tab = id
  confirming = null
  render(focusKey)
}

function toast(text, role) {
  const box = document.getElementById('toast')
  box.replaceChildren(role ? avatar(role, 28) : '', h('span', {}, text))
  box.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => box.classList.remove('show'), 3800)
}

// Inline confirmation: the button turns into "question [yes] [cancel]" in place. No alert/confirm in the sandbox.
function ask(key, { label, aria, ico, cls = 'btn', question, yes = 'Sí, borrar', onYes, disabled }) {
  if (confirming !== key) {
    return h('button', {
      class: cls, type: 'button', 'data-fk': key, 'aria-label': aria ?? label, title: aria ?? label, disabled,
      onclick: () => { confirming = key; render(`${key}:no`) },
    }, ico && icon(ico), label && h('span', {}, label))
  }
  const cancel = () => { confirming = null; render(key) }
  return h('span', {
    class: 'ask', role: 'group', 'aria-label': question,
    onkeydown: e => { if (e.key === 'Escape') cancel() },
  },
  h('span', { class: 'ask-q' }, question),
  h('button', { class: 'btn danger sm', type: 'button', 'data-fk': `${key}:yes`, onclick: () => { confirming = null; onYes() } }, yes),
  h('button', { class: 'btn sm', type: 'button', 'data-fk': `${key}:no`, onclick: cancel }, 'Cancelar'))
}

function topBar() {
  const d = state.design
  const blank = isBlank()
  const n = counts()
  const c = derived.cost
  let status = null
  if (!blank) {
    const [kind, text, ico] = n.error ? ['danger', plural(n.error, 'error', 'errores'), 'x']
      : n.warning ? ['warn', plural(n.warning, 'cosa por revisar', 'cosas por revisar'), 'alert']
        : ['ok', 'Todo en orden', 'check']
    status = h('button', { class: `pill ${kind}`, type: 'button', 'data-fk': 'pill:status', onclick: () => setTab('review', 'tab:review') }, icon(ico), text)
  }
  let price = null
  if (!blank && (c.high > 0 || state.budget != null)) {
    const over = state.budget != null && c.low > state.budget
    const near = state.budget != null && !over && c.high > state.budget
    price = h('button', { class: `pill ${over ? 'danger' : near ? 'warn' : ''}`, type: 'button', 'data-fk': 'pill:cost', onclick: () => setTab('buy', 'tab:buy') },
      range(c.low, c.high), state.budget != null && h('span', { class: 'pill-sub' }, `tope ${money(state.budget)}${over ? ' · pasado' : near ? ' · justo' : ''}`))
  }
  const hasDesign = !blank
  return h('header', { class: 'top' },
    h('span', { class: 'wordmark', translate: 'no' }, 'OSWI'),
    h('h1', { class: `design-name${d.name ? '' : ' none'}`, title: d.name || '' }, d.name || 'Sin diseño'),
    h('div', { class: 'pills' }, status, price),
    h('div', { class: 'actions' },
      h('button', {
        class: 'btn', type: 'button', 'data-fk': 'export', disabled: !hasDesign || exporting,
        onclick: exportDesign,
      }, icon('download'), 'Exportar'),
      hasDesign
        ? ask('example', { label: 'Ejemplo', ico: 'spark', question: '¿Reemplazar el diseño?', yes: 'Sí, reemplazar', onYes: () => replaceDesign(sampleState(catalog)) })
        : h('button', { class: 'btn', type: 'button', 'data-fk': 'example', onclick: () => replaceDesign(sampleState(catalog)) }, icon('spark'), 'Ejemplo'),
      ask('new', { label: 'Nuevo', ico: 'plus', question: '¿Empezar de cero?', onYes: () => replaceDesign(emptyState()), disabled: !hasDesign && !(state.log ?? []).length })))
}

async function exportDesign() {
  if (exporting) return
  exporting = true
  render()
  try {
    const blob = new Blob([JSON.stringify(toSharedDesign(state), null, 2)], { type: 'application/json' })
    if (await deska.files.save(blob, `${slug(state.design.name)}.oswi.json`)) toast('Diseño guardado.')
  } catch { toast('No se pudo guardar el archivo.') }
  exporting = false
  render()
}

function tabBar() {
  const n = counts()
  const badge = {
    parts: graph().parts.length, circuit: graph().wires.length, code: graph().firmware.length,
    guide: state.design.guide.length, review: n.error + n.warning,
  }
  const move = (e, i) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    setTab(TABS[(to + TABS.length) % TABS.length].id)
  }
  return h('nav', { class: 'tabs', 'data-scroll': 'tabs' },
    h('div', { role: 'tablist', 'aria-label': 'Secciones del diseño' }, TABS.map((t, i) => h('button', {
      id: `tab-${t.id}`, class: 'tab', role: 'tab', type: 'button', 'data-fk': `tab:${t.id}`,
      'aria-selected': String(t.id === tab), 'aria-controls': 'panel', tabindex: t.id === tab ? '0' : '-1',
      onclick: () => setTab(t.id), onkeydown: e => move(e, i),
    }, t.label, badge[t.id] > 0 && h('span', { class: `count${t.id === 'review' ? ' warn' : ''}` }, badge[t.id])))))
}

// ---------- shared bits ----------

function avatar(role, size, cls = '') {
  const box = h('span', { class: `avatar ${cls}`, 'data-role': role, style: `--c:${ROLES[role]?.color ?? '#7a5af8'};--s:${size}px` })
  const img = h('img', {
    src: `pets/${role}.webp`, alt: '', width: size, height: size, draggable: 'false',
    onerror: () => { img.remove(); box.append((ROLES[role]?.name ?? '?')[0]) },
  })
  box.append(img)
  return box
}

function placeholder(part, comp, size) {
  const color = part.custom?.color || '#8a8fb0'
  const attrs = { class: 'ph', viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': 'true' }
  if (part.custom?.shape === 'cylinder') {
    return h('svg', attrs,
      h('path', { d: 'M14 20v24a18 8 0 0 0 36 0V20z', fill: color }),
      h('path', { d: 'M50 20v24a18 8 0 0 1-36 0', fill: '#000', opacity: '.16' }),
      h('ellipse', { cx: 32, cy: 20, rx: 18, ry: 8, fill: color }),
      h('ellipse', { cx: 32, cy: 20, rx: 18, ry: 8, fill: '#fff', opacity: '.3' }))
  }
  if (part.custom) {
    return h('svg', attrs,
      h('polygon', { points: '32,10 54,21 32,32 10,21', fill: color }),
      h('polygon', { points: '10,21 32,32 32,54 10,43', fill: color }),
      h('polygon', { points: '54,21 32,32 32,54 54,43', fill: color }),
      h('polygon', { points: '32,10 54,21 32,32 10,21', fill: '#fff', opacity: '.32' }),
      h('polygon', { points: '54,21 32,32 32,54 54,43', fill: '#000', opacity: '.18' }))
  }
  return h('svg', { ...attrs, fill: 'none', stroke: 'currentColor', 'stroke-width': '2.5', 'stroke-linecap': 'round' },
    h('rect', { x: 17, y: 17, width: 30, height: 30, rx: 5 }),
    h('path', { d: 'M24 11v6M32 11v6M40 11v6M24 47v6M32 47v6M40 47v6M11 24h6M11 32h6M11 40h6M47 24h6M47 32h6M47 40h6' }))
}

function thumb(part, comp, size) {
  if (!comp?.photo) return placeholder(part, comp, size)
  const img = h('img', {
    class: 'photo', src: `parts/${comp.id}.webp`, alt: '', width: size, height: size, loading: 'lazy',
    onerror: () => img.replaceWith(placeholder(part, comp, size)),
  })
  return img
}

function partChip(id) {
  const part = partById(id)
  if (!part) return h('span', { class: 'chip gone' }, id)
  return h('button', { class: 'chip', type: 'button', onclick: () => { openPart = id; setTab('parts', `part:${id}`) } }, thumb(part, compOf(part), 20), part.name)
}

function empty(title, text, ...extra) {
  return h('div', { class: 'empty' }, h('h2', {}, title), h('p', {}, text), ...extra)
}

const exampleButton = () => h('button', { class: 'btn primary', type: 'button', onclick: () => replaceDesign(sampleState(catalog)) }, icon('spark'), 'Ver un ejemplo')

// ---------- Equipo ----------

function teamTab() {
  const log = state.log ?? []
  const lastBy = role => log.findLast(e => e.role === role)
  const now = Date.now()
  const team = h('ul', { class: 'team', 'aria-label': 'Equipo de agentes' }, TEAM.map((role, i) => {
    const e = lastBy(role)
    const hop = acted.role === role && now < acted.until
    return h('li', { class: `card team-card${e ? '' : ' waiting'}${hop ? ' hop acted' : ''}`, 'data-role': role, style: `--c:${ROLES[role].color};--i:${i}` },
      avatar(role, 64),
      h('strong', {}, ROLES[role].name),
      h('span', { class: 'team-last' }, e ? e.text : 'Esperando'))
  }))
  const hero = isBlank() && h('section', { class: 'card hero', 'aria-labelledby': 'hero-h' },
    h('h2', { id: 'hero-h' }, 'Aquí diseñan tus agentes'),
    h('p', {}, 'Un agente que trabaje en Deska puede diseñar hardware en este panel: busca piezas, las conecta, escribe el firmware y arma la guía de montaje.'),
    h('p', {}, 'Tú ves cómo avanza en vivo. Pídele algo así:'),
    h('blockquote', { class: 'prompt' }, EXAMPLE_PROMPT),
    exampleButton())
  const feed = log.length > 0 && h('section', { class: 'card feed', 'aria-labelledby': 'feed-h' },
    h('h2', { id: 'feed-h' }, 'Lo último que pasó'),
    h('ol', {}, log.slice().reverse().map(e => h('li', { style: `--c:${ROLES[e.role]?.color ?? 'var(--muted)'}` },
      avatar(e.role, 32),
      h('div', {}, h('p', {}, e.text), h('span', { class: 'meta' }, ROLES[e.role]?.name ?? e.role)),
      h('time', { datetime: e.at, title: new Date(e.at).toLocaleString('es') }, ago(e.at))))))
  const quiet = !hero && !feed && h('p', { class: 'muted note' }, 'Todavía no pasó nada con este diseño. Cuando un agente haga algo, lo verás aquí.')
  return h('div', { class: 'stack' }, team, hero, feed, quiet)
}

// ---------- Piezas ----------

function pinWires(partId, pin) {
  return graph().wires.flatMap(w => {
    if (w.from.part === partId && w.from.pin === pin) return [`${partName(w.to.part)}.${w.to.pin}`]
    if (w.to.part === partId && w.to.pin === pin) return [`${partName(w.from.part)}.${w.from.pin}`]
    return []
  })
}

const volts = p => [
  p.voltage != null && `${nf.format(p.voltage)} V`,
  p.max_voltage != null && `máx. ${nf.format(p.max_voltage)} V`,
].filter(Boolean).join(' · ') || '—'

function pinTable(part, comp) {
  if (!comp) return h('p', { class: 'muted note' }, 'Pieza a medida: no tiene pines.')
  return h('div', { class: 'table-wrap' }, h('table', { class: 'pins' },
    h('thead', {}, h('tr', {}, ['Pin', 'Tipo', 'Voltaje', 'Cable'].map(t => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, comp.pins.map(p => {
      const used = pinWires(part.id, p.name)
      return h('tr', {},
        h('th', { scope: 'row' }, p.name, p.required && h('span', { class: 'req', title: 'Este pin es obligatorio' }, 'obligatorio')),
        h('td', {}, KIND_LABEL[p.kind] ?? p.kind),
        h('td', {}, volts(p)),
        h('td', {}, used.length ? used.join(', ') : h('span', { class: 'muted' }, 'sin cable')))
    }))))
}

function partsTab() {
  const parts = graph().parts
  if (!parts.length) return empty('Todavía no hay piezas', 'Cuando un agente agregue piezas del catálogo (o a medida), aparecerán aquí con su foto y sus pines.', exampleButton())
  return h('ul', { class: 'grid' }, parts.map(part => {
    const comp = compOf(part)
    const open = openPart === part.id
    const wires = graph().wires.filter(w => w.from.part === part.id || w.to.part === part.id).length
    const sub = comp ? `${comp.name} · ${comp.category.replace(/_/g, ' ')}` : `Pieza a medida · ${part.custom?.shape === 'cylinder' ? 'cilindro' : 'caja'}`
    return h('li', { class: `card part${open ? ' open' : ''}` },
      h('button', {
        class: 'part-head', type: 'button', 'data-fk': `part:${part.id}`, 'aria-expanded': String(open), 'aria-controls': `pins-${part.id}`,
        onclick: () => { openPart = open ? null : part.id; render() },
      },
      h('span', { class: 'part-photo' }, thumb(part, comp, 96)),
      h('span', { class: 'part-title' }, h('strong', {}, part.name), h('span', { class: 'meta' }, sub)),
      h('span', { class: 'chev' }, icon('chevron'))),
      h('div', { class: 'part-foot' },
        h('span', { class: 'facts' },
          h('span', {}, comp ? (comp.price ? range(comp.price.low, comp.price.high) : 'sin precio') : 'a medida'),
          h('span', {}, comp ? plural(comp.pins.length, 'pin', 'pines') : 'sin pines'),
          h('span', {}, plural(wires, 'cable', 'cables'))),
        ask(`rm:${part.id}`, {
          aria: `Quitar ${part.name}`, ico: 'trash', cls: 'icon-btn', question: `¿Quitar ${clip(part.name, 24)}?`, yes: 'Sí, quitar',
          onYes: () => edit('remove_part', { id: part.id }),
        })),
      open && h('div', { id: `pins-${part.id}`, class: 'part-pins' }, pinTable(part, comp)))
  }))
}

// ---------- Circuito ----------

const BOX_W = 176, HEAD = 30, ROW = 22, GAP = 18, PAD = 20, GUTTER = 140

// Which side of box `a` faces box `b`: side columns face the middle; middle boxes face their peer.
const facing = (a, b) => (a.col === 'l' ? 'r' : a.col === 'r' ? 'l' : b.col === 'l' ? 'l' : 'r')

function layoutCircuit() {
  const { parts, wires } = graph()
  const byId = new Map(parts.map(p => [p.id, p]))
  const valid = wires.filter(w => byId.has(w.from.part) && byId.has(w.to.part))
  const roots = new Map()
  const find = k => { while (roots.get(k) !== k) { roots.set(k, roots.get(roots.get(k))); k = roots.get(k) } return k }
  const key = e => `${e.part}|${e.pin}`
  for (const w of valid) for (const e of [w.from, w.to]) if (!roots.has(key(e))) roots.set(key(e), key(e))
  for (const w of valid) roots.set(find(key(w.from)), find(key(w.to)))
  const netIds = new Map()
  const netOf = e => { const r = find(key(e)); return netIds.get(r) ?? netIds.set(r, netIds.size).get(r) }

  const boxes = new Map()
  for (const w of valid) {
    for (const [a, b] of [[w.from, w.to], [w.to, w.from]]) {
      if (!boxes.has(a.part)) boxes.set(a.part, { part: byId.get(a.part), pins: new Map(), col: '' })
      const box = boxes.get(a.part)
      if (!box.pins.has(a.pin)) box.pins.set(a.pin, { name: a.pin, net: netOf(a), ends: [], y: 0 })
      box.pins.get(a.pin).ends.push({ wire: w, peer: b.part })
    }
  }
  const all = [...boxes.values()]
  for (const b of all) {
    b.comp = compOf(b.part)
    const order = new Map((b.comp?.pins ?? []).map((p, i) => [p.name, i]))
    b.list = [...b.pins.values()].sort((p, q) => (order.get(p.name) ?? 999) - (order.get(q.name) ?? 999) || p.name.localeCompare(q.name))
    b.h = HEAD + b.list.length * ROW + 10
    b.mcu = b.comp?.category === 'microcontroller'
  }
  // No microcontroller in the design: the busiest part takes the middle if there are enough boxes around it.
  if (all.length >= 3 && !all.some(b => b.mcu)) all.reduce((a, b) => (b.list.length > a.list.length ? b : a)).mcu = true

  const mid = all.filter(b => b.mcu)
  const cols = { l: [], c: mid, r: [] }
  const used = { l: 0, r: 0 }
  for (const b of all.filter(x => !x.mcu).sort((a, b) => b.h - a.h)) {
    const k = used.l <= used.r ? 'l' : 'r'
    cols[k].push(b)
    used[k] += b.h + GAP
  }
  const order = ['l', 'c', 'r'].filter(k => cols[k].length)
  const colHeight = k => cols[k].reduce((s, b) => s + b.h, 0) + GAP * Math.max(0, cols[k].length - 1)
  const total = Math.max(...order.map(colHeight), 0)
  order.forEach((k, i) => {
    let y = PAD + (total - colHeight(k)) / 2
    for (const b of cols[k]) { b.col = k; b.x = PAD + i * (BOX_W + GUTTER); b.y = y; y += b.h + GAP }
  })
  // Middle pins sorted by where their peers sit, so wires cross less.
  for (const b of mid) {
    const avg = p => p.ends.reduce((s, e) => s + (boxes.get(e.peer).y + boxes.get(e.peer).h / 2), 0) / p.ends.length
    b.list.sort((p, q) => avg(p) - avg(q))
  }
  for (const b of all) b.list.forEach((p, i) => { p.y = b.y + HEAD + i * ROW + ROW / 2 })
  return { boxes, valid, netOf, width: PAD * 2 + order.length * BOX_W + (order.length - 1) * GUTTER, height: total + PAD * 2 }
}

// Black wires vanish on the dark card and white ones on the light card: nudge those to a readable grey.
function wireColor(value) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#8a8fb0'
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const dark = document.documentElement.dataset.theme === 'dark'
  return (dark && lum < 0.2) || (!dark && lum > 0.85) ? '#8d94ad' : hex
}

function highlight(net) {
  document.querySelector('.circuit')?.classList.toggle('hl', net != null)
  for (const n of document.querySelectorAll('[data-net]')) n.classList.toggle('on', net != null && n.dataset.net === String(net))
}
const hoverNet = net => ({
  onpointerenter: () => highlight(net), onpointerleave: () => highlight(null),
  onfocusin: () => highlight(net), onfocusout: () => highlight(null),
})

function circuitSvg(lay) {
  const { boxes, valid, netOf, width, height } = lay
  const anchor = (box, pinName, other) => {
    const side = facing(box, other)
    return { x: side === 'l' ? box.x : box.x + BOX_W, dir: side === 'l' ? -1 : 1, y: box.pins.get(pinName).y }
  }
  const wireEls = [], dotEls = []
  for (const w of valid) {
    const A = boxes.get(w.from.part), B = boxes.get(w.to.part)
    const p = anchor(A, w.from.pin, B), q = anchor(B, w.to.pin, A)
    const k = Math.max(44, Math.min(120, Math.abs(q.x - p.x) / 2))
    const d = `M${p.x} ${p.y}C${p.x + p.dir * k} ${p.y} ${q.x + q.dir * k} ${q.y} ${q.x} ${q.y}`
    const net = netOf(w.from)
    const color = wireColor(w.color)
    wireEls.push(h('g', { class: 'wire', 'data-net': net, ...hoverNet(net) },
      h('title', {}, wireLabel(w)),
      h('path', { d, class: 'halo' }),
      h('path', { d, class: 'line', stroke: color }),
      h('path', { d, class: 'hit' })))
    for (const pt of [p, q]) dotEls.push(h('circle', { class: 'dot', 'data-net': net, cx: pt.x, cy: pt.y, r: 4, fill: color }))
  }
  const boxEls = [...boxes.values()].map(b => {
    const { x, y } = b
    const top = `M${x} ${y + HEAD}V${y + 12}a12 12 0 0 1 12-12H${x + BOX_W - 12}a12 12 0 0 1 12 12V${y + HEAD}z`
    return h('g', { class: 'box' },
      h('title', {}, b.part.name),
      h('rect', { class: 'frame', x, y, width: BOX_W, height: b.h, rx: 12 }),
      h('path', { class: `head${b.mcu ? ' mcu' : ''}`, d: top }),
      h('text', { class: 'name', x: x + 12, y: y + 20 }, clip(b.part.name, 21)),
      b.list.map(p => {
        // One label per side a wire leaves from, so every dot has its name next to it.
        const sides = [...new Set(p.ends.map(e => facing(b, boxes.get(e.peer))))]
        return h('g', { class: 'pin', 'data-net': p.net, ...hoverNet(p.net) },
          h('rect', { class: 'hit', x, y: p.y - ROW / 2, width: BOX_W, height: ROW }),
          sides.map(side => h('text', {
            class: 'label', y: p.y + 4,
            x: side === 'l' ? x + 12 : x + BOX_W - 12, 'text-anchor': side === 'l' ? 'start' : 'end',
          }, clip(p.name, 18))))
      }))
  })
  const names = [...boxes.values()].map(b => b.part.name).join(', ')
  return h('svg', {
    class: 'circuit', width, height, viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': `Diagrama del circuito: ${plural(boxes.size, 'pieza', 'piezas')} y ${plural(valid.length, 'cable', 'cables')}. Piezas: ${names}. Los cables están listados debajo.`,
  }, h('g', {}, wireEls), h('g', {}, boxEls), h('g', {}, dotEls))
}

function circuitTab() {
  const { wires } = graph()
  if (!wires.length) {
    return empty('Todavía no hay cables', 'Cuando un agente conecte pines, el diagrama se dibuja aquí con cada cable de su color.', graph().parts.length === 0 && exampleButton())
  }
  const lay = layoutCircuit()
  const loose = graph().parts.length - lay.boxes.size
  const net = w => lay.netOf(w.from)
  return h('div', { class: 'stack' },
    h('section', { class: 'card diagram', 'aria-label': 'Diagrama de cables' },
      h('div', { class: 'scroll', 'data-scroll': 'circuit', tabindex: '0', role: 'group', 'aria-label': 'Diagrama del circuito (se desplaza si es grande)' }, circuitSvg(lay)),
      loose > 0 && h('p', { class: 'muted note' }, `${plural(loose, 'pieza sin cables no sale', 'piezas sin cables no salen')} en el diagrama.`)),
    h('section', { class: 'card', 'aria-labelledby': 'wires-h' },
      h('h2', { id: 'wires-h' }, `Cables (${wires.length})`),
      h('ul', { class: 'wirelist' }, wires.map(w => h('li', { 'data-net': lay.valid.includes(w) ? net(w) : null, ...(lay.valid.includes(w) ? hoverNet(net(w)) : {}) },
        h('span', { class: 'swatch', style: `background:${wireColor(w.color)}` }),
        h('span', { class: 'wire-text', title: wireLabel(w) }, wireLabel(w)),
        ask(`dc:${w.id}`, {
          aria: `Quitar el cable ${wireLabel(w)}`, ico: 'trash', cls: 'icon-btn', question: '¿Quitar?', yes: 'Sí, quitar',
          onYes: () => edit('disconnect', { from_part: w.from.part, from_pin: w.from.pin, to_part: w.to.part, to_pin: w.to.pin }),
        }))))))
}

// ---------- Código ----------

function codeTab() {
  const files = graph().firmware
  if (!files.length) return empty('Todavía no hay firmware', 'Cuando el agente de Firmware escriba el código, podrás leerlo aquí, archivo por archivo.')
  const current = files.find(f => f.path === file) ?? files[0]
  const lines = current.content.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return h('div', { class: 'code-layout' },
    h('ul', { class: 'files card', 'aria-label': 'Archivos' }, files.map(f => h('li', {},
      h('button', {
        class: 'file', type: 'button', 'data-fk': `file:${f.path}`, 'aria-current': f.path === current.path ? 'true' : null,
        onclick: () => { file = f.path; render() },
      }, h('span', { class: 'file-name', title: f.path }, f.path), h('span', { class: 'meta' }, plural(f.content.split('\n').length, 'línea', 'líneas')))))),
    h('section', { class: 'card code', 'aria-label': `Código de ${current.path}` },
      h('div', { class: 'code-head' }, h('strong', {}, current.path), h('span', { class: 'meta' }, 'Solo lectura. Puedes seleccionar y copiar el texto.')),
      h('div', { class: 'code-scroll', 'data-scroll': `code:${current.path}`, tabindex: '0', role: 'group', 'aria-label': 'Contenido del archivo' },
        h('pre', { translate: 'no' }, h('code', {}, lines.map(l => h('span', { class: 'ln' }, l + '\n')))))))
}

// ---------- Compras ----------

function buyTab() {
  const parts = graph().parts
  const priced = parts.filter(p => p.catalog_id)
  if (!priced.length) return empty('Todavía no hay compras', 'Cuando haya piezas del catálogo verás aquí cuánto cuestan y si el diseño cabe en el presupuesto.', parts.length === 0 && exampleButton())
  const c = derived.cost
  const custom = parts.length - priced.length
  const b = state.budget
  let budget = null
  if (b != null) {
    const top = Math.max(b, c.high, 1)
    const over = c.low > b, near = !over && c.high > b
    budget = h('section', { class: 'card budget', 'aria-labelledby': 'budget-h' },
      h('h2', { id: 'budget-h' }, `Tope de ${money(b)}`),
      h('div', {
        class: `bar${over ? ' danger' : near ? ' warn' : ''}`, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': b, 'aria-valuenow': Math.min(c.low, b),
        'aria-label': `Costo mínimo ${money(c.low)} de un tope de ${money(b)}`,
      },
      h('span', { class: 'fill', style: `width:${(c.low / top) * 100}%` }),
      h('span', { class: 'extra', style: `left:${(c.low / top) * 100}%;width:${((c.high - c.low) / top) * 100}%` }),
      h('span', { class: 'limit', style: `left:${(b / top) * 100}%` })),
      h('p', { class: over ? 'bad' : near ? 'warn-text' : 'good' },
        over ? `Te pasas del tope por ${range(c.low - b, c.high - b)}.`
          : near ? `Puede pasarse: el precio alto supera el tope por ${money(c.high - b)}.`
            : `Dentro del tope. Te sobran ${range(b - c.high, b - c.low)}.`))
  }
  return h('div', { class: 'stack' }, budget,
    h('section', { class: 'card', 'aria-labelledby': 'buy-h' },
      h('h2', { id: 'buy-h' }, 'Lista de compras'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'buy' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Pieza'), h('th', { scope: 'col', class: 'num' }, 'Precio'))),
        h('tbody', {}, priced.map(p => {
          const comp = compOf(p)
          return h('tr', {},
            h('th', { scope: 'row' }, h('span', { class: 'cell-part' }, thumb(p, comp, 32), h('span', {}, h('strong', {}, p.name), h('span', { class: 'meta' }, comp?.name ?? p.catalog_id)))),
            h('td', { class: 'num' }, comp?.price ? range(comp.price.low, comp.price.high) : h('span', { class: 'muted' }, 'sin precio')))
        })),
        h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Total'), h('td', { class: 'num' }, range(c.low, c.high)))))),
      (c.unpriced.length > 0 || custom > 0) && h('p', { class: 'muted note' }, [
        c.unpriced.length > 0 && `${plural(c.unpriced.length, 'pieza no tiene', 'piezas no tienen')} precio y no suma en el total. `,
        custom > 0 && `${plural(custom, 'pieza a medida no cuenta', 'piezas a medida no cuentan')} aquí.`,
      ])))
}

// ---------- Guía ----------

function guideTab() {
  const steps = state.design.guide
  if (!steps.length) return empty('Todavía no hay pasos', 'Cuando el Arquitecto agregue pasos de montaje, los verás aquí en orden, con las piezas de cada uno.')
  return h('ol', { class: 'steps' }, steps.map((s, i) => h('li', { class: 'card step' },
    h('span', { class: 'step-n', 'aria-hidden': 'true' }, i + 1),
    h('div', {},
      h('h2', {}, s.title),
      s.details && h('p', {}, s.details),
      s.parts?.length > 0 && h('div', { class: 'chips', 'aria-label': 'Piezas de este paso' }, s.parts.map(partChip))))))
}

// ---------- Revisión ----------

function reviewTab() {
  const { findings } = derived
  if (isBlank()) return empty('Nada que revisar todavía', 'Cuando haya un diseño, aquí aparecen los errores y avisos que encuentra el control de calidad.', exampleButton())
  if (!findings.length) {
    return h('div', { class: 'empty ok-state' }, avatar('quality', 72), h('h2', {}, 'Todo en orden'), h('p', {}, 'Calidad no encontró nada que corregir en este diseño.'))
  }
  return h('div', { class: 'stack' }, ['error', 'warning', 'info'].map(sev => {
    const list = findings.filter(f => f.severity === sev)
    if (!list.length) return null
    const meta = SEVERITY[sev]
    return h('section', { class: `card sev ${sev}`, 'aria-labelledby': `sev-${sev}` },
      h('h2', { id: `sev-${sev}` }, `${meta.title} (${list.length})`),
      h('ul', {}, list.map(f => h('li', {},
        h('span', { class: 'sev-icon', role: 'img', 'aria-label': meta.label }, icon(meta.icon)),
        h('div', {},
          h('p', { class: 'msg' }, f.message),
          f.suggestion && h('p', { class: 'suggestion' }, h('strong', {}, 'Qué hacer: '), f.suggestion),
          f.parts?.length > 0 && h('div', { class: 'chips' }, f.parts.map(partChip)))))))
  }))
}

const TABS = [
  { id: 'team', label: 'Equipo', render: teamTab },
  { id: 'parts', label: 'Piezas', render: partsTab },
  { id: 'circuit', label: 'Circuito', render: circuitTab },
  { id: 'code', label: 'Código', render: codeTab },
  { id: 'buy', label: 'Compras', render: buyTab },
  { id: 'guide', label: 'Guía', render: guideTab },
  { id: 'review', label: 'Revisión', render: reviewTab },
]

// ---------- boot ----------

if (deska) {
  // Registered before anything is awaited so no call is missed; calls wait for the catalog and state.
  deska.on('agent.action', ev => { serial(() => handleCall(ev)) })
  deska.on('theme', applyTheme)
  deska.on('storage', () => { serial(reloadFromStorage).catch(() => {}) })
}
loaded = start()
loaded.catch(showLoadError)
// Relative times ("hace 5 min") go stale; refresh them while the team tab is showing.
setInterval(() => { if (state && place !== 'connector' && tab === 'team' && !document.hidden) render() }, 30000)
