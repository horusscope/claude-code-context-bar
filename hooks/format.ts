// Pure layout of the band: figures in, coloured segments out. No engine calls, so tests can run it alone.
import type { Cache, Fill, Growth } from '../types'

export type Seg = { text: string; color?: string; bg?: string; dim?: boolean }
// What the band draws from.
export type BandInput = {
  now: number
  fill: Fill
  compactAt: number | null
  growth: Growth
  // Tokens of the context the prompt cache holds; drawn only while the cache is warm.
  cached: number | null
  cache: Cache | null
}

// The auto-compaction line: pure red, apart from the theme's red the fill turns at 85 %.
export const MARK = '#ff0000'
// The part of the fill the prompt cache holds; apart from the green, yellow and red the rest turns by level.
export const CACHED = 'cyan'
const SEP = ' │ '

export const level = (percent: number) => (percent >= 85 ? 'red' : percent >= 65 ? 'yellow' : 'green')

export const k = (n: number) => {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1) + 'M'
  if (n >= 1000) return Math.round(n / 1000) + 'k'
  return String(n)
}

// A span of time in its two largest units: 3d4h, 2h10m, 12m, <1m.
export const span = (ms: number) => {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return '<1m'
  if (m < 60) return m + 'm'
  const h = Math.floor(m / 60)
  if (h < 24) return h + 'h' + (m % 60 ? (m % 60) + 'm' : '')
  return Math.floor(h / 24) + 'd' + (h % 24 ? (h % 24) + 'h' : '')
}

// Where the auto-compaction line falls, 0 to 1 across the window; undefined with no threshold.
export const markAt = (fill: Fill, compactAt: number | null) =>
  compactAt === null || compactAt <= 0 || fill.window <= 0 ? undefined : Math.min(1, compactAt / fill.window)

// Tokens of the fill the cache holds right now: none once it has lapsed.
export const warmTokens = (b: Pick<BandInput, 'now' | 'fill' | 'cache' | 'cached'>) =>
  b.cached !== null && b.cache?.isWarm && (b.cache.expiresAt ?? 0) > b.now ? Math.max(0, Math.min(b.cached, b.fill.tokens)) : 0

// The bar as cells: the cached part of the fill, the rest of the fill, empty, and one whole red cell where
// auto-compaction runs. `warm` is the token count the cache holds.
export function bar(fill: Fill, compactAt: number | null, cells: number, warm = 0): Seg[] {
  const color = level(fill.percent)
  const used = Math.max(0, Math.min(cells, Math.round((fill.percent / 100) * cells)))
  const at = markAt(fill, compactAt)
  const mark = at === undefined ? -1 : Math.min(cells - 1, Math.floor(at * cells))
  const segs: Seg[] = []
  const held = fill.window > 0 ? Math.min(used, Math.round((warm / fill.window) * cells)) : 0
  const run = (from: number, to: number) => {
    const full = Math.max(0, Math.min(to, used) - from)
    const empty = to - from - full
    const cached = Math.max(0, Math.min(from + full, held) - from)
    if (cached > 0) segs.push({ text: '█'.repeat(cached), color: CACHED })
    if (full - cached > 0) segs.push({ text: '█'.repeat(full - cached), color })
    if (empty > 0) segs.push({ text: '░'.repeat(empty), dim: true })
  }
  if (mark < 0) run(0, cells)
  else {
    run(0, mark)
    segs.push({ text: '█', color: MARK })
    run(mark + 1, cells)
  }
  return segs
}

function cacheSegs(cache: Cache, now: number): Seg[] {
  const left = cache.expiresAt === undefined ? 0 : cache.expiresAt - now
  if (!cache.isWarm || left <= 0) return [{ text: 'cache ', dim: true }, { text: 'cold', color: 'yellow' }]
  return [{ text: 'cache ', dim: true }, left < 5 * 60_000 ? { text: span(left), color: 'yellow' } : { text: span(left), dim: true }]
}

// The optional parts, the first dropped first when the band is too narrow.
const DROP = ['cache', 'growth', 'tokens'] as const
type Part = (typeof DROP)[number]

function build(b: BandInput, cells: number, has: Set<Part>, label: boolean): Seg[] {
  const { fill } = b
  const color = level(fill.percent)
  const segs: Seg[] = []
  if (label) segs.push({ text: 'context ', dim: true })
  segs.push(...bar(fill, b.compactAt, cells, warmTokens(b)), { text: ' ' + fill.percent + '%', color })
  if (has.has('tokens')) segs.push({ text: ` · ${k(fill.tokens)} of ${k(fill.window)}`, dim: true })
  if (has.has('growth') && b.growth.delta !== null && b.growth.delta > 0) segs.push({ text: ` · +${k(b.growth.delta)} last turn`, dim: true })
  if (has.has('cache') && b.cache !== null) segs.push({ text: SEP, dim: true }, ...cacheSegs(b.cache, b.now))
  return segs
}

export const width = (segs: Seg[]) => segs.reduce((n, s) => n + [...s.text].length, 0)

// The widest band that fits `columns`: optional parts go first, then the bar shortens, then the label goes.
export function fit(b: BandInput, columns: number): Seg[] {
  const has = new Set<Part>(DROP)
  let segs = build(b, 30, has, true)
  for (const part of DROP) {
    if (width(segs) <= columns) return segs
    has.delete(part)
    segs = build(b, 30, has, true)
  }
  for (const cells of [20, 10]) {
    if (width(segs) <= columns) return segs
    segs = build(b, cells, has, true)
  }
  return width(segs) <= columns ? segs : build(b, 10, has, false)
}

// The same band for a surface that draws vectors: the bar as SVG with a true one-pixel line, the rest as text.
const HEX: Record<string, string> = { green: '#3fb950', yellow: '#d29922', red: '#f85149', cyan: '#39c5cf' }

export function barSvg(fill: Fill, compactAt: number | null, warm = 0, w = 180, h = 10): { source: string; alt: string; width: number; height: number } {
  const used = Math.max(0, Math.min(w, Math.round((fill.percent / 100) * w)))
  const held = fill.window > 0 ? Math.min(used, Math.round((warm / fill.window) * w)) : 0
  const at = markAt(fill, compactAt)
  // The line is one pixel wide, kept whole inside the bar.
  const x = at === undefined ? undefined : Math.min(w - 1, Math.floor(at * w))
  const line = x === undefined ? '' : `<rect x="${x}" y="0" width="1" height="${h}" fill="${MARK}"/>`
  const source =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">` +
    `<rect width="${w}" height="${h}" fill="#808080" fill-opacity="0.3"/>` +
    `<rect width="${used}" height="${h}" fill="${HEX[level(fill.percent)]}"/>` +
    (held > 0 ? `<rect width="${held}" height="${h}" fill="${HEX[CACHED]}"/>` : '') +
    line +
    `</svg>`
  const alt = `Context ${fill.percent}% full` + (held > 0 ? `, ${k(warm)} cached` : '') + (compactAt !== null && at !== undefined ? `, auto-compact at ${k(compactAt)}` : '')
  return { source, alt, width: w, height: h }
}

// The band's text after the bar, for that surface.
export function tail(b: BandInput): Seg[] {
  const [first, ...rest] = build(b, 0, new Set<Part>(DROP), false)
  return first ? [{ ...first, text: first.text.trimStart() }, ...rest] : []
}
