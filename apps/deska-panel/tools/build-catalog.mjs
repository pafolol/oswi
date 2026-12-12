// Builds catalog.json (slim copy of OSWI's parts catalog) and copies the part photos and pet sprites
// into the panel folder. Run from anywhere: node apps/deska-panel/tools/build-catalog.mjs
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const panel = fileURLToPath(new URL('..', import.meta.url))
const repo = join(panel, '..', '..')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))

const components = read(join(repo, 'assets/catalog/components.json'))
const prices = read(join(repo, 'assets/catalog/prices.json'))
const ids = new Set(components.map((c) => c.id))

const copyWebp = (fromDir, toDir, keep = () => true) => {
  mkdirSync(toDir, { recursive: true })
  let copied = 0
  for (const file of readdirSync(fromDir).filter((f) => f.endsWith('.webp') && keep(basename(f, '.webp')))) {
    copyFileSync(join(fromDir, file), join(toDir, file))
    copied++
  }
  return copied
}

const assets = join(repo, 'apps/desktop/src/assets')
const photos = copyWebp(join(assets, 'parts'), join(panel, 'parts'), (id) => ids.has(id))
const pets = copyWebp(join(assets, 'pets'), join(panel, 'pets'))

const slim = components.map((c) => {
  const price = prices.parts?.[c.id]
  return {
    id: c.id,
    name: c.name,
    manufacturer: c.manufacturer,
    category: c.category,
    description: c.description,
    keywords: c.keywords ?? '',
    protocols: c.protocols ?? [],
    supply_current_ma: c.supply_current_ma ?? null,
    pins: c.pins.map((p) => ({
      name: p.name,
      kind: p.kind,
      voltage: p.voltage ?? null,
      max_voltage: p.max_voltage ?? null,
      required: p.required === true,
    })),
    price: price ? { low: price.low, high: price.high } : null,
    photo: existsSync(join(panel, 'parts', `${c.id}.webp`)),
  }
})

writeFileSync(join(panel, 'catalog.json'), JSON.stringify({ checked: prices.checked ?? null, components: slim }))
console.log(`catalog.json: ${slim.length} components, ${slim.filter((c) => c.photo).length} with photo, ${slim.filter((c) => c.price).length} priced; copied ${photos} part photos, ${pets} pets`)
