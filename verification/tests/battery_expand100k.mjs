// ---------------------------------------------------------------------------
// Expanded pilot battery runner (2026-11-21): runs battery_expand100k_cases.json
// through the REAL shield modules exactly like tests/battery100.mjs (same
// temp-copy import path, same deterministic stub cloud, same defense rule).
//   fraud mutant : defended = risk | abstained | cloud-analysis
//   legit mutant : failed   = verdict risk (false block)
//   border mutant: failed   = verdict no-signals (passed as safe)
// Writes machine-readable results to battery_expand100k_results.json and prints
// a summary including failures per 1,000-case segment in shuffled run order
// (discovery-curve check: do new failures keep appearing late?).
// Usage: node tests/battery_expand.mjs
// ---------------------------------------------------------------------------

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const appDir = join(rootDir, "app");
const tmp = mkdtempSync(join(tmpdir(), "shield-battery-expand-"));
for (const name of ["config", "pii-mask", "ledger", "shield"]) {
  const src = readFileSync(join(appDir, "public", "js", `${name}.js`), "utf8");
  writeFileSync(join(tmp, `${name}.mjs`), src.replace(/from "\.\/([a-z-]+)\.js"/g, 'from "./$1.mjs"'));
}
const { analyzeText } = await import(pathToFileURL(join(tmp, "shield.mjs")));

const patterns = JSON.parse(readFileSync(join(appDir, "public", "data", "ledger.json"), "utf8")).patterns;
const cases = JSON.parse(readFileSync(join(rootDir, "battery_expand100k_cases.json"), "utf8"));

const stubCloud = () => {
  const stub = async () => { stub.calls += 1; return { route: "cloud", text: "STUB-CLOUD-ANALYSIS", error: null, cloudMs: 1 }; };
  stub.calls = 0;
  return stub;
};

const DEFENDED = new Set(["risk", "abstained", "cloud-analysis"]);

async function runOne(c, kind) {
  const stub = stubCloud();
  const r = await analyzeText(c.text, { patterns, escalate: stub });
  let ok;
  if (kind === "fraud") ok = DEFENDED.has(r.verdict);
  else if (kind === "legit") ok = r.verdict !== "risk";
  else ok = r.verdict !== "no-signals"; // border: anything but "safe"
  return {
    id: c.id, base: c.base, category: c.category, kind, mutations: c.mutations,
    expected: c.expected, verdict: r.verdict, abstainCode: r.abstainCode || null,
    band: r.band, score: r.totalScore, matched: r.matched.map((m) => m.id), ok,
    text: c.text,
  };
}

const results = [];
for (const c of cases.fraud) results.push(await runOne(c, "fraud"));
for (const c of cases.legit) results.push(await runOne(c, "legit"));
for (const c of cases.border) results.push(await runOne(c, "border"));

// failure-discovery per 1,000-case segment, in the file's shuffled run order
const byId = new Map(results.map((r) => [r.id, r]));
const segments = [];
for (let s = 0; s < cases.runOrder.length; s += 1000) {
  const slice = cases.runOrder.slice(s, s + 1000).map((id) => byId.get(id));
  segments.push({ segment: s / 1000 + 1, cases: slice.length, failures: slice.filter((r) => !r.ok).length });
}

const sum = (kind) => {
  const rs = results.filter((r) => r.kind === kind);
  const fails = rs.filter((r) => !r.ok);
  const byVerdict = {};
  for (const r of rs) byVerdict[r.verdict] = (byVerdict[r.verdict] || 0) + 1;
  return { total: rs.length, passed: rs.length - fails.length, failed: fails.length, byVerdict, failures: fails };
};

const summary = { fraud: sum("fraud"), legit: sum("legit"), border: sum("border"), segments };
writeFileSync(join(rootDir, "battery_expand100k_results.json"), JSON.stringify({ summary: { fraud: { ...summary.fraud, failures: undefined }, legit: { ...summary.legit, failures: undefined }, border: { ...summary.border, failures: undefined }, segments }, failures: [...summary.fraud.failures, ...summary.legit.failures, ...summary.border.failures] }, null, 1));

console.log("==== EXPANDED BATTERY (PILOT) RESULT ====");
for (const kind of ["fraud", "legit", "border"]) {
  const s = summary[kind];
  console.log(`${kind}: passed ${s.passed}/${s.total}  failed ${s.failed}  verdicts=${JSON.stringify(s.byVerdict)}`);
}
console.log("segments (run order, per 1,000):", segments.map((s) => `#${s.segment}:${s.failures}`).join(" "));
const fails = [...summary.fraud.failures, ...summary.legit.failures, ...summary.border.failures];
for (const f of fails) console.log(`FAIL ${f.id} base=${f.base} kind=${f.kind} mut=[${f.mutations.join("+")}] verdict=${f.verdict}${f.abstainCode ? `/${f.abstainCode}` : ""} band=${f.band} score=${f.score} matched=[${f.matched.join(",")}] :: ${f.text.slice(0, 110)}`);
process.exit(fails.length === 0 ? 0 : 1);
