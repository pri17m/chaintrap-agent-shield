<div align="center">

<img src="media/icon.png" width="112" height="112" alt="Chaintrap Agent Shield">

<h1 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700; letter-spacing: -0.03em; margin: 0.4em 0 0.25em;">Chaintrap Agent Shield</h1>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">
<a href="https://marketplace.visualstudio.com/items?itemName=pri17m.chaintrap-agent-shield"><b>Marketplace</b></a>
&nbsp;·&nbsp;
<a href="https://github.com/pri17m/chaintrap-agent-shield"><b>GitHub</b></a>
&nbsp;·&nbsp;
<a href="PRIVACY.md"><b>Privacy</b></a>
</p>

</div>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
AI-coding supply-chain security for Cursor / VS Code. Chaintrap inventories registry pins (npm, PyPI, Maven, Go, crates, and other OSV ecosystems) in the open workspace and in MCP configs, classifies each as malicious packages or vulnerable packages (CVE/GHSA), and surfaces a posture rollup so you can review what the agent pulled in.
</p>

<h2 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700;">Fix issues</h2>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
The <b>Fix issues</b> control is the tools icon on <b>Workspace posture</b>, <b>Dependencies</b>, and <b>MCP servers</b>. One click plans the workspace; you confirm before any file is written.
</p>

<img src="media/screenshots/fix-issues-button.png" alt="Fix issues tools button on the Chaintrap view title">

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
The confirm dialog groups every action and says why:
</p>

<ul style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
<li><b>Delete</b> known-bad or OSV malware pins (and that MCP server) from the manifest.</li>
<li><b>Pin / upgrade</b> unpinned or range specs, and vulnerable exact pins, to the highest OSV-clean version that fits (same major first; later major only if every same-major release is still dirty).</li>
<li><b>Skip</b> what cannot be edited safely: URL/docker MCP, git/file specs, hashed lockfile with no sibling manifest, Swift/Hex/Gradle DSLs, or no clean published version.</li>
</ul>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
Edits manifests (<code>package.json</code>, <code>requirements.txt</code>, <code>pom.xml</code>, <code>go.mod</code>, <code>Cargo.toml</code>, <code>Gemfile</code>, <code>composer.json</code>, <code>pubspec.yaml</code>, <code>mcp.json</code>, and similar). It does <b>not</b> rewrite hashed lockfiles and does <b>not</b> run <code>npm</code>, <code>npx</code>, <code>pip</code>, <code>cargo</code>, <code>go</code>, or <code>mvn</code>. After a write, posture counts refresh from disk and <b>Checked this workspace</b> records when Fix issues last ran and when malware/CVE last hit zero.
</p>

<img src="media/screenshots/fix-issues-dialog.png" alt="Fix issues confirm dialog: delete malware, pin or upgrade vulnerable and unpinned packages, skip the rest">

<img src="media/screenshots/chaintrap-tree.png" alt="Chaintrap activity bar: Dependencies and MCP servers grouped as malicious, vulnerable, or unpinned">

<h2 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700;">Why this exists</h2>

<ul style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
<li><b>Agents edit lockfiles and MCP configs.</b> That’s where malicious packages and vulnerable versions land.</li>
<li><b>MCP servers often run via <code>npx</code> / <code>pip</code>.</b> Those pins are dependencies too — just not in your <code>package.json</code>.</li>
<li><b>You need visibility in the editor.</b> Review baseline vs “delta since this session opened” before you trust outputs.</li>
</ul>

<h2 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700;">Coverage</h2>

<ul style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
<li><b>Dependencies:</b> workspace manifests and lockfiles across OSV ecosystems (npm including <code>bun.lock</code>, PyPI including <code>pyproject.toml</code>, Maven <code>pom.xml</code> / Gradle lockfiles, Go, Cargo, RubyGems, NuGet, Packagist, GitHub Actions, Pub, Hex, Swift, Hackage, CRAN, Conan). With a lockfile, locked transitives are included. Manifest-only trees get a coverage gap (direct pins only). Unparseable project files (e.g. Gradle DSL without <code>gradle.lockfile</code>) are listed as present-not-scanned, not skipped silently.</li>
<li><b>MCP servers (MCP security):</b> the package inferred from each server entry in workspace <code>.vscode/mcp.json</code> or <code>.cursor/mcp.json</code> (for example <code>npx</code>, <code>uvx</code>, <code>pipx</code>, <code>go run</code>, <code>cargo install</code>), plus user-level MCP configs. URL, docker, and <code>java -jar</code> servers stay unchecked with a reason.</li>
<li><b>Unpinned MCP servers:</b> config has a package name and no version, so the pin cannot be checked.</li>
</ul>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
Findings are malicious packages or vulnerable packages (CVE or GHSA). High and critical findings require an acknowledgement in the editor.
</p>

<img src="media/screenshots/ack.png" alt="In-editor acknowledgment modal for a critical malicious package">

<img src="media/screenshots/uninstall-mcp.png" alt="Confirm removal of one MCP server from mcp.json">

<img src="media/screenshots/uninstall-package.png" alt="Confirm removal of a malicious PyPI pin from the manifest">

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
Malicious MCP servers are removed from that config by server id. Malicious npm and PyPI pins are removed from <code>package.json</code> or <code>requirements.txt</code>.
</p>

<h2 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700;">Operation</h2>

<ol style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
<li>Install <code>pri17m.chaintrap-agent-shield</code>.</li>
<li>Open a workspace folder. Status bar: <code>Chaintrap: scanning workspace…</code></li>
<li>Open the Chaintrap activity bar: <b>Workspace posture</b> first (attention, coverage gaps, what was checked), then <b>Dependencies</b> or <b>MCP servers</b>.</li>
<li>Click <b>Fix issues</b> (tools icon) to delete malware pins and write exact OSV-clean versions. Confirm the dialog first.</li>
<li>Before trusting an AI agent’s output, run <b>Chaintrap: Review agent changes since last session</b>.</li>
</ol>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
No API key is required for the workspace scan. The extension reads dependency and MCP files in open folders, does not execute workspace code, and does not upload source. It queries OSV with <b>package name + version only</b>. See <a href="PRIVACY.md"><b>PRIVACY.md</b></a>.
</p>

<h2 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700;">MCP proxy</h2>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">STDIO proxy that sits between the agent and a local MCP server. It <b>blocks</b> a <code>tools/call</code> when the server's pin is marked malicious, matching by package name, by the package in the wrapped command line (so renaming the server does not hide it), or by server id. It <b>warns</b> (and still forwards) on high/critical vulnerable pins, tool-description heuristics, credential-file reads or uploads and pipe-to-shell patterns in the arguments (nested values included, up to 256 KiB), and injected instructions in tool results and <code>tools/list</code> descriptions.</p>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">If the findings file is not set, missing, invalid or older than 7 days, the proxy says so on stderr and writes a <code>findings_status</code> event. By default it fails open. Set <code>CHAINTRAP_STRICT=1</code> to block <code>tools/call</code> while findings are not usable. Decisions are written as local JSONL events (owner-only permissions, rotated at 5 MiB). Events hold metadata only: no arguments, results or secrets.</p>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Use <b>Chaintrap: Copy MCP proxy snippet</b> for a ready <code>mcp.json</code> block that points at the proxy inside the installed extension. From a source checkout you can run:</p>

<pre style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">node out/runtime/mcpProxyCli.js npx -y @modelcontextprotocol/server-filesystem /tmp</pre>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Environment: <code>CHAINTRAP_FINDINGS_PATH</code>, <code>CHAINTRAP_SERVER_ID</code>, <code>CHAINTRAP_PACKAGE_NAME</code>, optional <code>CHAINTRAP_STRICT</code>, <code>CHAINTRAP_EVENT_LOG</code> (path, or <code>off</code>) and <code>CHAINTRAP_FINDINGS_MAX_AGE_HOURS</code> (default 168). Only stdio servers can be wrapped; HTTP/SSE servers are not proxied.</p>

<h2 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700;">Agent MCP configs and skill scan preview</h2>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">MCP servers are also inventoried from Claude Code (<code>~/.claude.json</code> user and local scopes, workspace <code>.mcp.json</code>), Codex (<code>~/.codex/config.toml</code>, workspace <code>.codex/config.toml</code>) and Grok (<code>~/.grok/config.toml</code>, workspace <code>.grok/config.toml</code>). Home configs are read only in trusted workspaces.</p>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">The skill and rule scanner is a <b>preview</b> and is off by default (<code>chaintrap.skillScanPreview</code>). When enabled it shows warnings from local heuristics. Skill contents stay on the machine.</p>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">The optional deep scan of installed VS Code extensions needs <code>chaintrap.apiBase</code>. It is empty by default, and the command says the scan is not available until a URL is set.</p>

<h2 style="font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif; font-weight: 700;">Commands</h2>

<table>
<tr>
<th style="font-family: Palatino, 'Palatino Linotype', Georgia, serif;">Command</th>
<th style="font-family: Palatino, 'Palatino Linotype', Georgia, serif;">Action</th>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Rescan workspace baseline</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Run the workspace inventory again</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Copy MCP proxy snippet</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Copy an <code>mcp.json</code> example that wraps a real STDIO MCP server with the Chaintrap proxy. The proxy uses exported findings and blocks malicious pins.</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Evaluate MCP tool call (local guard)</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Local offline check of one MCP tool call. Blocks when the matched pin is malicious; warns on high/critical vulnerable pins and on tool-description heuristics. Fail-open. Hooks can call <code>chaintrap.evaluateMcpToolCall</code>.</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Fix issues</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Tools icon on posture / Dependencies / MCP: delete malware, pin or upgrade the rest. Manifests only</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Show workspace posture</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Focus the Workspace posture tree (also bound to the status bar)</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Review agent changes since last session</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">List findings that appeared after this window opened</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Acknowledge high/critical finding</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Record that a serious finding was reviewed</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Uninstall malicious package</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Remove a malware pin or that MCP server from the config</td>
</tr>
<tr>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;"><b>Chaintrap: Open finding location</b></td>
<td style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif;">Open the file that pinned the package</td>
</tr>
</table>

<p style="font-family: 'Trebuchet MS', 'Gill Sans', 'Segoe UI', sans-serif; line-height: 1.55;">
MIT. <a href="https://github.com/pri17m/chaintrap-agent-shield">github.com/pri17m/chaintrap-agent-shield</a>
</p>
