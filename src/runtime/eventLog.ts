import { appendFileSync, chmodSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

/**
 * Structured local JSONL event log for the MCP proxy.
 * Privacy: callers must pass metadata only. Arguments, results, command lines, full paths and
 * secrets are never accepted as fields here (see ProxyEvent).
 */
export interface ProxyEvent {
  event_type: "proxy_start" | "findings_status" | "mcp_call" | "mcp_tools_list" | "mcp_result" | "proxy_stop";
  decision?: "allow" | "warn" | "deny";
  mode?: "monitor" | "enforce";
  rule_id?: string;
  /** Fixed template text only. */
  decision_reason?: string;
  findings_status?: string;
  mcp?: { server_id?: string; tool?: string; package?: string };
  /** Which identity matched a pin finding: server_id | package_env | package_command. */
  matched_by?: string;
  severity?: string;
}

export interface EventLogOptions {
  /** Rotate when the file exceeds this size. */
  maxBytes?: number;
  /** Rotated files kept (events.jsonl.1 .. .N). */
  keep?: number;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_KEEP = 3;

export class EventLog {
  private readonly maxBytes: number;
  private readonly keep: number;
  private failed = false;

  constructor(readonly path: string | undefined, opts: EventLogOptions = {}) {
    this.maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
    this.keep = opts.keep ?? DEFAULT_KEEP;
  }

  /** Append one event. Never throws: logging must not break the proxied MCP session. */
  write(ev: ProxyEvent): void {
    if (!this.path || this.failed) {
      return;
    }
    try {
      const dir = dirname(this.path);
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      this.rotateIfNeeded();
      const record = {
        schema_version: "1",
        event_id: randomUUID(),
        ts: new Date().toISOString(),
        source: "mcp-proxy",
        ...ev,
      };
      appendFileSync(this.path, JSON.stringify(record) + "\n", { mode: 0o600 });
      if (process.platform !== "win32") {
        chmodSync(this.path, 0o600);
      }
    } catch {
      this.failed = true;
    }
  }

  private rotateIfNeeded(): void {
    if (!this.path) {
      return;
    }
    let size = 0;
    try {
      size = statSync(this.path).size;
    } catch {
      return;
    }
    if (size < this.maxBytes) {
      return;
    }
    const oldest = `${this.path}.${this.keep}`;
    if (existsSync(oldest)) {
      unlinkSync(oldest);
    }
    for (let i = this.keep - 1; i >= 1; i--) {
      const from = `${this.path}.${i}`;
      if (existsSync(from)) {
        renameSync(from, `${this.path}.${i + 1}`);
      }
    }
    renameSync(this.path, `${this.path}.1`);
  }
}
