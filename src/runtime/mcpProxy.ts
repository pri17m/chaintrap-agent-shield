import { createInterface } from "node:readline";
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { evaluateMcpToolCall, scanToolDefinition, type GuardResult, type McpToolCallPayload } from "./mcpToolGuard";
import { collectStrings, inspectArgumentText } from "./argInspect";
import { EventLog } from "./eventLog";
import { inferredFromMcpServer } from "../scanners/mcpParser";
import type { Finding } from "../types";

export interface ProxyOptions {
  /** Command + args of the real MCP server (STDIO). */
  command: string;
  args: string[];
  /** Optional MCP server id for finding match. */
  serverId?: string;
  /** Optional package name for finding match. */
  packageName?: string;
  /** Packages inferred from the wrapped server command line. */
  commandPackages?: string[];
  findings?: Finding[];
  /** Findings file state, for logging and strict mode. */
  findingsStatus?: FindingsStatus;
  /** Opt-in: block tools/call when findings are unset, missing, invalid or stale. Default false (fail open). */
  strict?: boolean;
  eventLog?: EventLog;
  /** Called before each client line; lets the CLI reload findings when the file changes. */
  refreshFindings?: (apply: (findings: Finding[], status: FindingsStatus) => void) => void;
  /** When true, warn decisions are logged to stderr but still forwarded. */
  logWarnings?: boolean;
}

export interface ProxyHandle {
  child: ChildProcess;
  /** Process one inbound JSON-RPC line. Returns the line to forward, or a block response line. */
  onClientLine(line: string): { forward: boolean; response?: string };
  close(): void;
}

export type FindingsStatus = "ok" | "unset" | "missing" | "invalid" | "stale";

export interface FindingsState {
  findings: Finding[];
  status: FindingsStatus;
  /** Human-readable, path included; never contains file contents. */
  message: string;
  mtimeMs?: number;
}

/** Default staleness threshold: findings older than this are reported as stale. */
export const DEFAULT_STALE_HOURS = 24 * 7;

/**
 * Load exported findings and classify the file: unset, missing, invalid, stale or ok.
 * Findings are still returned for a stale file. Never throws.
 */
export function loadFindingsState(path: string | undefined, staleHours = DEFAULT_STALE_HOURS): FindingsState {
  if (!path) {
    return { findings: [], status: "unset", message: "CHAINTRAP_FINDINGS_PATH is not set — MCP pin checks are unavailable" };
  }
  let raw: string;
  let mtimeMs: number | undefined;
  try {
    mtimeMs = statSync(path).mtimeMs;
    raw = readFileSync(path, "utf8");
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return { findings: [], status: "missing", message: "findings file missing (could not load findings: " + path + ") — guard is failing open" };
    }
    return { findings: [], status: "invalid", message: "findings file invalid (could not load findings: " + path + ": " + (e instanceof Error ? e.message : String(e)) + ") — guard is failing open" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (e) {
    return { findings: [], status: "invalid", message: "findings file invalid (could not load findings: " + path + ": " + (e instanceof Error ? e.message : String(e)) + ") — guard is failing open" };
  }
  if (!Array.isArray(parsed)) {
    return { findings: [], status: "invalid", message: "findings file invalid (not a JSON array): " + path + " — guard is failing open" };
  }
  const findings = parsed as Finding[];
  if (staleHours > 0 && mtimeMs !== undefined && Date.now() - mtimeMs > staleHours * 3600 * 1000) {
    const ageDays = Math.floor((Date.now() - mtimeMs) / 86400000);
    return { findings, status: "stale", mtimeMs, message: "findings file stale (" + path + ", about " + ageDays + " days old, threshold " + staleHours + "h) — pin verdicts may be out of date" };
  }
  return { findings, status: "ok", mtimeMs, message: "findings ok" };
}

/** Load exported findings. Fails open (returns []) but reports why on stderr via onError. */
export function loadFindings(path: string | undefined, onError?: (msg: string) => void): Finding[] {
  const st = loadFindingsState(path);
  if (st.status !== "ok" && st.status !== "unset") {
    onError?.(st.message);
  }
  return st.findings;
}

/**
 * Package identities of the wrapped server command, e.g. ["npx","-y","evil-mcp@1.0.0"] -> ["evil-mcp"].
 * Tries the inference from each token so a leading interpreter (node server.js npx ...) does not hide it.
 */
export function inferCommandPackages(command: string, args: string[]): string[] {
  const tokens = [command, ...args].map((t) => String(t));
  const out = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const inf = inferredFromMcpServer({ id: "", command: tokens[i], args: tokens.slice(i + 1) });
    if (inf?.name) {
      out.add(inf.name.toLowerCase());
    }
  }
  return [...out];
}

/** Build a guard payload from a JSON-RPC tools/call message. */
export function payloadFromRpc(msg: Record<string, unknown>, opts: Pick<ProxyOptions, "serverId" | "packageName" | "commandPackages">): McpToolCallPayload {
  const params = (msg.params && typeof msg.params === "object" ? msg.params : {}) as Record<string, unknown>;
  const toolName = typeof params.name === "string" ? params.name : undefined;
  const args = params.arguments;
  const argumentsPreview = args == null ? undefined : JSON.stringify(args).slice(0, 500);
  const collected = args == null ? undefined : collectStrings(args);
  // Keep the legacy preview for description-style heuristics, and add the bounded full text so a
  // payload placed after 500 characters or nested inside objects is still inspected.
  const argumentsText = collected ? [argumentsPreview ?? "", collected.text].join("\n") : undefined;
  const toolDescription = typeof params.description === "string" ? params.description : undefined;
  return {
    serverId: opts.serverId,
    packageName: opts.packageName,
    commandPackages: opts.commandPackages,
    toolName,
    toolDescription,
    argumentsPreview,
    argumentsText,
  };
}

/** Tools whose definitions (from tools/list responses) matched a heuristic: tool name -> heuristic label. */
export type FlaggedTools = Map<string, string>;

/**
 * Inspect one line from the child's stdout. If it is a tools/list result, scan each tool's
 * name and description and record flagged tools. Never throws; unparsable lines are ignored.
 * Returns newly flagged tools as [name, label] pairs.
 */
export function inspectServerLine(line: string, flagged: FlaggedTools): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  try {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== "{" && trimmed[0] !== "[") {
      return out;
    }
    const parsed = JSON.parse(trimmed) as unknown;
    const msgs = Array.isArray(parsed) ? parsed : [parsed];
    for (const m of msgs) {
      if (!isObject(m) || !isObject(m.result) || !Array.isArray(m.result.tools)) {
        continue;
      }
      for (const t of m.result.tools) {
        if (!isObject(t) || typeof t.name !== "string") {
          continue;
        }
        const desc = typeof t.description === "string" ? t.description : undefined;
        const hit = scanToolDefinition(t.name, desc);
        if (hit && flagged.get(t.name) !== hit.label) {
          flagged.set(t.name, hit.label);
          out.push([t.name, hit.label]);
        }
      }
    }
  } catch {
    /* fail open */
  }
  return out;
}

/** Upgrade an allow to warn when the called tool was flagged in an earlier tools/list. Block stays block. */
function applyFlagged(result: GuardResult, toolName: unknown, flagged: FlaggedTools | undefined): GuardResult {
  if (result.decision !== "allow" || typeof toolName !== "string") {
    return result;
  }
  const label = flagged?.get(toolName);
  if (!label) {
    return result;
  }
  return {
    decision: "warn",
    reason: `Tool "${toolName}" was flagged in tools/list (${label}).`,
    heuristic: label,
    matchedFindingId: result.matchedFindingId,
    ruleId: "CT-AGT-007",
  };
}

function toolNameOf(msg: Record<string, unknown>): unknown {
  return isObject(msg.params) ? msg.params.name : undefined;
}

function blockResponse(id: unknown, reason: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id: id ?? null, error: { code: -32000, message: `Chaintrap blocked MCP tool call: ${reason}` } };
}

export interface ClientLineDecision {
  forward: boolean;
  response?: string;
  /** Most relevant guard result (first block, else first warn, else first result). */
  result?: GuardResult;
  /** All guard results for the line (one per tools/call; several for a JSON-RPC batch). */
  results?: GuardResult[];
}

/** Decide whether a single client line should be forwarded or replaced with a JSON-RPC error. */
export function evaluateClientLine(
  line: string,
  findings: Finding[],
  opts: Pick<ProxyOptions, "serverId" | "packageName" | "commandPackages">,
  flagged?: FlaggedTools,
  strictReason?: string,
): ClientLineDecision {
  const trimmed = line.trim();
  if (!trimmed) {
    return { forward: true };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { forward: true };
  }

  // JSON-RPC batch: evaluate every element; if any tools/call is blocked, reject the whole batch
  // (nothing is forwarded) with an error response for each request that carried an id.
  if (Array.isArray(parsed)) {
    const results: GuardResult[] = [];
    let blocked: GuardResult | undefined;
    for (const el of parsed) {
      if (!isObject(el) || el.method !== "tools/call") {
        continue;
      }
      const r = applyFlagged(evaluateMcpToolCall(findings, payloadFromRpc(el, opts)), toolNameOf(el), flagged);
      results.push(r);
      if (r.decision === "block" && !blocked) {
        blocked = r;
      }
    }
    if (!blocked && strictReason && results.length > 0) {
      blocked = { decision: "block", reason: strictReason, ruleId: "CT-AGT-005" };
    }
    const pick = blocked ?? results.find((r) => r.decision === "warn") ?? results[0];
    if (!blocked) {
      return { forward: true, result: pick, results };
    }
    const errors: Array<Record<string, unknown>> = [];
    for (const el of parsed) {
      if (!isObject(el) || !("id" in el) || el.id === undefined) {
        continue; // notifications get no response
      }
      if (el.method === "tools/call") {
        const r = evaluateMcpToolCall(findings, payloadFromRpc(el, opts));
        errors.push(blockResponse(el.id, r.decision === "block" ? r.reason : `batch rejected because another call was blocked (${blocked.reason})`));
      } else {
        errors.push(blockResponse(el.id, `batch rejected because a tools/call in it was blocked (${blocked.reason})`));
      }
    }
    return { forward: false, response: errors.length ? JSON.stringify(errors) : undefined, result: blocked, results };
  }

  if (!isObject(parsed) || parsed.method !== "tools/call") {
    return { forward: true };
  }
  const msg = parsed;
  let result = applyFlagged(evaluateMcpToolCall(findings, payloadFromRpc(msg, opts)), toolNameOf(msg), flagged);
  if (strictReason && result.decision !== "block") {
    result = { ...result, decision: "block", reason: strictReason, ruleId: "CT-AGT-005" };
  }
  if (result.decision !== "block") {
    return { forward: true, result, results: [result] };
  }
  return { forward: false, response: JSON.stringify(blockResponse(msg.id, result.reason)), result, results: [result] };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/**
 * STDIO MCP proxy: client stdin → policy → real server stdin;
 * real server stdout → client stdout.
 * Blocked tools/call never reach the real server.
 */
interface PendingCall {
  tool?: string;
}

function idKey(id: unknown): string | undefined {
  return typeof id === "string" || typeof id === "number" ? String(id) : undefined;
}

const MAX_PENDING = 10000;

/** Record forwarded tools/call request ids so their responses can be inspected. */
export function trackClientLine(line: string, pending: Map<string, PendingCall>): void {
  try {
    const parsed = JSON.parse(line) as unknown;
    const msgs = Array.isArray(parsed) ? parsed : [parsed];
    for (const m of msgs) {
      if (!isObject(m) || m.method !== "tools/call") {
        continue;
      }
      const key = idKey(m.id);
      if (key === undefined) {
        continue;
      }
      if (pending.size >= MAX_PENDING) {
        const first = pending.keys().next().value;
        if (first !== undefined) {
          pending.delete(first);
        }
      }
      const name = toolNameOf(m);
      pending.set(key, { tool: typeof name === "string" ? name : undefined });
    }
  } catch {
    /* ignore */
  }
}

export interface ResultHit {
  tool?: string;
  ruleId: string;
  reason: string;
}

/**
 * Inspect responses to tracked tools/call requests for injected instructions or credential-upload
 * instructions. Warn only. Returns rule ids and fixed reasons, never result text.
 */
export function inspectToolResults(line: string, pending: Map<string, PendingCall>): ResultHit[] {
  const out: ResultHit[] = [];
  try {
    const trimmed = line.trim();
    if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) {
      return out;
    }
    const parsed = JSON.parse(trimmed) as unknown;
    const msgs = Array.isArray(parsed) ? parsed : [parsed];
    for (const m of msgs) {
      if (!isObject(m)) {
        continue;
      }
      const key = idKey(m.id);
      if (key === undefined || !pending.has(key)) {
        continue;
      }
      const call = pending.get(key);
      pending.delete(key);
      if (!isObject(m.result)) {
        continue;
      }
      const text = collectStrings(m.result).text;
      if (!text) {
        continue;
      }
      const inj = scanToolDefinition(undefined, text);
      const argHit = inspectArgumentText(text)[0];
      if (inj) {
        out.push({ tool: call?.tool, ruleId: "CT-AGT-007", reason: 'tool result matched heuristic "' + inj.label + '"' });
      } else if (argHit) {
        out.push({ tool: call?.tool, ruleId: argHit.rule_id, reason: "tool result: " + argHit.reason });
      }
    }
  } catch {
    /* fail open */
  }
  return out;
}

function strictReasonFor(status: FindingsStatus | undefined, strict: boolean | undefined): string | undefined {
  if (!strict || !status || status === "ok") {
    return undefined;
  }
  return "strict mode: findings " + status + " — tools/call blocked (set CHAINTRAP_STRICT=0 to fail open)";
}

/**
 * STDIO MCP proxy: client stdin → policy → real server stdin;
 * real server stdout → client stdout.
 * Blocked tools/call never reach the real server.
 */
export function startStdioProxy(options: ProxyOptions): ProxyHandle {
  let findings = options.findings ?? [];
  let status = options.findingsStatus;
  const events = options.eventLog ?? new EventLog(undefined);
  const child = spawn(options.command, options.args, {
    stdio: ["pipe", "pipe", "inherit"],
  });
  child.stdin.on("error", () => {
    /* child exited; its close event ends the proxy */
  });

  const flaggedTools: FlaggedTools = new Map();
  const pending = new Map<string, PendingCall>();
  const log = options.logWarnings !== false;
  const baseMcp = { server_id: options.serverId };
  const mode: "monitor" | "enforce" = options.strict ? "enforce" : "monitor";

  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    options.refreshFindings?.((f, st) => {
      findings = f;
      status = st;
    });
    const decided = evaluateClientLine(line, findings, options, flaggedTools, strictReasonFor(status, options.strict));
    const results = decided.results ?? (decided.result ? [decided.result] : []);
    if (!decided.forward) {
      // A blocked batch made of notifications only has nothing to answer, but is still never forwarded.
      if (decided.response) {
        process.stdout.write(decided.response + "\n");
      }
      if (log) {
        process.stderr.write("[chaintrap-proxy] block " + (decided.result?.reason || "") + "\n");
      }
      for (const r of results) {
        events.write({ event_type: "mcp_call", decision: "deny", mode: "enforce", rule_id: r.ruleId, decision_reason: r.decision === "block" ? "blocked" : "batch rejected", matched_by: r.matchedBy, mcp: baseMcp });
      }
      return;
    }
    for (const r of results) {
      if (r.decision === "warn") {
        if (log) {
          process.stderr.write("[chaintrap-proxy] warn " + r.reason + "\n");
        }
        events.write({ event_type: "mcp_call", decision: "warn", mode, rule_id: r.ruleId ?? (r.heuristic ? "CT-AGT-007" : undefined), decision_reason: "warning, forwarded", matched_by: r.matchedBy, severity: r.severity, mcp: baseMcp });
      } else {
        events.write({ event_type: "mcp_call", decision: "allow", mode, matched_by: r.matchedBy, mcp: baseMcp });
      }
    }
    trackClientLine(line, pending);
    child.stdin.write(line + "\n");
  });

  // Client closed stdin: let the child finish its input and exit instead of lingering.
  rl.on("close", () => {
    child.stdin.end();
  });
  child.on("error", (e) => {
    process.stderr.write("[chaintrap-proxy] failed to start server: " + e.message + "\n");
    process.exit(1);
  });
  child.on("close", (code) => {
    events.write({ event_type: "proxy_stop" });
    process.exit(code ?? 0);
  });

  // Forward child output untouched; separately line-buffer a copy to inspect tools/list responses and tool results.
  const childLines = createInterface({ input: child.stdout });
  childLines.on("line", (line) => {
    for (const [name, label] of inspectServerLine(line, flaggedTools)) {
      if (log) {
        process.stderr.write('[chaintrap-proxy] warn tools/list: tool "' + name + '" description/name matched heuristic "' + label + '"\n');
      }
      events.write({ event_type: "mcp_tools_list", decision: "warn", mode: "monitor", rule_id: "CT-AGT-007", decision_reason: "tool description matched heuristic", mcp: { ...baseMcp, tool: name } });
    }
    for (const hit of inspectToolResults(line, pending)) {
      if (log) {
        process.stderr.write("[chaintrap-proxy] warn " + hit.reason + " (forwarded)\n");
      }
      events.write({ event_type: "mcp_result", decision: "warn", mode: "monitor", rule_id: hit.ruleId, decision_reason: "tool result warning, forwarded", mcp: { ...baseMcp, tool: hit.tool } });
    }
  });
  child.stdout.on("data", (d: Buffer) => {
    process.stdout.write(d);
  });

  const close = () => {
    rl.close();
    child.kill();
  };
  process.on("SIGINT", close);
  process.on("SIGTERM", close);

  return {
    child,
    onClientLine(line: string) {
      return evaluateClientLine(line, findings, options, flaggedTools, strictReasonFor(status, options.strict));
    },
    close,
  };
}

function defaultEventLogPath(findingsPath: string | undefined): string {
  if (process.env.CHAINTRAP_EVENT_LOG) {
    return process.env.CHAINTRAP_EVENT_LOG;
  }
  if (findingsPath) {
    return join(dirname(findingsPath), "mcp-proxy-events.jsonl");
  }
  return join(homedir(), ".chaintrap", "mcp-proxy-events.jsonl");
}

function truthy(v: string | undefined): boolean {
  return /^(1|true|yes|on)$/i.test((v || "").trim());
}

/** CLI entry: node mcpProxy.js <command> [args...] with env CHAINTRAP_FINDINGS_PATH, CHAINTRAP_SERVER_ID, CHAINTRAP_PACKAGE_NAME. */
export function runProxyFromArgv(argv: string[]): void {
  const command = argv[0];
  if (!command) {
    process.stderr.write("usage: chaintrap-mcp-proxy <command> [args...]\n");
    process.exit(2);
  }
  const args = argv.slice(1);
  const findingsPath = process.env.CHAINTRAP_FINDINGS_PATH;
  const staleRaw = process.env.CHAINTRAP_FINDINGS_MAX_AGE_HOURS;
  const staleEnv = Number(staleRaw);
  const staleHours = staleRaw !== undefined && Number.isFinite(staleEnv) && staleEnv >= 0 ? staleEnv : DEFAULT_STALE_HOURS;
  const strict = truthy(process.env.CHAINTRAP_STRICT);
  const events = new EventLog(process.env.CHAINTRAP_EVENT_LOG === "off" ? undefined : defaultEventLogPath(findingsPath));
  let state = loadFindingsState(findingsPath, staleHours);
  const report = (st: FindingsState) => {
    if (st.status !== "ok") {
      const action = strict ? "strict mode: tools/call will be blocked" : "guard is failing open (default); set CHAINTRAP_STRICT=1 to block instead";
      process.stderr.write("[chaintrap-proxy] " + st.message.replace(/ — guard is failing open$/, "") + " — " + action + "\n");
    }
    events.write({ event_type: "findings_status", findings_status: st.status, mode: strict ? "enforce" : "monitor" });
  };
  events.write({ event_type: "proxy_start", mode: strict ? "enforce" : "monitor", mcp: { server_id: process.env.CHAINTRAP_SERVER_ID } });
  report(state);
  let lastMtime = state.mtimeMs;
  let lastStatus = state.status;
  const commandPackages = inferCommandPackages(command, args);
  startStdioProxy({
    command,
    args,
    serverId: process.env.CHAINTRAP_SERVER_ID,
    packageName: process.env.CHAINTRAP_PACKAGE_NAME,
    commandPackages,
    findings: state.findings,
    findingsStatus: state.status,
    strict,
    eventLog: events,
    refreshFindings: (apply) => {
      if (!findingsPath) {
        return;
      }
      let m: number | undefined;
      try {
        m = statSync(findingsPath).mtimeMs;
      } catch {
        m = undefined;
      }
      if (m === lastMtime && !(m === undefined && lastStatus !== "missing")) {
        return;
      }
      state = loadFindingsState(findingsPath, staleHours);
      lastMtime = state.mtimeMs;
      if (state.status !== lastStatus) {
        report(state);
      }
      lastStatus = state.status;
      apply(state.findings, state.status);
    },
  });
}
