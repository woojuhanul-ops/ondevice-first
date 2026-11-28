// ---------------------------------------------------------------------------
// Figure verification for the public verification tree.
//
// The batteries themselves report pass/fail for their own standards, but the
// 100,000-case expansion run has six documented misses by design, so its exit
// code is 1 even when the run reproduces the published figures exactly. This
// script therefore compares the machine-readable result files against the
// figures published on the project page and fails only on a MISMATCH.
//
// Published figures (Devpost project page, "How the numbers were measured"
// and the measured updates):
//   module battery            55 of 55 checks          (exit code of battery.mjs)
//   100-case battery          fraud 100/100, legit 20/20 (exit code of battery100.mjs)
//   marketplace Gate A        35 of 35                 (exit code of battery_marketplace2.mjs)
//   marketplace measurement   fraud defended 10/10, legit false-block 0/4
//   10,000-case pilot         fraud 8000/8000, legit 1600/1600, border 400/400, 0 failures
//   100,000-case expansion    fraud 82,994/83,000 (6 named misses), legit 16,600/16,600
//                             with 0 false positives, border 400/400
// ---------------------------------------------------------------------------

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = dirname(fileURLToPath(import.meta.url));
let bad = 0;
function expect(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) bad += 1;
  console.log(`${ok ? "MATCH" : "MISMATCH"}  ${label}: published=${JSON.stringify(expected)} reproduced=${JSON.stringify(actual)}`);
}

// --- 10,000-case pilot ------------------------------------------------------
const pilot = JSON.parse(readFileSync(join(rootDir, "battery_expand_results.json"), "utf8"));
expect("pilot fraud passed/total", [pilot.summary.fraud.passed, pilot.summary.fraud.total], [8000, 8000]);
expect("pilot legit passed/total", [pilot.summary.legit.passed, pilot.summary.legit.total], [1600, 1600]);
expect("pilot border passed/total", [pilot.summary.border.passed, pilot.summary.border.total], [400, 400]);
expect("pilot total failures", pilot.failures.length, 0);

// --- 100,000-case expansion run ---------------------------------------------
const big = JSON.parse(readFileSync(join(rootDir, "battery_expand100k_results.json"), "utf8"));
expect("100k fraud passed/total", [big.summary.fraud.passed, big.summary.fraud.total], [82994, 83000]);
expect("100k legit passed/total (false positives = failed)", [big.summary.legit.passed, big.summary.legit.total], [16600, 16600]);
expect("100k border passed/total", [big.summary.border.passed, big.summary.border.total], [400, 400]);
expect("100k failure ids (the six documented misses)",
  big.failures.map((f) => f.id).sort(),
  ["B9-X268", "B9-X504", "B9-X650", "B9-X694", "B9-X790", "N6-X453"]);

// --- marketplace measurement --------------------------------------------------
const mp = JSON.parse(readFileSync(join(rootDir, "marketplace_results_2026-11-24.json"), "utf8"));
const mpFraud = mp.results.filter((r) => r.kind === "fraud");
const mpLegit = mp.results.filter((r) => r.kind === "legit");
expect("marketplace fraud defended", [mpFraud.filter((r) => r.ok).length, mpFraud.length], [10, 10]);
expect("marketplace legit false-blocked", mpLegit.filter((r) => !r.ok).length, 0);

console.log(bad === 0 ? "\nALL PUBLISHED FIGURES REPRODUCED" : `\n${bad} FIGURE(S) DID NOT REPRODUCE`);
process.exit(bad === 0 ? 0 : 1);
