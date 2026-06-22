/**
 * pi-aftc-cache-optimizer
 *
 * Cache diagnostics footer for pi. Displays model, thinking level, dual
 * cache hit rates, absolute cache split, context window, tool costs,
 * prefix shape status, and git branch on a dark-background bar.
 *
 * Hit rate formula (matches Reasonix / OpenAI usage shape):
 *   hit% = cacheRead / input   (where input = total prompt tokens)
 *
 * Model/thinking come from session_start + model_select events (pi.model
 * can be undefined on early renders, so we capture from event contexts).
 */

import type { ExtensionAPI, ExtensionCommandContext, Theme } from "@earendil-works/pi-coding-agent";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { Component, TUI } from "@earendil-works/pi-tui";
import { truncateToWidth } from "@earendil-works/pi-tui";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CacheAccumulator {
    cacheRead: number;
    cacheWrite: number;
    input: number;       // total prompt tokens across the session
    output: number;
    cost: number;
    turns: number;
    lastTurnCacheRead: number;  // last turn only
    lastTurnCacheWrite: number;
    lastTurnInput: number;      // last turn only — total prompt tokens
}

interface PrefixShape {
    systemHash: string;
    toolsHash: string;
    prefixHash: string;
    toolSchemaTokens: number;
}

interface ModelInfo {
    name: string;
    reasoning: boolean;
    contextWindow: number;
    thinkingLevel: string;
}

// ---------------------------------------------------------------------------
// Hashing & shape
// ---------------------------------------------------------------------------

function shortHash(input: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, "0");
}

function estimateTokens(s: string): number { return s ? Math.ceil(s.length / 4) : 0; }

function captureShape(systemPrompt: string, tools: Array<{ name: string; description: string; parameters: unknown }>): PrefixShape {
    const sorted = [...tools].sort((a, b) => {
        if (a.name !== b.name) return a.name < b.name ? -1 : 1;
        if (a.description !== b.description) return a.description < b.description ? -1 : 1;
        return JSON.stringify(a.parameters) < JSON.stringify(b.parameters) ? -1 : 1;
    });
    const toolsJSON = JSON.stringify(sorted);
    return {
        systemHash: shortHash(systemPrompt),
        toolsHash: shortHash(toolsJSON),
        prefixHash: shortHash(JSON.stringify({ system: systemPrompt, tools: sorted })),
        toolSchemaTokens: estimateTokens(toolsJSON),
    };
}

function compareShape(prev: PrefixShape | null, cur: PrefixShape): { changed: boolean; reasons: string[] } {
    const reasons: string[] = [];
    if (!prev) return { changed: false, reasons: [] };
    if (prev.systemHash !== cur.systemHash) reasons.push("system");
    if (prev.toolsHash !== cur.toolsHash) reasons.push("tools");
    if (reasons.length === 0 && prev.prefixHash !== cur.prefixHash) reasons.push("unknown");
    return { changed: reasons.length > 0, reasons };
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function fmt(n: number): string {
    if (n < 1000) return n.toString();
    if (n < 10000) return (n / 1000).toFixed(1) + "K";
    if (n < 1000000) return Math.round(n / 1000) + "K";
    return (n / 1000000).toFixed(1) + "M";
}

// Hit rate: cached / (cached + input). The model's total prompt = new input
// (pi's input field) + cached prefix (cacheRead). pi's input is new tokens only;
// cacheRead is the prefix tokens served from cache. So denominator is the sum.
function hitRate(cached: number, input: number): string {
    const total = cached + input;
    if (total <= 0) return "—";
    return ((cached / total) * 100).toFixed(1) + "%";
}

// ---------------------------------------------------------------------------
// Footer component — 4 lines, dark background, rendered every TUI frame
// ---------------------------------------------------------------------------

class CacheFooter implements Component {
    private unsubscribeBranchChange?: () => void;

    constructor(
        private pi: ExtensionAPI,
        private tui: TUI,
        private theme: Theme,
        private footerData: { getGitBranch(): string | null; onBranchChange(cb: () => void): () => void },
        private getAcc: () => CacheAccumulator,
        private getChurn: () => string,
        private getModel: () => ModelInfo,
    ) {
        this.unsubscribeBranchChange = this.footerData.onBranchChange(() => this.tui.requestRender());
    }

    dispose(): void { this.unsubscribeBranchChange?.(); this.unsubscribeBranchChange = undefined; }
    invalidate(): void {}

    render(width: number): string[] {
        const w = Math.max(1, width);
        const a = this.getAcc();
        const m = this.getModel();
        const branch = this.footerData.getGitBranch();

        // Line 1: Model + cache rates + context window
        const hasTurns = a.turns > 0;
        const turnHit = hasTurns ? hitRate(a.lastTurnCacheRead, a.lastTurnInput) : "—";
        const aggHit = hasTurns ? hitRate(a.cacheRead, a.input) : "—";
        const modelName = m.name || "no model";
        const thinkSuffix = m.reasoning && m.thinkingLevel && m.thinkingLevel !== "off"
            ? ` · ${m.thinkingLevel}` : "";
        const ctxStr = m.contextWindow > 0 ? `${fmt(m.contextWindow)} window` : "—";

        // Line 2: IO + absolute split + cost
        const splitStr = a.lastTurnInput > 0
            ? `${fmt(a.lastTurnCacheRead)} cached / ${fmt(Math.max(0, a.lastTurnInput - a.lastTurnCacheRead))} new`
            : "no data";
        const costStr = a.cost > 0 ? `$${a.cost.toFixed(5)}` : "$0.00000";

        // Line 3: Tool count + token budget
        const tools = this.pi.getAllTools();
        const toolCosts = tools.map(t => ({
            name: t.name,
            tokens: estimateTokens(JSON.stringify({ name: t.name, description: t.description || "", parameters: (t as any).parameters || {} }))
        })).sort((a, b) => b.tokens - a.tokens);
        const totalTT = toolCosts.reduce((s, c) => s + c.tokens, 0);
        // Count skill-related tools (skill, memory, etc.) and their combined cost
        const skillTools = toolCosts.filter(c => /skill|memory/i.test(c.name));
        const skillCount = skillTools.length;
        const skillToks = skillTools.reduce((s, c) => s + c.tokens, 0);
        const skillInfo = skillCount > 0 ? `Skills ${skillCount} ~${fmt(skillToks)}t` : "";

        // Line 4: Shape status + churn + branch
        const churn = this.getChurn();
        const shapeLabel = !hasTurns
            ? "OK"
            : churn ? `⚠ changed: ${churn}` : "OK";
        const branchPart = branch ? ` │ ${branch}` : "";

        return [
            this.line(`▏ ${modelName}${thinkSuffix} │ Cache Turn ${turnHit} / AVG ${aggHit} │ ${ctxStr}`, w),
            this.line(`▏ IO ↑${fmt(a.input)} ↓${fmt(a.output)} │ ${splitStr} │ ${costStr} (${a.turns} turns)`, w),
            this.line(`▏ ${tools.length} Tools ~${fmt(totalTT)}t │ ${skillInfo}`, w),
            this.line(`▏ STATUS: ${shapeLabel}${branchPart}`, w),
        ];
    }

    private line(text: string, width: number): string {
        const truncated = truncateToWidth(text, width, "…", true);
        const padded = truncated + " ".repeat(Math.max(0, width - truncated.length));
        return this.theme.bg("customMessageBg", this.theme.fg("dim", padded));
    }
}

// ---------------------------------------------------------------------------
// Extension
// ---------------------------------------------------------------------------

export default function (pi: ExtensionAPI) {
    const acc: CacheAccumulator = {
        cacheRead: 0, cacheWrite: 0, input: 0, output: 0, cost: 0, turns: 0,
        lastTurnCacheRead: 0, lastTurnCacheWrite: 0, lastTurnInput: 0,
    };

    let lastShape: PrefixShape | null = null;
    let lastSysPrompt = "";
    let lastChurn = "";
    let active = true;
    const model: ModelInfo = { name: "", reasoning: false, contextWindow: 0, thinkingLevel: "" };

    // -----------------------------------------------------------------------
    // Footer lifecycle
    // -----------------------------------------------------------------------

    function show(ctx: { hasUI: boolean; ui: { setFooter: Function } }) {
        if (!ctx.hasUI) return;
        active = true;
        ctx.ui.setFooter((tui: TUI, theme: Theme, footerData: any) => {
            return new CacheFooter(pi, tui, theme, footerData, () => acc, () => lastChurn, () => model);
        });
    }

    function hide(ctx: { hasUI: boolean; ui: { setFooter: Function } }) {
        if (!ctx.hasUI) return;
        active = false;
        ctx.ui.setFooter(undefined);
    }

    // -----------------------------------------------------------------------
    // Events
    // -----------------------------------------------------------------------

    pi.on("session_start", async (_event, ctx) => {
        // Reset accumulators
        acc.cacheRead = acc.cacheWrite = acc.input = acc.output = acc.cost = acc.turns = 0;
        acc.lastTurnCacheRead = acc.lastTurnCacheWrite = acc.lastTurnInput = 0;
        lastShape = null; lastSysPrompt = ""; lastChurn = "";

        // Capture model from session context (ctx.model is available here)
        const m = (ctx as any).model;
        if (m) {
            model.name = m.name || m.id || "";
            model.reasoning = m.reasoning === true;
            model.contextWindow = m.contextWindow || 0;
        }

        show(ctx as any);
    });

    pi.on("model_select", async (event, _ctx) => {
        const m = (event as any).model;
        if (m) {
            model.name = m.name || m.id || "";
            model.reasoning = m.reasoning === true;
            model.contextWindow = m.contextWindow || 0;
        }
    });

    pi.on("thinking_level_select", async (event, _ctx) => {
        const lvl = (event as any).level;
        if (lvl) model.thinkingLevel = lvl;
    });

    pi.on("before_agent_start", async (event, _ctx) => {
        const sp = (event as any).systemPrompt || "";
        if (sp !== lastSysPrompt) lastSysPrompt = sp;
    });

    pi.on("message_end", async (event, _ctx) => {
        const msg = (event as any).message;
        if (msg.role !== "assistant") return;
        const usage = (msg as AssistantMessage).usage;
        if (!usage || usage.totalTokens === 0) return;

        // Accumulate session totals
        acc.cacheRead += usage.cacheRead;
        acc.cacheWrite += usage.cacheWrite;
        acc.input += usage.input;
        acc.output += usage.output;
        acc.cost += usage.cost.total;
        acc.turns++;

        // Snapshot last turn
        acc.lastTurnCacheRead = usage.cacheRead;
        acc.lastTurnCacheWrite = usage.cacheWrite;
        acc.lastTurnInput = usage.input;

        // Update model from message context (fallback)
        const m = (event as any).model;
        if (m) {
            model.name = model.name || m.name || m.id || "";
            model.reasoning = model.reasoning || m.reasoning === true;
            model.contextWindow = model.contextWindow || m.contextWindow || 0;
        }

        // Prefix shape churn detection
        const tools = pi.getAllTools();
        if (tools.length > 0) {
            const cur = captureShape(lastSysPrompt, tools.map(t => ({
                name: t.name, description: t.description || "", parameters: (t as any).parameters || {},
            })));
            const cmp = compareShape(lastShape, cur);
            lastShape = cur;
            if (cmp.changed) {
                lastChurn = cmp.reasons.join("+");
                console.log(`[cache-optimizer] prefix churn: ${lastChurn}`);
            }
        }
    });

    pi.on("session_compact", async () => {
        lastShape = null;
        lastChurn = "compaction";
        console.log("[cache-optimizer] compaction — shape reset");
    });

    pi.on("agent_end", async () => {
        if (acc.lastTurnInput === 0) return;
        const cr = acc.lastTurnCacheRead;
        const fresh = Math.max(0, acc.lastTurnInput - cr);
        const total = acc.lastTurnInput + acc.output;
        console.log(`[cache-optimizer] turn: ${fmt(total)} tok · in ${fmt(acc.lastTurnInput)} (${fmt(cr)} cached / ${fmt(fresh)} new) · out ${fmt(acc.output)} · $${acc.cost.toFixed(4)}`);
    });

    // -----------------------------------------------------------------------
    // Commands
    // -----------------------------------------------------------------------

    pi.registerCommand("cache-footer", {
        description: "Toggle the cache footer bar on/off",
        handler: async (_a: string, ctx: ExtensionCommandContext) => {
            if (active) { hide(ctx as any); ctx.ui.notify("Cache footer hidden.", "info"); }
            else { show(ctx as any); ctx.ui.notify("Cache footer shown.", "info"); }
        },
    });

    pi.registerCommand("cache-profile", {
        description: "Per-tool token costs, prefix shape, churn analysis",
        handler: async (_a: string, ctx: ExtensionCommandContext) => {
            const tools = pi.getAllTools();
            const costs = tools.map(t => ({
                name: t.name,
                tokens: estimateTokens(JSON.stringify({ name: t.name, description: t.description || "", parameters: (t as any).parameters || {} }))
            })).sort((a, b) => b.tokens - a.tokens);
            const total = costs.reduce((s, c) => s + c.tokens, 0);
            const max = costs.length > 0 ? costs[0].tokens : 1;
            const lines: string[] = [];
            lines.push(`Tool schema costs (${tools.length} tools, ~${fmt(total)} tok total):`);
            lines.push("");
            for (const c of costs) {
                const bar = "█".repeat(Math.min(30, max > 0 ? Math.round((c.tokens / max) * 30) : 0));
                const pc = total > 0 ? ((c.tokens / total) * 100).toFixed(1) + "%" : "";
                lines.push(`  ${c.name.padEnd(22)} ~${String(c.tokens).padStart(4)} tok ${pc.padStart(6)} ${bar}`);
            }
            lines.push("");
            lines.push("Cache prefix shape:");
            const sysPrompt = ctx.getSystemPrompt();
            const shape = captureShape(sysPrompt, tools.map(t => ({
                name: t.name, description: t.description || "", parameters: (t as any).parameters || {},
            })));
            lines.push(`  system hash:  ${shape.systemHash}  (${fmt(sysPrompt.length)} chars)`);
            lines.push(`  tools hash:   ${shape.toolsHash}  (~${shape.toolSchemaTokens} tok)`);
            lines.push(`  prefix hash:  ${shape.prefixHash}`);
            lines.push(`  est. prefix:  ~${fmt(sysPrompt.length / 4 + shape.toolSchemaTokens)} tok`);
            if (lastShape && lastShape.prefixHash !== shape.prefixHash) {
                const diff = compareShape(lastShape, shape);
                lines.push("");
                lines.push(`  ⚠ prefix changed: ${diff.reasons.join("+")}`);
            }
            lines.push("");
            lines.push(`Turns: ${acc.turns} │ Cost: $${acc.cost.toFixed(6)}`);
            lines.push(`Aggregate hit: ${hitRate(acc.cacheRead, acc.input)}`);
            lines.push(`Last turn: ${fmt(acc.lastTurnInput)} in (${fmt(acc.lastTurnCacheRead)} cached / ${fmt(Math.max(0, acc.lastTurnInput - acc.lastTurnCacheRead))} new) / ${fmt(acc.output)} out`);
            if (ctx.hasUI) await ctx.ui.select("Cache profile", lines, { timeout: 60000 });
        },
    });

    pi.registerCommand("cache-stats", {
        description: "Session cache diagnostics and cost breakdown",
        handler: async (_a: string, ctx: ExtensionCommandContext) => {
            const lines: string[] = [];
            lines.push("Session cache statistics");
            lines.push("═══════════════════════");
            lines.push(`  turns:              ${acc.turns}`);
            lines.push(`  total input:        ${fmt(acc.input)}`);
            lines.push(`  total output:       ${fmt(acc.output)}`);
            lines.push(`  total cache read:   ${fmt(acc.cacheRead)}`);
            lines.push(`  total cache write:  ${fmt(acc.cacheWrite)}`);
            lines.push(`  aggregate hit rate: ${hitRate(acc.cacheRead, acc.input)}`);
            lines.push("");
            lines.push(`  last turn input:    ${fmt(acc.lastTurnInput)}`);
            lines.push(`  last turn cached:   ${fmt(acc.lastTurnCacheRead)}`);
            lines.push(`  last turn hit rate: ${hitRate(acc.lastTurnCacheRead, acc.lastTurnInput)}`);
            lines.push("");
            lines.push(`  total cost:         $${acc.cost.toFixed(6)}`);
            if (lastShape) {
                lines.push("");
                lines.push(`  system hash:  ${lastShape.systemHash}`);
                lines.push(`  tools hash:   ${lastShape.toolsHash}`);
                lines.push(`  prefix hash:  ${lastShape.prefixHash}`);
                lines.push(`  tool tokens:  ~${lastShape.toolSchemaTokens}`);
            }
            if (lastChurn) { lines.push(""); lines.push(`  last churn:   ${lastChurn}`); }
            if (ctx.hasUI) await ctx.ui.select("Cache statistics", lines, { timeout: 60000 });
        },
    });

    pi.registerCommand("cache-reset", {
        description: "Reset session cache accumulators (debugging)",
        handler: async (_a: string, ctx: ExtensionCommandContext) => {
            acc.cacheRead = acc.cacheWrite = acc.input = acc.output = acc.cost = acc.turns = 0;
            acc.lastTurnCacheRead = acc.lastTurnCacheWrite = acc.lastTurnInput = 0;
            lastShape = null; lastChurn = "";
            ctx.ui.notify("Cache accumulators reset", "info");
        },
    });

    console.log("[cache-optimizer] loaded — /cache-profile, /cache-stats, /cache-reset, /cache-footer");
}
