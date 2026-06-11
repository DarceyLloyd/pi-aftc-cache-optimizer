# pi-aftc-cache-optimizer

> Cache diagnostics for [pi](https://pi.dev) — dual hit rates, absolute splits, tool costs, and prefix-churn attribution in a 4-line dark-background footer.

[![GitHub release](https://img.shields.io/github/v/release/DarceyLloyd/pi-aftc-cache-optimizer)](https://github.com/DarceyLloyd/pi-aftc-cache-optimizer/releases/latest) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

```bash
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.0
```

See [Installation](#installation) below for all options (project-local, latest-track, source-dev, try-without-install).

---

## Preview

```
▏ MiniMax-M3 │ turn 98.8% · avg 98.5% │ 1M window
▏ IO ↑67 ↓11 │ 5.4K cached / 0 new │ $0.00070 · 1 turns
▏ 13 Tools · ~3.7Kt │ Skills 3 ~1.9Kt
▏ 🏷️ stable │ (main)
```

A single dark-background bar at the bottom of pi. Updated every TUI frame from live session data — no polling, no event timing issues.

---

## What each line shows

| # | Section | What you see |
|---|---------|--------------|
| **1** | **Model** | Model name + thinking level (e.g. `MiniMax-M3 · high`) |
|   | **Cache rates** | Two hit rates: `turn` (latest request) and `avg` (whole session) |
|   | **Context** | Context window size (e.g. `1M window`) |
| **2** | **I/O** | Total input ↑ and output ↓ tokens |
|   | **Cache split** | Absolute split for the last turn: `N cached / M new` |
|   | **Cost** | Total session cost + turn count |
| **3** | **Tools** | Active tool count + total prefix token budget |
|   | **Skills** | Count of skill/memory tools + their combined token cost |
| **4** | **Shape** | `stable` / `⚠ changed: tools` / `⚠ changed: system` / `no data yet` |
|   | **Branch** | Current git branch (e.g. `(main)`) |

When the cache prefix changes between turns, line 4 flags the reason:
`⚠ changed: tools` (tool schema changed) · `⚠ changed: system` (system prompt changed) · `⚠ changed: compaction` (session was compacted).

---

## The two hit rates

| Rate | Formula | Behavior |
|------|---------|----------|
| `turn XX%` | `cacheRead ÷ (cacheRead + input)` for the latest request | Volatile — spikes when the prefix is warm, drops when it changes |
| `avg XX%` | `Σ cacheRead ÷ (Σ cacheRead + Σ input)` across the whole session | Steady — smooths across all turns, survives compaction |

**Why `cacheRead + input`?** pi's `input` field is the new prompt tokens only, while `cacheRead` is the prefix tokens served from cache. The model actually processes both, so the true total prompt is their sum.

---

## Slash commands

| Command | What it does | When to use it |
|---------|--------------|---------------|
| `/cache-profile` | Per-tool token costs with bar charts, prefix shape hashes, system prompt size, churn analysis, cost summary | Find which tools bloat your prefix, audit your cache shape |
| `/cache-stats` | Turns, total input/output, cache read/write, hit rates, cost, prefix hashes, last churn reason | Get a complete picture of session cache performance |
| `/cache-footer` | Shows or hides the footer bar | Toggle off for more screen space, back on to see stats |
| `/cache-reset` | Zeros all accumulators — tokens, cost, turns, churn tracking | Benchmark a different prompt strategy |
| `/skill:cache-audit` | Teaches the model to audit its own cache — runs the commands and explains results | Let the model diagnose cache issues automatically |

---

## Installation

### From GitHub (recommended)

```bash
# Pinned to the v1.0.0 release tag — recommended for stability
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.0

# Or, track the latest commit on main (gets new features, can break)
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer
```

The package is cloned into `~/.pi/agent/git/github.com/DarceyLloyd/pi-aftc-cache-optimizer/` (global) or `.pi/git/github.com/DarceyLloyd/pi-aftc-cache-optimizer/` (project-local, see below).

Add `-l` to either command to install **project-local** (in `.pi/` of your current project) instead of globally (in `~/.pi/agent/`):

```bash
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.0 -l
```

### Try it without installing

```bash
pi -e git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.0
```

Loads the extension into a temporary directory for the current run only — nothing is written to your settings. Great for eval before committing.

### From a local clone (development / hacking on the source)

```bash
# If you've cloned the repo:
pi install ./pi-aftc-cache-optimizer -l

# Or with an absolute path:
pi install /w/Dev/pi-aftc-cache-optimizer
```

Local paths point at your working copy, so edits to `extensions/cache-optimizer.ts` are picked up after `/reload` in pi — no reinstall needed.

### Verifying installation

```bash
pi list
```

You should see `pi-aftc-cache-optimizer` listed under **User packages** (global) or **Project packages** (local). Then run `pi` and the footer should appear on the first turn.

### Upgrading

```bash
# If you installed a pinned tag (@v1.0.0), move to a newer tag:
pi install git:github.com/DarceyLloyd/pi-aftc-cache-optimizer@v1.0.1

# If you installed without a tag (tracking main), just update:
pi update --extensions

# Update pi itself separately:
pi update --self
```

### A note on pnpm / npm

If you use **pnpm** or **npm** for your own projects, that's totally separate from pi's package system — pi uses its own `pi install` command and stores packages in `~/.pi/agent/` (global) or `.pi/` (local). pnpm/npm/yarn are for your project's dependencies, not for pi extensions. The `package.json` in this repo exists only so pi can read the `pi` manifest — the package is currently distributed via **git** (no `npm publish` has happened yet).

---

## Usage

Start pi — the footer appears automatically:

```bash
pi
```

If you update the extension code, run `/reload` in pi to pick up changes.

### Console logging

After each turn:
```
[cache-optimizer] turn: 1.7k tok · in 668 (4.4K cached/0 new) · out 986 · $0.0030
```

Prefix churn:
```
[cache-optimizer] prefix churn: tools
[cache-optimizer] compaction — shape reset
```

---

## Reading the numbers

| Situation | turn | avg | Meaning |
|-----------|------|-----|---------|
| First turn | — | — | No data yet — normal |
| Stable prefix, 2+ turns | 70–95% | Climbing | Cache working well |
| After adding/removing skill | Drops | Drops slowly | Prefix changed; warms up over next turns |
| After compaction | Drops | Steady | Normal reset; aggregate survives |
| Both low | <30% | <30% | Something keeps breaking cache — check line 4 for ⚠ |

---

## Uninstallation

```bash
pi remove pi-aftc-cache-optimizer -l    # local
pi remove pi-aftc-cache-optimizer        # global
```

Then `/reload` or restart pi.

---

## How it works

- **Cache shape hashing** — system prompt + tool schemas hashed (FNV-1a) every turn; change detection tells you which part changed
- **Session accumulation** — tokens/cost/turns summed across the session; survives compaction so the aggregate rate stays steady
- **Footer rendering** — `setFooter()` with `theme.bg("customMessageBg")` dark background; renders every TUI frame from live data

## Requirements

- pi v0.79+
- A provider that reports `usage.cacheRead` and `usage.cacheWrite`

## License

MIT
