import * as fs from "fs";
import * as path from "path";

import type { McpServerEntry } from "./mcpParser";

/**
 * MCP config readers for terminal agents:
 * - Claude Code: ~/.claude.json (user scope top-level mcpServers, local scope projects.<path>.mcpServers)
 *   and project .mcp.json. https://code.claude.com/docs/en/mcp
 * - Codex: ~/.codex/config.toml and project .codex/config.toml, [mcp_servers.<name>].
 *   https://developers.openai.com/codex/mcp
 * - Grok Build: ~/.grok/config.toml and project .grok/config.toml, [mcp_servers.<name>].
 *   https://docs.grok.com/build/features/mcp-servers.md
 *
 * TOML is parsed with smol-toml 1.9.1 (BSD-3-Clause), vendored in vendor/ so the VSIX needs no
 * node_modules (packaged with --no-dependencies). Only server id, command, args and url are kept;
 * env and header values are never copied.
 */

export interface AgentMcpServer extends McpServerEntry {
  /** Where the server was defined, e.g. "claude-local:/path" for local-scope Claude servers. */
  scope?: string;
}

type TomlParse = (raw: string) => unknown;

let tomlParse: TomlParse | undefined;
function loadToml(): TomlParse {
  if (!tomlParse) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(path.join(__dirname, "..", "..", "vendor", "smol-toml.cjs")) as { parse: TomlParse };
    tomlParse = mod.parse;
  }
  return tomlParse;
}

function cleanStr(v: unknown): string {
  return v == null ? "" : String(v).trim();
}

function entryFrom(id: string, value: unknown, scope?: string): AgentMcpServer | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const v = value as Record<string, unknown>;
  return {
    id,
    command: cleanStr(v.command),
    args: Array.isArray(v.args) ? v.args : v.args == null ? [] : [v.args],
    url: typeof v.url === "string" ? v.url : null,
    scope,
  };
}

function entriesFromMap(map: unknown, scope?: string): AgentMcpServer[] {
  if (!map || typeof map !== "object" || Array.isArray(map)) {
    return [];
  }
  const out: AgentMcpServer[] = [];
  for (const [id, value] of Object.entries(map as Record<string, unknown>)) {
    const e = entryFrom(id, value, scope);
    if (e) {
      out.push(e);
    }
  }
  return out;
}

/** Claude Code user file ~/.claude.json: user-scope servers and per-project local-scope servers. */
export function parseClaudeUserConfig(raw: string): AgentMcpServer[] {
  let doc: unknown;
  try {
    doc = JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return [];
  }
  const obj = doc as Record<string, unknown>;
  const out = entriesFromMap(obj.mcpServers, "claude-user");
  const projects = obj.projects;
  if (projects && typeof projects === "object" && !Array.isArray(projects)) {
    for (const [proj, val] of Object.entries(projects as Record<string, unknown>)) {
      if (val && typeof val === "object") {
        out.push(...entriesFromMap((val as Record<string, unknown>).mcpServers, "claude-local:" + proj));
      }
    }
  }
  return out;
}

/** Project .mcp.json (Claude Code project scope). */
export function parseDotMcpJson(raw: string): AgentMcpServer[] {
  let doc: unknown;
  try {
    doc = JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
  if (!doc || typeof doc !== "object") {
    return [];
  }
  return entriesFromMap((doc as Record<string, unknown>).mcpServers, "project");
}

/** Codex or Grok config.toml: [mcp_servers.<name>] tables. Invalid TOML yields no servers. */
export function parseTomlMcpConfig(raw: string, scope: string): AgentMcpServer[] {
  let doc: unknown;
  try {
    doc = loadToml()(raw);
  } catch {
    return [];
  }
  if (!doc || typeof doc !== "object") {
    return [];
  }
  return entriesFromMap((doc as Record<string, unknown>).mcp_servers, scope);
}

export interface AgentConfigFile {
  path: string;
  agent: "claude-code" | "codex" | "grok";
  format: "claude-user-json" | "mcp-json" | "toml";
  scope: string;
}

/** Home-level agent MCP configs. */
export function homeAgentMcpConfigs(home: string): AgentConfigFile[] {
  return [
    { path: path.join(home, ".claude.json"), agent: "claude-code", format: "claude-user-json", scope: "claude-user" },
    { path: path.join(home, ".codex", "config.toml"), agent: "codex", format: "toml", scope: "codex-user" },
    { path: path.join(home, ".grok", "config.toml"), agent: "grok", format: "toml", scope: "grok-user" },
  ];
}

/** Workspace-level agent MCP configs. */
export function workspaceAgentMcpConfigs(root: string): AgentConfigFile[] {
  return [
    { path: path.join(root, ".mcp.json"), agent: "claude-code", format: "mcp-json", scope: "project" },
    { path: path.join(root, ".codex", "config.toml"), agent: "codex", format: "toml", scope: "codex-project" },
    { path: path.join(root, ".grok", "config.toml"), agent: "grok", format: "toml", scope: "grok-project" },
  ];
}

const MAX_CONFIG_BYTES = 8 * 1024 * 1024;

export function readAgentMcpConfig(file: AgentConfigFile, raw: string): AgentMcpServer[] {
  if (file.format === "claude-user-json") {
    return parseClaudeUserConfig(raw);
  }
  if (file.format === "mcp-json") {
    return parseDotMcpJson(raw);
  }
  return parseTomlMcpConfig(raw, file.scope);
}

export function configFileTooLarge(p: string): boolean {
  try {
    return fs.statSync(p).size > MAX_CONFIG_BYTES;
  } catch {
    return true;
  }
}
