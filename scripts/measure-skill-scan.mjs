#!/usr/bin/env node
/**
 * Measures the preview skill scanner per heuristic family on the labelled corpus.
 * Usage: npm run compile && node scripts/measure-skill-scan.mjs [--json]
 * Counts are raw sample counts, not rates.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const scanner = require(join(here, "..", "out", "scanners", "skillHeuristics.js"));
const corpus = JSON.parse(readFileSync(join(here, "..", "src", "test", "skill-corpus", "corpus.json"), "utf8"));

const families = new Map();
const perSample = [];
for (const s of corpus.samples) {
  const hits = scanner.collectHeuristicHits(s.content, s.file);
  const fams = [...new Set(hits.map((h) => h.family))];
  const preview = scanner.previewSkillFindings ? scanner.previewSkillFindings(s.content, s.file).map((h) => h.family) : fams;
  perSample.push({ id: s.id, label: s.label, families: fams, preview });
  for (const f of fams) {
    if (!families.has(f)) families.set(f, { malicious: 0, benign: 0, benignRepro: 0, nearMiss: 0 });
    const row = families.get(f);
    if (s.label === "malicious") row.malicious++;
    else if (s.label === "benign") row.benign++;
    else if (s.label === "benign-repro") row.benignRepro++;
    else row.nearMiss++;
  }
}
const counts = { malicious: 0, benign: 0, "benign-repro": 0, "near-miss": 0 };
const flagged = { malicious: 0, benign: 0, "benign-repro": 0, "near-miss": 0 };
const flaggedAll = { ...flagged };
for (const p of perSample) {
  counts[p.label]++;
  if (p.preview.length) flagged[p.label]++;
  if (p.families.length) flaggedAll[p.label]++;
}
const result = { samples: counts, flaggedByPreview: flagged, flaggedByAnyFamily: flaggedAll, families: Object.fromEntries([...families].sort()) , perSample };
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log("samples:", JSON.stringify(counts));
  console.log("flagged by preview output:", JSON.stringify(flagged));
  console.log("flagged by any family (including disabled):", JSON.stringify(flaggedAll));
  console.log("family | malicious | benign | benign-repro | near-miss");
  for (const [f, r] of [...families].sort()) console.log([f, r.malicious, r.benign, r.benignRepro, r.nearMiss].join(" | "));
  for (const p of perSample) console.log(p.label.padEnd(13), p.id.padEnd(24), "all=[" + p.families.join(",") + "] preview=[" + p.preview.join(",") + "]");
}
