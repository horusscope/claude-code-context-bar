# context-bar

A Claude Code mod: a band above the prompt showing how full the context window is.

```
context ████████████░░░░░░░░░░░░░░░░░░ 41% · 82k of 200k · 59% left
```

The bar is green below 65 %, yellow from 65 %, red from 85 %. It refreshes at session start, after every tool call, at the end of each turn and after a compaction. The figures are the ones the session already holds from its last API response, so the mod makes no extra requests.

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
