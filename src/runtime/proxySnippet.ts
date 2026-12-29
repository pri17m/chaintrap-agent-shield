import { existsSync } from "node:fs";
import { join } from "node:path";

export interface ProxySnippet {
  /** mcp.json block, valid JSON. */
  text: string;
  proxyPath: string;
  /** False when the proxy file is not present at the installed extension path. */
  proxyPresent: boolean;
}

/**
 * Build the mcp.json snippet that wraps a stdio MCP server with the proxy from this installation.
 * Paths are JSON-encoded, so Windows backslashes and spaces stay valid JSON.
 */
export function buildProxySnippet(extensionPath: string, findingsExportPath: string, exists: (p: string) => boolean = existsSync): ProxySnippet {
  const proxyPath = join(extensionPath, "out", "runtime", "mcpProxyCli.js");
  const doc = {
    mcpServers: {
      example: {
        command: "node",
        args: [proxyPath, "npx", "-y", "@modelcontextprotocol/server-filesystem", "/tmp"],
        env: {
          CHAINTRAP_FINDINGS_PATH: findingsExportPath,
          CHAINTRAP_SERVER_ID: "example",
          CHAINTRAP_PACKAGE_NAME: "@modelcontextprotocol/server-filesystem",
        },
      },
    },
  };
  return { text: JSON.stringify(doc, null, 2), proxyPath, proxyPresent: exists(proxyPath) };
}
