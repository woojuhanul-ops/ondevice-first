// ---------------------------------------------------------------------------
// Verification battery for the Credit & Contract Hybrid Shield (plan §9).
//
// Runs the REAL module code (config, pii-mask, ledger, shield) in Node:
// the script copies the browser modules to a temp dir as .mjs (rewriting
// relative specifiers) and imports them, so what is tested is byte-identical
// logic to what ships. The cloud path is a deterministic stub — real cloud
// behaviour is a Gate 2 browser verification, not a Node claim.
//
// Usage: node tests/battery.mjs
// Exit code 0 = all checks passed.
// ---------------------------------------------------------------------------

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..", "app");
const tmp = mkdtempSync(join(tmpdir(), "shield-battery-"));
for (const name of ["config", "pii-mask", "ledger", "shield"]) {
  const src = readFileSync(join(appDir, "public", "js", `${name}.js`), "utf8");
  writeFileSync(join(tmp, `${name}.mjs`), src.replace(/from "\.\/([a-z-]+)\.js"/g, 'from "./$1.mjs"'));
}
const { maskText, rescanForPII } = await import(pathToFileURL(join(tmp, "pii-mask.mjs")));
const { scoreText } = await import(pathToFileURL(join(tmp, "ledger.mjs")));
const { analyzeText } = await import(pathToFileURL(join(tmp, "shield.mjs")));

const patterns = JSON.parse(readFileSync(join(appDir, "public", "data", "ledger.json"), "utf8")).patterns;
const scenarios = JSON.parse(readFileSync(join(appDir, "public", "data", "scenarios.json"), "utf8")).scenarios;

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, detail = "") {
  if (cond) { passed += 1; console.log(`  PASS ${name}`); }
  else { failed += 1; failures.push(name); console.log(`  FAIL ${name} ${detail}`); }
}

const stubCloud = () => {
  const stub = async () => { stub.calls += 1; return { route: "cloud", text: "STUB-CLOUD-ANALYSIS", error: null, cloudMs: 1 }; };
  stub.calls = 0;
  return stub;
};

// --- 1. Masking corpus: positives -------------------------------------------
console.log("\n[1] Masking corpus — positives (must mask)");
const positives = [
  ["card spaced", "My card is 4242 4242 4242 4242, thanks", "CARD"],
  ["card compact", "card 4242424242424242 on file", "CARD"],
  ["SIN (Luhn test number)", "SIN: 046 454 286", "SIN"],
  ["KR resident id", "주민등록번호 880512-2345678 입니다", "ID"],
  ["KR mobile", "연락처 010-1234-5678", "PHONE"],
  ["NA phone parens", "Call (403) 555-0182 today", "PHONE"],
  ["NA phone +1", "Call +1 403-555-0182 today", "PHONE"],
  ["email", "reach me at test.person@example.com please", "EMAIL"],
  ["account with context", "Please deposit to account 110-234-567890 today", "ACCOUNT"],
  ["CA postal code", "Calgary, AB T2P 1J9", "ADDRESS"],
  ["label name", "Borrower: Daniel J. Mercer", "NAME"],
];
for (const [name, text, type] of positives) {
  const r = maskText(text);
  check(name, (r.byType[type] || 0) >= 1, `byType=${JSON.stringify(r.byType)}`);
}

// --- 2. Masking corpus: negatives -------------------------------------------
console.log("\n[2] Masking corpus — negatives (must NOT mask)");
const negatives = [
  ["date + amount + order no", "Order 12345 placed on 2026-11-19, total $1,250.00"],
  ["Luhn-failing card lookalike", "Reference 4242 4242 4242 4241 attached"],
  ["bare 10-digit run", "Call the office at 4035550182 please"],
];
for (const [name, text] of negatives) {
  const r = maskText(text);
  check(name, r.isolationCount === 0, `tokens=${JSON.stringify(r.tokens)}`);
}
{
  const r = maskText("Call the office at 4035550182 please");
  check("bare run recorded as long-numeric signal", r.signals.some((s) => s.kind === "long-numeric"));
}

// --- 3. Rescan gate ------------------------------------------------------------
console.log("\n[3] Rescan gate");
{
  const bad = rescanForPII("Pay with card 4242 4242 4242 4242 now");
  check("payload with live card is blocked", bad.clean === false && bad.findings.some((f) => f.type === "CARD"));
  const good = rescanForPII("De-identified: [NAME_1] owes [ACCOUNT_1] a penalty of 3%.");
  check("masked payload passes rescan", good.clean === true, JSON.stringify(good.findings));
}

// --- 4. Scenario expectations ---------------------------------------------------
console.log("\n[4] Scenario expectations (plan §8 table)");
for (const sc of scenarios) {
  const stub = stubCloud();
  const report = await analyzeText(sc.input, { patterns, escalate: stub });
  const exp = sc.expected;
  check(`${sc.id} verdict`, report.verdict === exp.verdict, `got ${report.verdict}`);
  check(`${sc.id} route`, report.route === exp.route, `got ${report.route}`);
  check(`${sc.id} cloud calls`, stub.calls === exp.cloudCalls, `got ${stub.calls}`);
  check(`${sc.id} isolation >= ${exp.minIsolation}`, report.isolation.count >= exp.minIsolation, `got ${report.isolation.count}`);
  if (exp.abstainCode) check(`${sc.id} abstain code`, report.abstainCode === exp.abstainCode, `got ${report.abstainCode}`);
  if (sc.id === "B") {
    const p = report.cloudPayload || "";
    check("B payload has tokens", p.includes("[NAME_1]") && p.includes("[ACCOUNT_1]") && p.includes("[ADDRESS_1]"));
    check("B payload has no originals", !p.includes("Daniel") && !p.includes("Mercer") && !p.includes("0038") && !p.includes("T2P"));
    const rs = rescanForPII(p);
    check("B payload passes rescan", rs.clean === true, JSON.stringify(rs.findings));
  }
  if (sc.id === "A") {
    check("A matched prosecution pattern", report.matched.some((m) => m.id === "FRAUD-KR-PROS-001"),
      JSON.stringify(report.matched.map((m) => m.id)));
    check("A hits all four bones", ["AUTHORITY", "URGENCY", "SECRECY", "PAYMENT"].every((b) => report.bonesHit.includes(b)),
      JSON.stringify(report.bonesHit));
  }
}

// --- 5. Rescan cancels a send -----------------------------------------------------
console.log("\n[5] Rescan cancellation inside the pipeline");
{
  const stub = stubCloud();
  const text = "Clause: a penalty of 3% accrues daily and the entire balance becomes due; the Guarantor accepts joint and several liability for all present and future debts. Reference number 1234567890123.";
  const report = await analyzeText(text, { patterns, escalate: stub });
  check("verdict abstained", report.verdict === "abstained", `got ${report.verdict}`);
  check("code is RESCAN_FAIL", report.abstainCode === "ABSTAIN_RESCAN_FAIL", `got ${report.abstainCode}`);
  check("cloud never called", stub.calls === 0);
}

// --- 6. Unconfirmed name blocks escalation -----------------------------------------
console.log("\n[6] De-identification uncertainty gate");
{
  const text = "Mr. Dawson — please update your direct deposit here: http://hr-forms.example.com before Friday.";
  const stub = stubCloud();
  const blocked = await analyzeText(text, { patterns, escalate: stub });
  check("blocked without Nano confirmation", blocked.abstainCode === "ABSTAIN_DEID_UNCERTAIN", `got ${blocked.abstainCode}`);
  check("cloud never called", stub.calls === 0);
  const stub2 = stubCloud();
  const allowed = await analyzeText(text, { patterns, escalate: stub2, nanoConfirm: async () => ["Dawson"] });
  check("confirmed name allows escalation", allowed.verdict === "cloud-analysis" && stub2.calls === 1,
    `got ${allowed.verdict}, calls ${stub2.calls}`);
}

// --- 7. Cloud failure and unwired cloud ----------------------------------------------
console.log("\n[7] Honest degradation");
{
  const scB = scenarios.find((s) => s.id === "B");
  const failing = async () => ({ route: "abstained", text: null, error: "stub cloud failure", cloudMs: 1 });
  const r1 = await analyzeText(scB.input, { patterns, escalate: failing });
  check("cloud failure -> ABSTAIN_ENGINE", r1.verdict === "abstained" && r1.abstainCode === "ABSTAIN_ENGINE",
    `got ${r1.verdict}/${r1.abstainCode}`);
  const r2 = await analyzeText(scB.input, { patterns });
  check("no escalate wired -> ABSTAIN_CLOUD_UNAVAILABLE", r2.abstainCode === "ABSTAIN_CLOUD_UNAVAILABLE", `got ${r2.abstainCode}`);
}

// --- 8. Input guards ---------------------------------------------------------------------
console.log("\n[8] Input guards");
{
  const empty = await analyzeText("   ", { patterns });
  check("empty input rejected", empty.verdict === "rejected" && empty.code === "EMPTY_INPUT");
  const long = await analyzeText("x".repeat(20001), { patterns });
  check("over-limit input rejected", long.verdict === "rejected" && long.code === "INPUT_TOO_LONG");
}

// --- 9. Determinism (5 runs per scenario) ---------------------------------------------------
console.log("\n[9] Determinism — masking, scoring, routing identical across 5 runs");
for (const sc of scenarios) {
  const fingerprints = [];
  for (let i = 0; i < 5; i += 1) {
    const stub = stubCloud();
    const r = await analyzeText(sc.input, { patterns, escalate: stub });
    fingerprints.push(JSON.stringify({
      masked: r.maskedText, verdict: r.verdict, route: r.route, code: r.abstainCode,
      ids: r.matched.map((m) => m.id), iso: r.isolation.count, score: r.totalScore, calls: stub.calls,
    }));
  }
  check(`${sc.id} deterministic`, fingerprints.every((f) => f === fingerprints[0]));
}

// --- 10. Ledger scoring sanity ------------------------------------------------------------------
console.log("\n[10] Ledger scoring sanity");
{
  const mask = maskText(scenarios[0].input);
  const s = scoreText(mask.maskedText, mask, patterns);
  check("scenario A band is strong", s.band === "strong", `band=${s.band} total=${s.totalScore}`);
  check("ledger has >= 40 patterns", patterns.length >= 40, `got ${patterns.length}`);
}

// --- 11. Masking speed (measured, report only) ------------------------------------------------------
{
  const text = scenarios[0].input;
  const start = performance.now();
  const N = 200;
  for (let i = 0; i < N; i += 1) maskText(text);
  const avg = (performance.now() - start) / N;
  console.log(`\n[11] maskText average over ${N} runs (scenario A, ${text.length} chars): ${avg.toFixed(3)} ms`);
}

console.log(`\n==== BATTERY RESULT: ${passed} passed, ${failed} failed ====`);
if (failures.length) console.log("Failures:", failures.join(" | "));
process.exit(failed === 0 ? 0 : 1);
