// Field-sample reproduction harness.
//
// Runs both field-sample batteries against the public (masked) corpora
// in this directory and compares every result with expected_results.json:
//   - round 1: 183 cases  -> defended 160 / 163 fraud, 0 false positives
//   - round 2: 1,689 new fraud + 140 legit + 95-case regression set
//              -> defended 755 / 1,689 fraud, 0 false positives,
//                 regression set now defended 92 / 95
//
// Usage:  node run.mjs        (Node.js 18+, no dependencies, no network)
// Exit code 0 = every figure and every per-case verdict reproduced.

import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const outDir = join(root, ".out");
mkdirSync(outDir, { recursive: true });

const canon = (v) => {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") {
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  }
  return JSON.stringify(v);
};

let failures = 0;
const check = (label, actual, expected) => {
  const ok = canon(actual) === canon(expected);
  console.log(`${ok ? "MATCH  " : "FAIL   "} ${label}`);
  if (!ok) {
    failures += 1;
    console.log(`         expected: ${canon(expected).slice(0, 300)}`);
    console.log(`         actual:   ${canon(actual).slice(0, 300)}`);
  }
};

const expected = JSON.parse(readFileSync(join(root, "expected_results.json"), "utf8"));

function runBattery(script, outName) {
  const outPath = join(outDir, outName);
  execFileSync(process.execPath, [join(root, "tests", script), outPath], { stdio: "inherit" });
  return JSON.parse(readFileSync(outPath, "utf8"));
}

function compareCases(label, actualRows, expectedMap, keyFn) {
  let diffs = 0;
  for (const row of actualRows) {
    const exp = expectedMap[keyFn(row)];
    if (!exp) { diffs += 1; console.log(`FAIL    ${label}: unexpected case ${keyFn(row)}`); continue; }
    for (const f of ["verdict", "band", "totalScore", "outcome"]) {
      if (row[f] !== exp[f]) {
        diffs += 1;
        console.log(`FAIL    ${label} ${keyFn(row)}: ${f} expected ${exp[f]}, got ${row[f]}`);
      }
    }
  }
  const missing = Object.keys(expectedMap).length - actualRows.length;
  if (missing !== 0) { diffs += 1; console.log(`FAIL    ${label}: row count differs by ${missing}`); }
  console.log(`${diffs === 0 ? "MATCH  " : "FAIL   "} ${label}: per-case verdict/band/score/outcome (${actualRows.length} rows)`);
  failures += diffs;
}

console.log("— Round 1 battery (183 cases) —");
const r1 = runBattery("battery_field_r1.mjs", "round1_results.json");
check("round1 summary", r1.summary, expected.round1.summary);
compareCases("round1", r1.rows, expected.round1.cases, (r) => r.id);

console.log("— Round 2 battery (1,829 new cases + 95-case regression) —");
const r2 = runBattery("battery_field_r2.mjs", "round2_results.json");
check("round2 summary", r2.summary, expected.round2.summary);
compareCases("round2", r2.rows, expected.round2.rows, (r) => r.id + "|" + r.set);

console.log("");
if (failures === 0) {
  console.log("REPRODUCTION: PASS — defended 160/163 (round 1), 755/1,689 (round 2), 0 false positives, regression 92/95.");
} else {
  console.log(`REPRODUCTION: FAIL — ${failures} mismatch(es). See lines above.`);
  process.exit(1);
}
