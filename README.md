# context-bar

A Claude Code mod: a band above the prompt showing how full the context window is.

```
context █████████████░░░░░░░░░░░░█░░░░ 43% · 85k of 200k · +3k last turn │ cache 52m
```

- **Fill:** the part the prompt cache holds is cyan; the rest is green below 65 %, yellow from 65 %, red from 85 %. Once the cache lapses the cyan goes.
- **Auto-compact line:** a red mark on the bar at the token count where auto-compaction runs (one whole red cell in the terminal, a one-pixel line in the desktop app). Absent while auto-compaction is off.
- **Growth:** what the last turn added to the context.
- **Prompt cache:** time until the cache lapses, or `cold`.

When the terminal is narrow the optional parts drop out first and the bar shortens last. The band refreshes at session start, after every tool call, at the end of each turn and after a compaction. Every figure is one the session already holds, so the mod makes no extra requests.

## Install

At the prompt of a terminal session:

```
/plugin install context-bar --marketplace horusscope/claude-code-context-bar
```

Answer `y` to add the marketplace, then pick a scope (user scope is first; Enter takes it).

From a shell:

```
claude plugin install context-bar --marketplace horusscope/claude-code-context-bar
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `horusscope/claude-code-context-bar`, then Add plugin.

## License

GPL-2.0. See [LICENSE](LICENSE).

The growth, cache and auto-compact readouts follow ideas from [ccOverhead](https://github.com/shengyy/ccoverhead) (MIT); the code here is written separately.
