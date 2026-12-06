import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Fill } from '../types'

// The figures are the ones the engine already holds from the last API response
// (the plain $.session.usage() call: no request, no token counting).
const fill = atom({ plugin: 'context-bar', key: 'fill' } as const, null)
const CELLS = 30

const refresh = async ($: any) => {
  try {
  const { context } = await $.session.usage()
  const next: Fill | null =
    context.tokens === undefined
      ? null
      : { tokens: context.tokens, window: context.window, percent: context.percent ?? Math.round((100 * context.tokens) / context.window) }
  await update($, fill, () => next)
  } catch {
    // the bar never gets in the way of a tool call or a compaction
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await refresh($)
    return r
  })
  // inside a long turn: after every tool call (each one follows a response, so the figure has moved)
  on('tool.call', async ($, e, next) => {
    const r = await next(e)
    await refresh($)
    return r
  })
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    await refresh($)
    return r
  })
  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    await refresh($)
    return r
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const f = await read($, fill)
    if (e.props.hasSurvey || f === null) {
      return next(e)
    }
    const { Box, Text } = $.ui.resolve(e)
    const used = Math.max(0, Math.min(CELLS, Math.round((f.percent / 100) * CELLS)))
    const color = f.percent >= 85 ? 'red' : f.percent >= 65 ? 'yellow' : 'green'
    const k = (n: number) => (n >= 1000 ? Math.round(n / 1000) + 'k' : String(n))

    return (
      <Box>
        <Text dimColor>context </Text>
        <Text color={color}>{'█'.repeat(used)}</Text>
        <Text dimColor>{'░'.repeat(CELLS - used)}</Text>
        <Text color={color}> {f.percent}%</Text>
        <Text dimColor> · {k(f.tokens)} of {k(f.window)} · {100 - f.percent}% left</Text>
      </Box>
    )
  })
}
