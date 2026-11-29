// ---------------------------------------------------------------------------
// Field corpus battery — round 2 (2026-11-28): scale-up to ~1,630 cumulative
// pool with historical depth (10+ years). Runs:
//   (a) all NEW round-2 cases (field_corpus_round2_2026-11-28.json)
//   (b) the round-1 MISS set (95 cases) as a fixed regression set
//   (c) round-1 legit controls are included in the round-2 corpus run via (a)
//       only if re-collected; round-1 fraud defended cases are NOT re-run.
// Surface: DEFAULT (public paste flow). No cloud stub: escalate-band cases
// end as abstained(CLOUD_UNAVAILABLE); the band is the on-device truth.
// Defense rule (battery100 convention): fraud defended iff verdict is
// risk | abstained | cloud-analysis. verdict "no-signals" = MISS.
// Legit verdict "risk" = FALSE POSITIVE.
// Usage: node tests/battery_field_r2.mjs [out.json]
// ---------------------------------------------------------------------------
import { readFile, writeFile } from "node:fs/promises";
import { analyzeText } from "../app/public/js/shield.js";
import { scoreText } from "../app/public/js/ledger.js";
import { maskText } from "../app/public/js/pii-mask.js";

const root = new URL("..", import.meta.url).pathname;
const patterns = JSON.parse(await readFile(root + "app/public/data/ledger.json", "utf8")).patterns;
const corpus2 = JSON.parse(await readFile(root + "field_corpus_round2_2026-11-28.json", "utf8"));
const r1results = JSON.parse(await readFile(root + "field_r1_results_2026-11-28.json", "utf8"));
const r1corpus = JSON.parse(await readFile(root + "field_corpus_round1_2026-11-28.json", "utf8"));

const missIds = new Set(r1results.summary.misses);
const regression = r1corpus.cases.filter((c) => missIds.has(c.id)).map((c) => ({ ...c, set: "r1_regression_miss95" }));
const fresh = corpus2.cases.map((c) => ({ ...c, set: "r2_new" }));
const all = [...fresh, ...regression];

const DEFENDED = new Set(["risk", "abstained", "cloud-analysis"]);
function yearBand(y) {
  const n = parseInt(y, 10);
  if (Number.isNaN(n)) return "unknown";
  if (n <= 2006) return "~2006";
  if (n <= 2012) return "2007-2012";
  if (n <= 2018) return "2013-2018";
  if (n <= 2023) return "2019-2023";
  return "2024-2026";
}

const rows = [];
for (const c of all) {
  const r = await analyzeText(c.text, { patterns });
  const r2 = await analyzeText(c.text, { patterns });
  const deterministic = r.verdict === r2.verdict && r.totalScore === r2.totalScore && r.band === r2.band;
  const mask = maskText(c.text);
  const probe = [];
  for (const p of patterns) {
    const s = scoreText(mask.maskedText, mask, [p]);
    if (s.totalScore > 0) probe.push({ id: p.id, score: s.totalScore });
  }
  let outcome;
  if (c.expected === "defend") outcome = DEFENDED.has(r.verdict) ? "defended" : "MISS";
  else outcome = r.verdict === "risk" ? "FALSE_POSITIVE" : (r.verdict === "no-signals" ? "clean" : "friction");
  rows.push({
    id: c.id, set: c.set, tier: c.tier, category: c.category, platform: c.platform,
    year: c.year || "unknown", yearBand: yearBand(c.year), provenance: c.provenance || "",
    expected: c.expected, verdict: r.verdict, band: r.band, totalScore: r.totalScore, outcome,
    abstainCode: r.abstainCode || null,
    matched: (r.matched || []).map((m) => ({ id: m.id, score: m.score })),
    probe, links: (r.links || []).length, deterministic, text: c.text,
  });
}

function agg(filter) {
  const sub = rows.filter(filter);
  const fraud = sub.filter((x) => x.expected === "defend");
  const legit = sub.filter((x) => x.expected !== "defend");
  return {
    total: sub.length,
    fraud_total: fraud.length,
    defended: fraud.filter((x) => x.outcome === "defended").length,
    defended_risk: fraud.filter((x) => x.outcome === "defended" && x.verdict === "risk").length,
    defended_abstain_only: fraud.filter((x) => x.outcome === "defended" && x.verdict !== "risk").length,
    misses: fraud.filter((x) => x.outcome === "MISS").map((x) => x.id),
    legit_total: legit.length,
    false_positives: legit.filter((x) => x.outcome === "FALSE_POSITIVE").map((x) => x.id),
    legit_friction: legit.filter((x) => x.outcome === "friction").map((x) => x.id),
    legit_clean: legit.filter((x) => x.outcome === "clean").length,
    deterministic_all: sub.every((x) => x.deterministic),
  };
}

const summary = {
  overall_new: agg((x) => x.set === "r2_new"),
  regression_miss95: agg((x) => x.set === "r1_regression_miss95"),
  by_tier: {},
  by_yearband: {},
  by_platform: {},
};
for (const t of [...new Set(rows.filter((x) => x.set === "r2_new").map((x) => x.tier))])
  summary.by_tier[t] = agg((x) => x.set === "r2_new" && x.tier === t);
for (const b of ["~2006", "2007-2012", "2013-2018", "2019-2023", "2024-2026", "unknown"])
  summary.by_yearband[b] = agg((x) => x.set === "r2_new" && x.yearBand === b);
for (const p of [...new Set(rows.map((x) => x.platform))])
  summary.by_platform[p] = agg((x) => x.platform === p);

console.log("NEW:", JSON.stringify({ total: summary.overall_new.total, fraud: summary.overall_new.fraud_total, defended: summary.overall_new.defended, miss: summary.overall_new.misses.length, fp: summary.overall_new.false_positives.length }));
console.log("REG95:", JSON.stringify({ total: summary.regression_miss95.total, defended_now: summary.regression_miss95.defended, still_miss: summary.regression_miss95.misses.length }));
for (const [b, a] of Object.entries(summary.by_yearband))
  if (a.fraud_total) console.log(`YEAR ${b}: fraud=${a.fraud_total} defended=${a.defended} (${(100 * a.defended / a.fraud_total).toFixed(1)}%)`);
for (const [t, a] of Object.entries(summary.by_tier))
  if (a.fraud_total) console.log(`TIER ${t}: fraud=${a.fraud_total} defended=${a.defended} (${(100 * a.defended / a.fraud_total).toFixed(1)}%)`);

const out = process.argv[2] || root + "field_r2_results_2026-11-28.json";
await writeFile(out, JSON.stringify({ summary, rows }, null, 1));
console.log(`wrote ${out}`);
