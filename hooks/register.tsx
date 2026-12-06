// context-bar: a band above the prompt showing how full the context window is, with a red line where
// auto-compaction runs, what the last turn added and prompt-cache warmth.
// Every figure is one the engine already holds: no requests, no token counting, no files.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionPromptCache, SessionUsage, Timer } from 'claude-code'

import type { Cache, Fill, Growth } from '../types'
import { barSvg, fit, tail, warmTokens } from './format'
import type { Seg } from './format'

const fill = atom({ plugin: 'context-bar', key: 'fill' } as const, null as Fill | null)
const compactAt = atom({ plugin: 'context-bar', key: 'compactAt' } as const, null as number | null)
const growth = atom({ plugin: 'context-bar', key: 'growth' } as const, { base: null, delta: null } as Growth)
const cache = atom({ plugin: 'context-bar', key: 'cache' } as const, null as Cache | null)
const cached = atom({ plugin: 'context-bar', key: 'cached' } as const, null as number | null)

// Countdowns show whole minutes; redraw twice a minute so they never lag far.
const TICK_MS = 30_000
let tick: Timer | undefined

const toFill = (c: SessionUsage['context']): Fill | null =>
  c.tokens === undefined || !c.window ? null : { tokens: c.tokens, window: c.window, percent: c.percent ?? Math.round((100 * c.tokens) / c.window) }

const toCache = (c: SessionPromptCache | undefined): Cache | null =>
  c === undefined ? null : { isWarm: c.isWarm, ...(c.expiresAt !== undefined && { expiresAt: c.expiresAt }) }

// Reads the engine's figures. `deep` also asks for /context's local summary, which carries the
// auto-compaction threshold (counted locally: no request); the plain call is the one used inside a turn.
// Never throws: the bar must not get in the way of a tool call, a turn or a compaction.
async function refresh($: EngineInterface, deep: boolean): Promise<Fill | null> {
  try {
    let usage: SessionUsage | undefined
    if (deep) {
      try {
        usage = await $.session.usage({ breakdown: 'summary' })
        const b = usage.context.breakdown
        if (b) await update($, compactAt, () => (b.isAutoCompactEnabled ? (b.autoCompactThreshold ?? null) : null))
        // The live window's last response: what it read from or wrote to the cache is what the cache holds.
        const u = b?.apiUsage
        await update($, cached, () => (u ? u.cache_read_input_tokens + u.cache_creation_input_tokens : null))
      } catch {
        // a host that cannot give the breakdown: keep the last threshold
      }
    }
    usage ??= await $.session.usage()
    const next = toFill(usage.context)
    await update($, fill, () => next)
    await update($, cache, () => toCache(usage.promptCache))
    return next
  } catch {
    return null
  }
}

// Growth starts over: at the session's start, after /clear and after a compaction.
async function rebase($: EngineInterface, f: Fill | null) {
  try {
    await update($, growth, () => ({ base: f?.tokens ?? null, delta: null }))
  } catch {
    // no growth figure
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await rebase($, await refresh($, true))
    try {
      tick?.cancel()
      tick = $.clock.every(TICK_MS, () => $.ui.invalidate('ui.render'))
    } catch {
      // no countdown redraws
    }
    return r
  })

  // /clear, /resume and /branch start another conversation without a new session.start.
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    try {
      return await next(e)
    } finally {
      await rebase($, await refresh($, true))
    }
  })

  // Inside a long turn: after every tool call (each one follows a response, so the figure has moved).
  on('tool.call', async ($, e, next) => {
    const r = await next(e)
    await refresh($, false)
    return r
  })

  // Each main-conversation request: how much of its input the cache now holds, so the bar's cached part
  // keeps up inside a long turn. Passed on unchanged.
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    try {
      const u = r.usage
      if (u && e.agentId === undefined) await update($, cached, () => u.cache_read_input_tokens + u.cache_creation_input_tokens)
    } catch {
      // keep the last figure
    }
    return r
  })

  // The end of a main-conversation turn: what it added to the context.
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    const f = await refresh($, true)
    if (e.agentId === undefined && f !== null) {
      try {
        await update($, growth, g => ({ base: f.tokens, delta: g.base !== null && f.tokens >= g.base ? f.tokens - g.base : null }))
      } catch {
        // no growth figure
      }
    }
    return r
  })

  // The engine's own measurement, pushed after each turn.
  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    try {
      const f = toFill(e.context)
      if (f !== null) await update($, fill, () => f)
      await update($, cache, () => toCache(e.promptCache))
    } catch {
      // keep the last figures
    }
    return r
  })

  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    const f = await refresh($, true)
    if (e.agentId === undefined && e.trigger !== 'precompute') await rebase($, f)
    return r
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const f = await read($, fill)
    if (e.props.hasSurvey || f === null) {
      return next(e)
    }
    const band = {
      now: await $.clock.now(),
      fill: f,
      compactAt: await read($, compactAt),
      growth: await read($, growth),
      cache: await read($, cache),
      cached: await read($, cached),
    }
    const texts = (Text: any, segs: Seg[]) =>
      segs.map((s, i) => (
        <Text key={String(i)} color={s.color} backgroundColor={s.bg} dimColor={s.dim}>
          {s.text}
        </Text>
      ))

    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box>
          <Text wrap="truncate-end">{texts(Text, fit(band, e.props.bodyColumns))}</Text>
        </Box>
      )
    }
    // Elsewhere the bar is a drawing, so the auto-compaction line is a true one-pixel line.
    const { Box, Text, Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" alignItems="center" gap={1}>
        <Text dimColor>context</Text>
        <Svg {...barSvg(f, band.compactAt, warmTokens(band))} />
        <Text>{texts(Text, tail(band))}</Text>
      </Box>
    )
  })
}
