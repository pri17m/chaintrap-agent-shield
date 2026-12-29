import * as assert from "assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { buildProxySnippet } from "../runtime/proxySnippet";

suite("MCP proxy snippet", () => {
  test("snippet is valid JSON even when the install path has backslashes, spaces or quotes", () => {
    const ext = "C:\\Users\\A B\\.vscode\\extensions\\pri17m.chaintrap-agent-shield-0.1.36";
    const s = buildProxySnippet(ext, "C:\\Users\\A B\\findings.json", () => true);
    const parsed = JSON.parse(s.text);
    assert.strictEqual(parsed.mcpServers.example.args[0], s.proxyPath);
    assert.ok(s.proxyPath.endsWith(path.join("out", "runtime", "mcpProxyCli.js")));
    const quoted = buildProxySnippet('/tmp/od"d', "/tmp/f.json", () => true);
    assert.strictEqual(JSON.parse(quoted.text).mcpServers.example.args[0], quoted.proxyPath);
  });

  test("snippet points at the proxy inside the installed extension, and reports when it is missing", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ct-ext-"));
    const missing = buildProxySnippet(dir, path.join(dir, "findings.json"));
    assert.strictEqual(missing.proxyPresent, false);
    fs.mkdirSync(path.join(dir, "out", "runtime"), { recursive: true });
    fs.writeFileSync(path.join(dir, "out", "runtime", "mcpProxyCli.js"), "");
    const present = buildProxySnippet(dir, path.join(dir, "findings.json"));
    assert.strictEqual(present.proxyPresent, true);
    assert.strictEqual(JSON.parse(present.text).mcpServers.example.args[0], path.join(dir, "out", "runtime", "mcpProxyCli.js"));
  });
});

suite("optional deep scan default", () => {
  test("chaintrap.apiBase does not default to scan.chaintrap.com", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "package.json"), "utf8"));
    assert.strictEqual(pkg.contributes.configuration.properties["chaintrap.apiBase"].default, "");
    const ext = fs.readFileSync(path.join(__dirname, "..", "..", "src", "extension.ts"), "utf8");
    assert.ok(!ext.includes("scan.chaintrap.com"), "extension.ts still falls back to scan.chaintrap.com");
  });
});
