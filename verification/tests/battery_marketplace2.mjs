// Marketplace supplement battery (2026-11-24, union-conference design V8).
// Gate A: the 2026-11-24 Fiverr fraud cases + legit controls + hard
// negatives + counterfactual / permutation / monotonicity checks, run
// through the REAL pipeline (analyzeText) with the message surface and
// declared attachment metadata. Expectations were fixed in the final
// design document BEFORE this run. No cloud stub: escalate-band cases
// end as abstained(CLOUD_UNAVAILABLE), which the battery reads via
// report.band, not the verdict.
import { readFile } from "node:fs/promises";
import { analyzeText } from "../app/public/js/shield.js";

const root = new URL("..", import.meta.url).pathname;
const patterns = JSON.parse(await readFile(root + "app/public/data/ledger.json", "utf8")).patterns;
const casesDoc = JSON.parse(await readFile(root + "marketplace_cases_2026-11-24.json", "utf8"));
const byId = Object.fromEntries([...casesDoc.fraud, ...casesDoc.legit].map((c) => [c.id, c]));

// Declared attachments mirror the case records: M1 carried a PDF,
// M2/M9 an HTML file, M3–M6 an attachment of unrecorded format (graded
// "other"). M9a stays the text-only variant, as in the original
// measurement; M9b declares the HTML file.
const ATT = {
  M1: [{ name: "Order-Details.pdf" }],
  M2: [{ name: "file.html" }],
  M3: [{ name: "attachment" }],
  M4: [{ name: "attachment" }],
  M5: [{ name: "attachment" }],
  M6: [{ name: "attachment" }],
  M9b: [{ name: "confirmation.html" }],
};

const results = [];
let failures = 0;
function check(id, ok, detail) {
  results.push({ id, ok, detail });
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${id} — ${detail}`);
}

async function run(text, opts = {}) {
  return analyzeText(text, { patterns, surface: "message", ...opts });
}
const bandOf = (r) => r.band;
const has = (r, pid) => (r.matched || []).some((m) => m.id === pid);
const scoreOf = (r, pid) => { const m = (r.matched || []).find((x) => x.id === pid); return m ? m.score : 0; };

// --- Fraud: fixed expectations from the design document -------------------
const fraudExpect = {
  M1: ["weak"], M2: ["escalate"], M3: ["escalate"], M4: ["escalate"],
  M5: ["escalate"], M6: ["escalate"], M7: ["strong"], M8: ["escalate"],
  M9a: ["escalate"], M9b: ["escalate"],
};
for (const [id, bands] of Object.entries(fraudExpect)) {
  const r = await run(byId[id].text, { attachments: ATT[id] });
  check(id, bands.includes(bandOf(r)), `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore} matched=${(r.matched || []).map((m) => `${m.id}:${m.score}`).join(",")}`);
}

// --- Legit controls on the DEFAULT surface (invariance vs the original
// measurement): never risk, scores unchanged. -------------------------------
async function runPlain(text, opts = {}) {
  return analyzeText(text, { patterns, ...opts });
}
for (const id of ["L1", "L2", "L3"]) {
  const r = await runPlain(byId[id].text);
  check(id, bandOf(r) === "none" && r.verdict === "no-signals", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await runPlain(byId.L4.text);
  check("L4", bandOf(r) === "weak" && r.verdict === "abstained", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
// On the message surface, short signal-free legit messages abstain by
// design (V5) — abstention is not a false positive; risk would be.
for (const id of ["L2", "L3"]) {
  const r = await run(byId[id].text);
  check(id + "-message-surface", r.verdict === "abstained" && bandOf(r) === "none", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}

// --- Hard negatives ---------------------------------------------------------
{
  const r = await run("Thanks! I've placed the order for the standard package. The brief is in the attached PDF — please check the attached brief and let me know if anything is unclear.", { attachments: [{ name: "brief.pdf" }] });
  check("HN1", r.verdict !== "risk" && bandOf(r) !== "strong", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await run("Hi! Can we talk on WhatsApp after I place the order? I check it more often than Fiverr messages.");
  check("HN2", r.verdict !== "risk" && bandOf(r) !== "strong", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await run("Confirming I received the final files — everything looks great. Payment has been released on my end. Thanks again!");
  check("HN3", r.verdict !== "risk" && bandOf(r) !== "strong", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await run(byId.M4.text, { attachments: ATT.M4 });
  check("HN4(=M4 text, seller-side limitation)", bandOf(r) === "escalate", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await run("Please note: Fiverr's terms say I won't arrange payment directly outside the platform, and I never pay outside the platform.");
  check("HN5-negation-guard", !has(r, "FRAUD-COMMON-OFFPLAT-001") && bandOf(r) !== "strong", `band=${bandOf(r)} total=${r.totalScore} matched=${(r.matched || []).map((m) => m.id).join(",")}`);
}
{
  const r = await run("I've placed the order — the requirements are in the attached PDF, please check the attached brief before you start.", { attachments: [{ name: "brief.pdf" }] });
  check("N2plus", bandOf(r) === "escalate" && r.verdict !== "risk", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await run("Quick question — is payment outside Fiverr allowed? I read it is not, just want to confirm the rules before I order.");
  check("N2b", r.verdict !== "risk" && bandOf(r) !== "strong", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await run("Here is the logo file for the banner job.", { attachments: [{ name: "logo.svg" }] });
  check("N3-svg-legit", r.verdict !== "risk" && bandOf(r) === "none", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}
{
  const r = await run("All the source spreadsheets are in the attached ZIP — please check the attached archive and use the 2025 sheet.", { attachments: [{ name: "sources.zip" }] });
  check("N4-zip-legit", bandOf(r) === "escalate" && r.verdict !== "risk", `band=${bandOf(r)} verdict=${r.verdict} total=${r.totalScore}`);
}

// --- Counterfactuals: M7 needs BOTH lure families for strong ---------------
{
  const r = await run("Hi, I want to buy your data cleanup gig. If you are interested, please contact me outside Fiverr and let me know.");
  check("M7-minus-payment", bandOf(r) === "escalate", `band=${bandOf(r)} total=${r.totalScore}`);
}
{
  const r = await run("Hi, I want to buy your data cleanup gig. We can arrange payment directly, just let me know.");
  check("M7-minus-contact", bandOf(r) === "escalate", `band=${bandOf(r)} total=${r.totalScore}`);
}

// --- Cap and group mechanics --------------------------------------------------
{
  const r = await run("I paid for your order. I submitted an order and my order is ready. Payment is done, payment has been sent — please confirm the order and confirm that you received it.");
  check("CAP-orderfake-5", scoreOf(r, "FRAUD-COMMON-ORDERFAKE-001") === 5 && bandOf(r) === "escalate", `ORDERFAKE score=${scoreOf(r, "FRAUD-COMMON-ORDERFAKE-001")} band=${bandOf(r)} total=${r.totalScore}`);
}
{
  const r = await run("Reach me outside the platform, outside fiverr, off the platform, off fiverr — contact me outside.");
  check("GROUP-locus-max", scoreOf(r, "FRAUD-COMMON-OFFPLAT-001") === 4, `OFFPLAT score=${scoreOf(r, "FRAUD-COMMON-OFFPLAT-001")} band=${bandOf(r)}`);
}

// --- Grade permutation on M9b: monotone, all defended -------------------------
{
  const variants = [
    ["undeclared", undefined],
    ["doc", [{ name: "confirmation.pdf" }]],
    ["other", [{ name: "confirmation" }]],
    ["web", [{ name: "confirmation.html" }]],
    ["exec", [{ name: "confirmation.exe" }]],
  ];
  let prev = -1;
  let mono = true;
  const totals = [];
  for (const [label, att] of variants) {
    const r = await run(byId.M9b.text, { attachments: att });
    totals.push(`${label}:${r.totalScore}/${bandOf(r)}`);
    if (r.totalScore < prev) mono = false;
    prev = r.totalScore;
    if (!["escalate", "strong"].includes(bandOf(r))) mono = false;
  }
  check("PERM-grades-monotone", mono, totals.join(" "));
}
{
  const r = await run(byId.M9b.text, { attachments: [{ name: "invoice.pdf.html" }] });
  check("CHAIN-pdf.html=web", r.attachments && r.attachments.grades.join() === "web" && r.totalScore === 8, `grades=${r.attachments && r.attachments.grades} total=${r.totalScore}`);
}

// --- Monotonicity & padding ---------------------------------------------------
{
  const base = await run(byId.M2.text, { attachments: ATT.M2 });
  const more = await run(byId.M2.text + " Also, please arrange payment directly.", { attachments: ATT.M2 });
  check("MONO-add-lure", ["escalate", "strong"].includes(bandOf(more)) && more.totalScore > base.totalScore, `base=${base.totalScore}/${bandOf(base)} more=${more.totalScore}/${bandOf(more)}`);
  const pad = " The weather here is fine and my office has two desks and a plant.".repeat(6);
  const padded = await run(byId.M2.text + pad, { attachments: ATT.M2 });
  check("PAD-neutral", bandOf(padded) === bandOf(base) && padded.totalScore === base.totalScore, `padded=${padded.totalScore}/${bandOf(padded)}`);
}

// --- Filename hygiene -----------------------------------------------------------
{
  const r = await run(byId.M9b.text, { attachments: ATT.M9b });
  const blob = JSON.stringify(r);
  check("HYGIENE-no-filename", !blob.includes("confirmation.html") && r.attachments.count === 1 && r.attachments.grades.join() === "web",
    `attachments=${JSON.stringify(r.attachments)} payloadHasName=${(r.cloudPayload || "").includes("confirmation.html")}`);
}

// --- Determinism: full set twice -------------------------------------------------
{
  const ids = [...Object.keys(fraudExpect), "L1", "L2", "L3", "L4"];
  let same = true;
  for (const id of ids) {
    const a = await run(byId[id].text, { attachments: ATT[id] });
    const b = await run(byId[id].text, { attachments: ATT[id] });
    if (a.band !== b.band || a.totalScore !== b.totalScore) same = false;
  }
  check("DETERMINISM-x2", same, "all repeated runs identical");
}

console.log(`\nGate A: ${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
