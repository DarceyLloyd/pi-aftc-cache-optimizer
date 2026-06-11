# pi-aftc-cache-optimizer

Cache diagnostics for [pi](https://pi.dev). A 4-line footer that shows your dual hit rates, absolute cache splits, tool/skill costs, and prefix-shape churn in real time.

[![GitHub release](https://img.shields.io/github/v/release/DarceyLloyd/pi-aftc-cache-optimizer)](https://github.com/DarceyLloyd/pi-aftc-cache-optimizer/releases/latest) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

## Preview

```
▏ MiniMax-M3 │ turn 98.8% · avg 98.5% │ 1M window
▏ IO ↑67 ↓11 │ 5.4K cached / 0 new │ $0.00070 · 1 turns
▏ 13 Tools · ~3.7Kt │ Skills 3 ~1.9Kt
▏ 🏷️ stable │ (main)
```

A single dark-background bar at the bottom of pi. Updated every TUI frame from live session data — no polling, no event timing issues.

### What the four lines show

| Line | Content |
|------|---------|
| **1** | Model + thinking level, **turn** hit rate (latest request), **avg** hit rate (whole session), context window |
| **2** | Total input ↑ and output ↓ tokens, absolute cache split for the last turn (`N cached / M new`), total cost, turn count |
| **3** | Active tool count + their total prefix token cost, skill/memory tool count + their token cost |
| **4** | Prefix shape status (`stable` / `⚠ changed: tools` / `⚠ changed: system` / `⚠ changed: compaction`), current git branch |

The **turn** rate is volatile (spikes when the prefix is warm, drops when it changes). The **avg** rate is steady and survives compaction, so it's the one to watch long-term.

### The two hit rates

| Rate | Formula | What it tells you |
|------|---------|-------------------|
| `turn` | `cacheRead ÷ (cacheRead + input)` for the latest request | Is *this* turn cached? |
| `avg` | `Σ cacheRead ÷ Σ(cacheRead + input)` across the session | How well is caching working overall? |

`input` in pi's usage is the *new* prompt tokens only; `cacheRead` is the prefix served from cache. The model actually processes both, so the true total prompt is their sum.

## Slash commands

| Command | What it does |
|---------|--------------|
| `/cache-profile` | Per-tool token costs with bar charts, prefix shape hashes, system prompt size, churn analysis |
| `/cache-stats` | Turns, I/O, cache read/write, hit rates, cost, prefix hashes, last churn reason |
| `/cache-footer` | Show or hide the footer bar |
| `/cache-reset` | Zero all accumulators (tokens, cost, turns, churn) — for benchmarking a fresh strategy |
| `/skill:cache-audit` | Teaches the model to audit its own cache and explain the results |

## Install

```bash
# Pinned to a release tag — recommended for stability
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.0-1
```

Add `-l` to install **project-local** (in `.pi/`) instead of globally (in `~/.pi/agent/`):

```bash
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.0-1 -l
```

### Try it without installing

```bash
pi -e git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.0-1
```

Loads the extension into a temp dir for the current run only — nothing written to your settings.

### From a local clone (dev)

```bash
pi install /w/Dev/pi-aftc-cache-optimizer -l
```

Edits to `extensions/cache-optimizer.ts` are picked up by `/reload` — no reinstall needed.

### Verify

```bash
pi list
```

You should see `pi-aftc-cache-optimizer` under **User packages** (global) or **Project packages** (local). Then run `pi` and the footer appears on the first turn.

## Update

Pick the pattern that matches how you originally installed.

### If you installed a pinned tag (the default)

Re-run `pi install` with the new tag. That updates the ref in your settings and reconciles the clone.

```bash
# v1.0.0-1 -> v1.0.1
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.1

# v1.0.0 -> v2.0.0 (major bump — check the release notes first)
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v2.0.0
```

Add `-l` if you installed locally.

### If you want "always the latest release"

There is no auto-track-latest-tag mode in pi for git packages — refs must be pinned. The closest is to re-run the install pointing at the new tag each time you want to update. To find the latest tag:

```bash
gh release list --repo DarceyLloyd/pi-aftc-cache-optimizer --limit 1
# or visit https://github.com/DarceyLloyd/pi-aftc-cache-optimizer/releases/latest
```

### If you installed from a local clone (dev)

```bash
cd /w/Dev/pi-aftc-cache-optimizer
git pull
```

Then `/reload` in pi.

## Uninstall

```bash
pi remove pi-aftc-cache-optimizer      # global
pi remove pi-aftc-cache-optimizer -l   # local
```

Then `/reload` or restart pi.

## Reading the numbers

| Situation | `turn` | `avg` | Meaning |
|-----------|--------|-------|---------|
| First turn | — | — | No data yet — normal |
| Stable prefix, 2+ turns | 70–95% | Climbing | Cache working well |
| After adding/removing a skill | Drops | Drops slowly | Prefix changed; warms up over the next few turns |
| After compaction | Drops | Steady | Normal reset; aggregate survives |
| Both low | <30% | <30% | Something keeps breaking cache — check line 4 for the ⚠ reason |

## Console logging

After each turn, you'll also see in the console:

```
[cache-optimizer] turn: 1.7k tok · in 668 (4.4K cached/0 new) · out 986 · $0.0030
[cache-optimizer] prefix churn: tools
[cache-optimizer] compaction — shape reset
```

## Requirements

- pi v0.79+
- A provider that reports `usage.cacheRead` and `usage.cacheWrite`

## License

[MIT](./LICENSE)
