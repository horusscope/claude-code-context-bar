export type Fill = { tokens: number; window: number; percent: number }
// The context total at the end of the turn before last (`base`) and what the last turn added (`delta`).
export type Growth = { base: number | null; delta: number | null }
// The main conversation's prompt cache: warm or not, and when it lapses (ms, `$.clock.now()`'s scale).
export type Cache = { isWarm: boolean; expiresAt?: number }

declare module 'claude-code' {
  interface PluginState {
    'context-bar': {
      fill: Fill | null
      // The token count at which auto-compaction runs; null while it is off or unknown.
      compactAt: number | null
      growth: Growth
      cache: Cache | null
      // Input tokens of the last main-conversation request that the prompt cache now holds (read or written).
      cached: number | null
    }
  }
}
