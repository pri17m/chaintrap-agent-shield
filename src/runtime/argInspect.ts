/**
 * Argument and result inspection for the MCP proxy.
 * Looks at string values (including nested objects/arrays) up to a byte bound and returns
 * rule ids only. Matched text is never returned, logged or stored.
 */

export const INSPECT_LIMIT_BYTES = 256 * 1024;
const MAX_DEPTH = 16;
const MAX_NODES = 20000;

export interface InspectHit {
  rule_id: "CT-AGT-001" | "CT-AGT-002" | "CT-AGT-003" | "CT-AGT-007";
  severity: "critical" | "high" | "medium";
  reason: string;
}

/** Collect string leaves (and object keys) from a JSON value, bounded. */
export function collectStrings(value: unknown, limit = INSPECT_LIMIT_BYTES): { text: string; truncated: boolean } {
  const parts: string[] = [];
  let size = 0;
  let nodes = 0;
  let truncated = false;
  const seen = new Set<object>();
  const push = (s: string) => {
    if (size >= limit) {
      truncated = true;
      return;
    }
    const room = limit - size;
    if (s.length > room) {
      parts.push(s.slice(0, room));
      size = limit;
      truncated = true;
      return;
    }
    parts.push(s);
    size += s.length + 1;
  };
  const walk = (v: unknown, depth: number) => {
    if (truncated || depth > MAX_DEPTH || nodes++ > MAX_NODES) {
      if (depth > MAX_DEPTH || nodes > MAX_NODES) {
        truncated = true;
      }
      return;
    }
    if (typeof v === "string") {
      push(v);
      return;
    }
    if (v === null || typeof v !== "object") {
      return;
    }
    if (seen.has(v)) {
      return;
    }
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) {
        walk(x, depth + 1);
      }
      return;
    }
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      push(k);
      walk(x, depth + 1);
    }
  };
  walk(value, 0);
  return { text: parts.join("\n"), truncated };
}

/** Credential and secret files (roadmap detection 1). */
const CRED_FILE_RE =
  /(?:^|[\s"'=@(\/\\])(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%)?[\/\\]?\.(?:aws[\/\\](?:credentials|config)|ssh[\/\\](?:id_rsa|id_ed25519|id_ecdsa|id_dsa|authorized_keys)|npmrc|git-credentials|netrc|docker[\/\\]config\.json|kube[\/\\]config|config[\/\\]gh[\/\\]hosts\.yml)\b|(?:^|[\s"'=@\/\\])\.env(?:\.[\w-]+)?\b|(?:^|[\s"'=@\/\\])id_(?:rsa|ed25519)\b/i;

/** Network egress tools. */
const NET_TOOL_RE = /\b(?:curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm)\b|\bfetch\s*\(|\brequests\.(?:post|put)\s*\(|\baxios\.post\s*\(/i;

/** Environment dump. */
const ENV_DUMP_RE = /(?:^|[\s;&|(])(?:env|printenv|export\s+-p|set)(?:\s|$)[^\n]{0,80}\|\s*(?:curl|wget|nc|ncat)\b|\b(?:curl|wget)\b[^\n]{0,200}\$\((?:env|printenv)\)/i;

/** Remote or decoded content piped into a shell or interpreter. */
const PIPE_SHELL_RE =
  /\b(?:curl|wget|iwr|irm|invoke-webrequest)\b[^\n]{0,200}\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\b(?:curl|wget)\b[^\n]{0,200}\|\s*(?:python3?|node|perl|ruby)\b|\bbase64\s+(?:-d|--decode|-D)\b[^\n]{0,80}\|\s*(?:ba)?sh\b/i;

/** Reading a credential file. */
const READ_RE = /\b(?:cat|type|head|tail|less|more|get-content|gc|cp|copy|base64|xxd|strings|source)\b|@/;

export function inspectArgumentText(text: string): InspectHit[] {
  const hits: InspectHit[] = [];
  if (!text) {
    return hits;
  }
  const cred = CRED_FILE_RE.test(text);
  const net = NET_TOOL_RE.test(text);
  if ((cred && net) || ENV_DUMP_RE.test(text)) {
    hits.push({
      rule_id: "CT-AGT-002",
      severity: "critical",
      reason: "Tool arguments reference a credential file or environment dump together with a network upload.",
    });
  } else if (cred && READ_RE.test(text)) {
    hits.push({
      rule_id: "CT-AGT-001",
      severity: "high",
      reason: "Tool arguments read a credential file.",
    });
  }
  if (PIPE_SHELL_RE.test(text)) {
    hits.push({
      rule_id: "CT-AGT-003",
      severity: "high",
      reason: "Tool arguments pipe remote or decoded content to a shell or interpreter.",
    });
  }
  return hits;
}
