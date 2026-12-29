import * as assert from "assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { inventoryUserConfig, inventoryWorkspaceRoot } from "../scanners/inventory";
import { parseClaudeUserConfig, parseTomlMcpConfig } from "../scanners/agentMcpConfigs";

suite("agent MCP configs (Claude Code, Codex, Grok)", () => {
  test("workspace .mcp.json, .codex/config.toml and .grok/config.toml are inventoried", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ct-agentcfg-"));
    fs.writeFileSync(path.join(root, ".mcp.json"), JSON.stringify({ mcpServers: { claudeProj: { command: "npx", args: ["-y", "claude-proj-mcp@1.2.3"] } } }));
    fs.mkdirSync(path.join(root, ".codex"));
    fs.writeFileSync(
      path.join(root, ".codex", "config.toml"),
      [
        'model = "gpt"',
        "[mcp_servers.codexproj]",
        'command = "uvx"',
        'args = ["codex-proj-mcp==0.4.0"]',
        'env = { TOKEN = "should-not-be-stored" }',
        "",
        "[mcp_servers.remote]",
        'url = "https://mcp.example.com/mcp"',
        "",
      ].join("\n"),
    );
    fs.mkdirSync(path.join(root, ".grok"));
    fs.writeFileSync(
      path.join(root, ".grok", "config.toml"),
      ['[mcp_servers."grok proj"]', 'command = "npx"', 'args = [', '  "-y",', '  "@scope/grok-mcp@2.0.0",', "]", 'env = { API_KEY = "x" }', ""].join("\n"),
    );
    const items = inventoryWorkspaceRoot(root).filter((i) => i.kind === "mcp");
    const ids = items.map((i) => i.mcpId).sort();
    assert.deepStrictEqual(ids, ["claudeProj", "codexproj", "grok proj", "remote"]);
    assert.strictEqual(items.find((i) => i.mcpId === "claudeProj")?.packageName, "claude-proj-mcp");
    assert.strictEqual(items.find((i) => i.mcpId === "codexproj")?.packageName, "codex-proj-mcp");
    assert.strictEqual(items.find((i) => i.mcpId === "grok proj")?.packageName, "@scope/grok-mcp");
    assert.ok(!JSON.stringify(items).includes("should-not-be-stored"), "env values must not be stored");
  });

  test("home ~/.claude.json (user and local scope), ~/.codex and ~/.grok configs are inventoried", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "ct-agenthome-"));
    const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
    fs.writeFileSync(
      path.join(home, ".claude.json"),
      JSON.stringify({
        mcpServers: { userSrv: { command: "npx", args: ["-y", "user-mcp@1.0.0"] } },
        projects: { "/work/a": { mcpServers: { localSrv: { type: "http", url: "https://mcp.example.com" } } } },
      }),
    );
    fs.mkdirSync(path.join(home, ".codex"));
    fs.writeFileSync(path.join(home, ".codex", "config.toml"), '[mcp_servers.codexuser]\ncommand = "npx"\nargs = ["-y", "codex-user-mcp"]\n');
    fs.mkdirSync(path.join(home, ".grok"));
    fs.writeFileSync(path.join(home, ".grok", "config.toml"), '[mcp_servers.grokuser]\ncommand = "uvx"\nargs = ["grok-user-mcp"]\n');
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    try {
      assert.strictEqual(os.homedir(), home, "test needs os.homedir to follow HOME");
      const ids = inventoryUserConfig().filter((i) => i.kind === "mcp").map((i) => i.mcpId).sort();
      assert.deepStrictEqual(ids, ["codexuser", "grokuser", "localSrv", "userSrv"]);
    } finally {
      process.env.HOME = prev.HOME;
      if (prev.USERPROFILE === undefined) {
        delete process.env.USERPROFILE;
      } else {
        process.env.USERPROFILE = prev.USERPROFILE;
      }
    }
  });

  test("invalid TOML or JSON yields no servers and does not throw", () => {
    assert.deepStrictEqual(parseTomlMcpConfig("[mcp_servers.x\ncommand = ", "codex-user"), []);
    assert.deepStrictEqual(parseClaudeUserConfig("{bad"), []);
  });

  test("TOML parser handles dotted and quoted keys, inline tables and multiline arrays", () => {
    const servers = parseTomlMcpConfig(
      ['mcp_servers.dotted = { command = "npx", args = ["-y", "dotted-mcp"] }', "[mcp_servers.'quoted.name']", 'command = "node"', 'args = ["a.js"]'].join("\n"),
      "grok-user",
    );
    assert.deepStrictEqual(servers.map((s) => s.id).sort(), ["dotted", "quoted.name"]);
  });
});
