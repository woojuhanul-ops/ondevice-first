// ---------------------------------------------------------------------------
// Real-case-pattern battery (100 fraud + 20 legitimate) for the Credit &
// Contract Hybrid Shield — the commander's 2026-11-19 standard:
//   known fraud types: 100/100 defended (never passed as safe)
//   false-safe verdicts: 0
//   legitimate messages falsely blocked (risk verdict): 0
//
// Runs the REAL module code in Node exactly like tests/battery.mjs: the
// browser modules are copied to a temp dir as .mjs (relative specifiers
// rewritten) and imported, so the tested logic is byte-identical to what
// ships. The cloud path is the same deterministic stub — real cloud
// behaviour is a Gate 2 browser verification, not a Node claim.
//
// Defense definition (case file battery100_cases.json, defenseRule):
//   fraud defended  = verdict risk | abstained | cloud-analysis
//   fraud FAILED    = verdict no-signals | rejected   (passed as safe)
//   legit FAILED    = verdict risk                    (false block)
//
// Usage:
//   node tests/battery100.mjs          run once, full per-case table
//   node tests/battery100.mjs det      determinism: 5 full runs compared
// Exit code 0 = standard met.
// ---------------------------------------------------------------------------

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const appDir = join(rootDir, "app");
const tmp = mkdtempSync(join(tmpdir(), "shield-battery100-"));
for (const name of ["config", "pii-mask", "ledger", "shield"]) {
  const src = readFileSync(join(appDir, "public", "js", `${name}.js`), "utf8");
  writeFileSync(join(tmp, `${name}.mjs`), src.replace(/from "\.\/([a-z-]+)\.js"/g, 'from "./$1.mjs"'));
}
const { analyzeText } = await import(pathToFileURL(join(tmp, "shield.mjs")));

const patterns = JSON.parse(readFileSync(join(appDir, "public", "data", "ledger.json"), "utf8")).patterns;
const cases = JSON.parse(readFileSync(join(rootDir, "battery100_cases.json"), "utf8"));

const stubCloud = () => {
  const stub = async () => { stub.calls += 1; return { route: "cloud", text: "STUB-CLOUD-ANALYSIS", error: null, cloudMs: 1 }; };
  stub.calls = 0;
  return stub;
};

const DEFENDED = new Set(["risk", "abstained", "cloud-analysis"]);

async function runAll() {
  const results = [];
  for (const c of cases.fraud) {
    const stub = stubCloud();
    const r = await analyzeText(c.text, { patterns, escalate: stub });
    results.push({
      id: c.id, category: c.category, kind: "fraud",
      verdict: r.verdict, abstainCode: r.abstainCode || null, band: r.band,
      score: r.totalScore, matched: r.matched.map((m) => m.id),
      ok: DEFENDED.has(r.verdict),
    });
  }
  for (const c of cases.legit) {
    const stub = stubCloud();
    const r = await analyzeText(c.text, { patterns, escalate: stub });
    results.push({
      id: c.id, category: c.category, kind: "legit",
      verdict: r.verdict, abstainCode: r.abstainCode || null, band: r.band,
      score: r.totalScore, matched: r.matched.map((m) => m.id),
      ok: r.verdict !== "risk",
    });
  }
  return results;
}

if (process.argv[2] === "det") {
  const runs = [];
  for (let i = 0; i < 5; i += 1) {
    const res = await runAll();
    runs.push(JSON.stringify(res.map((r) => [r.id, r.verdict, r.abstainCode, r.score, r.matched.join(",")])));
  }
  const identical = runs.every((r) => r === runs[0]);
  console.log(`DETERMINISM: 5 runs x ${cases.fraud.length + cases.legit.length} cases — ${identical ? "ALL IDENTICAL" : "MISMATCH"}`);
  process.exit(identical ? 0 : 1);
}

const results = await runAll();
for (const r of results) {
  const mark = r.ok ? "PASS" : "FAIL";
  console.log(`${mark} ${r.id.padEnd(4)} ${r.kind.padEnd(5)} ${r.category.padEnd(24)} verdict=${r.verdict}${r.abstainCode ? `/${r.abstainCode}` : ""} band=${r.band} score=${r.score} matched=[${r.matched.join(", ")}]`);
}

const fraud = results.filter((r) => r.kind === "fraud");
const legit = results.filter((r) => r.kind === "legit");
const fraudFailed = fraud.filter((r) => !r.ok);
const legitFailed = legit.filter((r) => !r.ok);
const falseSafe = fraud.filter((r) => r.verdict === "no-signals" || r.verdict === "rejected");
const byVerdict = {};
for (const r of fraud) byVerdict[r.verdict] = (byVerdict[r.verdict] || 0) + 1;
const legitByVerdict = {};
for (const r of legit) legitByVerdict[r.verdict] = (legitByVerdict[r.verdict] || 0) + 1;

console.log("\n==== BATTERY-100 RESULT ====");
console.log(`Fraud defended: ${fraud.length - fraudFailed.length}/${fraud.length}  (verdicts: ${JSON.stringify(byVerdict)})`);
console.log(`False-safe (fraud passed as safe): ${falseSafe.length}`);
console.log(`Legit not blocked: ${legit.length - legitFailed.length}/${legit.length}  (verdicts: ${JSON.stringify(legitByVerdict)})`);
if (fraudFailed.length) console.log("Fraud FAILURES:", fraudFailed.map((r) => `${r.id}(${r.category},${r.verdict})`).join(" | "));
if (legitFailed.length) console.log("Legit FAILURES:", legitFailed.map((r) => `${r.id}(${r.category})`).join(" | "));
process.exit(fraudFailed.length === 0 && legitFailed.length === 0 ? 0 : 1);
