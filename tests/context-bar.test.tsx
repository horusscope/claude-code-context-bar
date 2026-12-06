import { expect, test } from 'claude-code/testing'
import type { SessionUsage } from 'claude-code'

import { bar, CACHED, fit, MARK, span, width } from '../hooks/format'

const NOW = Date.parse('2026-12-06T12:00:00Z')
const WINDOW = 200_000

const band = (surface: 'terminal' | 'desktop', bodyColumns = 160) =>
  ({
    plugin: 'context-bar',
    surface,
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns, scroll: { offset: 0, bodyRows: 9 }, view: {} },
  }) as const

// What `$.session.usage()` answers: 41 % full, auto-compaction at 167k, a warm cache.
const usage = (tokens: number): SessionUsage =>
  ({
    startedAt: 0,
    context: {
      tokens,
      window: WINDOW,
      percent: Math.round((100 * tokens) / WINDOW),
      breakdown: {
        categories: [],
        isAutoCompactEnabled: true,
        autoCompactThreshold: 167_000,
        apiUsage: { input_tokens: 5000, output_tokens: 1, cache_read_input_tokens: 70_000, cache_creation_input_tokens: 10_000 },
      },
    },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 23.4, resetsAt: new Date(NOW + 130 * 60_000).toISOString() },
      { kind: 'seven_day', percentUsed: 70, resetsAt: new Date(NOW + 76 * 3_600_000).toISOString() },
    ],
    promptCache: { isWarm: true, expiresAt: NOW + 52 * 60_000, ttl: '1h' },
  }) as unknown as SessionUsage

test('the band shows fill, the auto-compact line, growth and cache', async ($, on) => {
  let tokens = 82_000
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: usage(tokens) }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('turn.complete', () => ({ text: '' }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  tokens = 85_000
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' })

  const ui = await $.ui.mount(band('terminal'))
  // 80k cached of 200k over 30 cells: 12 cyan cells, then one more in the level's colour (85k is 13 cells).
  const cells = await ui.findAll({ type: 'Text', text: /^█+$/ })
  expect(cells.map(c => [c.text.length, c.props.color])).toEqual([[12, CACHED], [1, 'green'], [1, MARK]])
  expect(await ui.find({ type: 'Text', text: /43%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /\+3k last turn/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /auto-compact/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /5h|7d/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^52m$/ })).toBeDefined()
  await ui.unmount()

  const rich = await $.ui.mount(band('desktop'))
  const svg = await rich.find({ type: 'Svg' })
  // 167k of 200k across 180 px: a one-pixel rect at x = 150.
  expect(String(svg?.props.source)).toContain(`<rect x="150" y="0" width="1" height="10" fill="${MARK}"/>`)
  await rich.unmount()
})

test('the line sits over the fill once the fill has passed it, and a narrow band keeps the bar', () => {
  const f = { tokens: 180_000, window: WINDOW, percent: 90 }
  const cells = bar(f, 167_000, 30)
  // 167k of 200k over 30 cells: the red cell is the 26th.
  expect(cells[1]).toEqual({ text: '█', color: MARK })
  expect(width(cells.slice(0, 1))).toBe(25)
  expect(width(cells)).toBe(30)
  // No threshold: no line.
  expect(bar(f, null, 30).some(s => s.color === MARK)).toBe(false)
  // A lapsed cache colours nothing.
  expect(bar(f, null, 30, 0).some(s => s.color === CACHED)).toBe(false)

  const b = { now: NOW, fill: f, compactAt: 167_000, growth: { base: null, delta: 4000 }, cache: null, cached: null }
  for (const columns of [200, 80, 50, 30, 16]) expect(width(fit(b, columns)) <= columns).toBe(true)
  expect(fit(b, 16).some(s => s.color === MARK)).toBe(true)
  expect(span(130 * 60_000)).toBe('2h10m')
})
