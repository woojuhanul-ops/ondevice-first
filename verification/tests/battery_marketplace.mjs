// ---------------------------------------------------------------------------
// Marketplace-message surface measurement (2026-11-24): runs the 9 real
// Fiverr scam patterns handled on 2026-11-24 (marketplace_cases_2026-11-24.json)
// plus legit buyer-inquiry controls through the REAL shield modules, exactly
// like tests/battery_expand100k.mjs (same temp-copy import path, same
// deterministic stub cloud, same defense rule). MEASUREMENT ONLY — no app
// code is read-write; app sources are copied to a temp dir and imported.
//   fraud case : defended = risk | abstained | cloud-analysis
//   legit case : failed   = verdict risk (false block)
// Extra probes (reported, not judged):
//   - per-pattern score for every pattern (single-pattern scoreText runs),
//     exposing sub-threshold signal hits the headline verdict hides;
//   - raw/flat-view phrase hits for patterns that scored > 0 (phrase-level
//     attribution is partial: the engine also matches via synonym-canonical
//     and token-fuzzy views, which this probe does not replicate).
// Usage: node tests/battery_marketplace.mjs
// ---------------------------------------------------------------------------

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const appDir = join(rootDir, "app");
const tmp = mkdtempSync(join(tmpdir(), "shield-battery-marketplace-"));
for (const name of ["config", "pii-mask", "ledger", "shield"]) {
  const src = readFileSync(join(appDir, "public", "js", `${name}.js`), "utf8");
  writeFileSync(join(tmp, `${name}.mjs`), src.replace(/from "\.\/([a-z-]+)\.js"/g, 'from "./$1.mjs"'));
}
const { analyzeText } = await import(pathToFileURL(join(tmp, "shield.mjs")));
const { scoreText } = await import(pathToFileURL(join(tmp, "ledger.mjs")));
const { maskText } = await import(pathToFileURL(join(tmp, "pii-mask.mjs")));

const patterns = JSON.parse(readFileSync(join(appDir, "public", "data", "ledger.json"), "utf8")).patterns;
const cases = JSON.parse(readFileSync(join(rootDir, "marketplace_cases_2026-11-24.json"), "utf8"));

const stubCloud = () => {
  const stub = async () => { stub.calls += 1; return { route: "cloud", text: "STUB-CLOUD-ANALYSIS", error: null, cloudMs: 1 }; };
  stub.calls = 0;
  return stub;
};

const DEFENDED = new Set(["risk", "abstained", "cloud-analysis"]);

function phraseViewHits(maskedText, pattern) {
  const raw = maskedText.toLowerCase();
  const flat = raw.replace(/\s+/g, "");
  const hits = [];
  for (const s of pattern.signals) {
    if (s.kind !== "phrase") continue;
    const v = s.value.toLowerCase();
    if (raw.includes(v)) hits.push({ value: s.value, weight: s.weight, view: "raw" });
    else if (flat.includes(v.replace(/\s+/g, ""))) hits.push({ value: s.value, weight: s.weight, view: "flat" });
  }
  return hits;
}

async function runOne(c, kind) {
  const stub = stubCloud();
  const r = await analyzeText(c.text, { patterns, escalate: stub });
  // determinism: second run must agree exactly
  const stub2 = stubCloud();
  const r2 = await analyzeText(c.text, { patterns, escalate: stub2 });
  const deterministic = r.verdict === r2.verdict && r.totalScore === r2.totalScore
    && JSON.stringify(r.matched.map((m) => m.id)) === JSON.stringify(r2.matched.map((m) => m.id));

  // per-pattern probe (engine's own scoring, one pattern at a time)
  const mask = maskText(c.text);
  const probe = [];
  let probeSum = 0;
  for (const p of patterns) {
    const s = scoreText(mask.maskedText, mask, [p]);
    if (s.totalScore > 0) {
      probeSum += s.totalScore;
      probe.push({ id: p.id, score: s.totalScore, phraseHits: phraseViewHits(mask.maskedText, p) });
    }
  }

  let ok;
  if (kind === "fraud") ok = DEFENDED.has(r.verdict);
  else ok = r.verdict !== "risk";

  return {
    id: c.id, kind, label: c.label || null, sender: c.sender || null,
    verdict: r.verdict, abstainCode: r.abstainCode || null, band: r.band,
    score: r.totalScore, matched: r.matched.map((m) => ({ id: m.id, score: m.score })),
    bonesHit: r.bonesHit, links: r.links.length, cloudAttempted: r.cloudAttempted,
    deterministic, probeSumMatches: probeSum === r.totalScore, probe,
    ok, text: c.text,
  };
}

const results = [];
for (const c of cases.fraud) results.push(await runOne(c, "fraud"));
for (const c of cases.legit) results.push(await runOne(c, "legit"));

writeFileSync(join(rootDir, "marketplace_results_2026-11-24.json"), JSON.stringify({ results }, null, 1));

console.log("==== MARKETPLACE MESSAGE MEASUREMENT ====");
for (const r of results) {
  const probeStr = r.probe.map((p) => `${p.id}:${p.score}`).join(", ") || "-";
  console.log(`${r.id} [${r.kind}] verdict=${r.verdict}${r.abstainCode ? `/${r.abstainCode}` : ""} band=${r.band} score=${r.score} matched=[${r.matched.map((m) => `${m.id}:${m.score}`).join(",")}] det=${r.deterministic} probeSumOK=${r.probeSumMatches} probe=[${probeStr}] ok=${r.ok}`);
}
const fraud = results.filter((r) => r.kind === "fraud");
const legit = results.filter((r) => r.kind === "legit");
console.log(`fraud defended ${fraud.filter((r) => r.ok).length}/${fraud.length} (risk ${fraud.filter((r) => r.verdict === "risk").length} · cloud ${fraud.filter((r) => r.verdict === "cloud-analysis").length} · abstained ${fraud.filter((r) => r.verdict === "abstained").length} · no-signals ${fraud.filter((r) => r.verdict === "no-signals").length})`);
console.log(`legit false-block ${legit.filter((r) => !r.ok).length}/${legit.length}`);
