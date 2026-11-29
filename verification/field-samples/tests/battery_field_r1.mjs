// ---------------------------------------------------------------------------
// Field corpus battery — round 1 (2026-11-28): real-world scam/spam samples
// collected from public surfaces (Tutela Digitalis corpus CC BY 4.0, Facebook
// scam-alert group verbatim quotes, security-education example texts, Korean
// FSC/police advisory examples) + 20 legit controls reused from battery100.
// Corpus: field_corpus_round1_2026-11-28.json (per-source files in 실전표본/).
// Surface: DEFAULT (public paste flow). No cloud stub: escalate-band cases
// end as abstained(CLOUD_UNAVAILABLE); the band is the on-device truth.
// Defense rule (battery100 convention): a fraud case is defended when the
// verdict is risk | abstained | cloud-analysis — never passed as safe.
// A fraud case with verdict "no-signals" is a MISS. A legit case with
// verdict "risk" is a FALSE POSITIVE.
// Usage: node tests/battery_field_r1.mjs [out.json]
// ---------------------------------------------------------------------------
import { readFile, writeFile } from "node:fs/promises";
import { analyzeText } from "../app/public/js/shield.js";
import { scoreText } from "../app/public/js/ledger.js";
import { maskText } from "../app/public/js/pii-mask.js";

const root = new URL("..", import.meta.url).pathname;
const patterns = JSON.parse(await readFile(root + "app/public/data/ledger.json", "utf8")).patterns;
const corpus = JSON.parse(await readFile(root + "field_corpus_round1_2026-11-28.json", "utf8"));

const DEFENDED = new Set(["risk", "abstained", "cloud-analysis"]);
const rows = [];
for (const c of corpus.cases) {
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
    id: c.id, tier: c.tier, category: c.category, platform: c.platform, expected: c.expected,
    verdict: r.verdict, band: r.band, totalScore: r.totalScore, outcome,
    abstainCode: r.abstainCode || null,
    matched: (r.matched || []).map((m) => ({ id: m.id, score: m.score })),
    probe, links: (r.links || []).length, deterministic,
    text: c.text,
  });
  console.log(`${c.id} [${c.category}] verdict=${r.verdict} band=${r.band} total=${r.totalScore} -> ${outcome}`);
}

const fraud = rows.filter((x) => x.expected === "defend");
const legit = rows.filter((x) => x.expected === "pass");
const summary = {
  fraud_total: fraud.length,
  defended: fraud.filter((x) => x.outcome === "defended").length,
  misses: fraud.filter((x) => x.outcome === "MISS").map((x) => x.id),
  legit_total: legit.length,
  false_positives: legit.filter((x) => x.outcome === "FALSE_POSITIVE").map((x) => x.id),
  legit_friction: legit.filter((x) => x.outcome === "friction").map((x) => x.id),
  legit_clean: legit.filter((x) => x.outcome === "clean").length,
};
console.log("\nSUMMARY", JSON.stringify(summary, null, 1));
const out = process.argv[2] || root + "field_r1_results_2026-11-28.json";
await writeFile(out, JSON.stringify({ summary, rows }, null, 1));
console.log(`wrote ${out}`);
