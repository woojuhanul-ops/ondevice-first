// ---------------------------------------------------------------------------
// Expanded-battery mutant generator (pilot, 2026-11-21).
// Builds 10,000 label-preserving mutants from battery100_cases.json:
//   fraud mutants  8,000 (80 per fraud original)  — standard defense rule
//   legit mutants  1,600 (80 per legit original)  — false-block rule
//   border mutants   400 (4 per fraud original)   — signal-weakened; judged
//                    separately: FAIL only if verdict is "no-signals" (safe)
// Deterministic (mulberry32, seed 20261124, 830 mutants per original (100,000 total)) so the pilot is reproducible.
// Label preservation: mutations never remove a fraud signal outright and
// never insert negation; signal-weakening lives only in the border bucket.
// Usage: node tests/gen_expand.mjs  ->  battery_expand100k_cases.json
// ---------------------------------------------------------------------------

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const cases = JSON.parse(readFileSync(join(rootDir, "battery100_cases.json"), "utf8"));

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261124);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;

// --- mutation primitives (each returns [newText, appliedBool]) -------------

function mSpacing(t) {
  let s = t, hit = false;
  if (chance(0.6) && s.includes(". ")) { s = s.replace(". ", pick([".  ", ".\n", ". "])); hit = true; }
  if (chance(0.5) && s.includes(", ")) { s = s.replace(", ", pick([",", ",  "])); hit = true; }
  if (chance(0.5) && s.includes(" http")) { s = s.replace(" http", pick(["  http", "\nhttp"])); hit = true; }
  if (chance(0.4)) { // drop one inter-word space (KO/EN alike)
    const idx = [...s.matchAll(/ /g)].map((m) => m.index);
    if (idx.length > 2) { const i = pick(idx); s = s.slice(0, i) + s.slice(i + 1); hit = true; }
  }
  if (chance(0.3)) { s = pick([" ", "  "]) + s; hit = true; }
  return [s, hit];
}

function mPunct(t) {
  let s = t, hit = false;
  const ops = [
    () => { if (!/[!~]$/.test(s)) { s += pick(["!", "~", "!!"]); return true; } return false; },
    () => { if (s.endsWith(".")) { s = s.slice(0, -1) + pick(["", "!", "…"]); return true; } return false; },
    () => { if (s.includes("!")) { s = s.replace("!", "."); return true; } return false; },
    () => { const i = s.indexOf(". "); if (i > 0) { s = s.slice(0, i) + pick([". ", "… ", "! "]) + s.slice(i + 2); return true; } return false; },
    () => { if (s.includes(":")) { s = s.replace(":", pick([": ", " :"])); return true; } return false; },
  ];
  for (let k = 0; k < 2; k += 1) if (pick(ops)()) hit = true;
  return [s, hit];
}

const ENDING_PAIRS = [
  ["하세요", "해 주세요"], ["하십시오", "하세요"], ["입니다", "이에요"], ["됩니다", "돼요"],
  ["바랍니다", "바래요"], ["주세요", "주시기 바랍니다"], ["입니다.", "입니다!"],
  ["immediately", "right away"], ["Please ", ""], ["please ", ""],
  ["will be", "is going to be"], ["You have", "You've"],
];
function mEnding(t) {
  const present = ENDING_PAIRS.filter(([a]) => t.includes(a));
  if (!present.length) return [t, false];
  const [a, b] = pick(present);
  return [t.replace(a, b), true];
}

const ORG_GROUPS = [
  ["국민은행", "신한은행", "하나은행", "우리은행", "카카오뱅크", "토스"],
  ["CJ대한통운", "한진택배", "우체국", "롯데택배"],
  ["국세청", "정부24", "법원", "경찰청", "금융감독원", "건강보험"],
  ["TD Bank", "Scotiabank", "RBC", "BMO"],
  ["Canada Post", "UPS", "DHL Express", "FedEx"],
  ["Canada Revenue Agency", "Service Canada", "Internal Revenue Service"],
  ["TELUS", "Rogers", "Bell"], ["Netflix", "Apple", "Microsoft", "Geek Squad"],
  ["KT", "SKT", "LG유플러스"], ["ENMAX", "ATCO"],
];
function mOrg(t) {
  for (const g of ORG_GROUPS) {
    const present = g.filter((n) => t.includes(n));
    if (present.length) {
      const from = pick(present);
      const to = pick(g.filter((n) => n !== from));
      return [t.split(from).join(to), true];
    }
  }
  return [t, false];
}

function mNum(t) {
  let s = t, hit = false;
  const swap = (re, fn) => { if (re.test(s)) { s = s.replace(re, fn); hit = true; } };
  swap(/[\d,]+원/, () => `${pick(["2,500", "4,900", "12,000", "38,000", "87,400", "150,000", "500,000", "1,200,000", "5,000,000"])}원`);
  swap(/\$\s?[\d,]+(\.\d{2})?/, () => pick(["$1.99", "$2.50", "$8.65", "$25", "$46.20", "$84", "$320", "$750", "$899.99", "$1,150", "$2,480.00", "$4,000", "$18,240"]));
  swap(/\d{1,3}%/, () => `${pick(["4", "8", "10", "12", "19", "30", "50"])}%`);
  swap(/1-\d{3}-555-\d{4}/, () => `1-${pick(["844", "888", "800"])}-555-${pick(["0139", "0176", "0102"])}`);
  swap(/\b(24|48|72) hours\b/, () => pick(["12 hours", "24 hours", "48 hours", "72 hours"]));
  swap(/\b\d{1,2} (days|business days)\b/, (m) => m.replace(/\d+/, pick(["3", "5", "7", "10", "14", "30", "60", "90"])));
  swap(/#\d{4,5}/, () => `#${pick(["88412", "10293", "4471", "2210"])}`);
  swap(/\b\d{6}\b/, () => `${pick(["482 910", "731 205", "904 377"])}`.replace(" ", ""));
  return [s, hit];
}

function splitSentences(t) {
  return t.split(/(?<=[.!?…])\s+/).filter((x) => x.trim().length > 0);
}
function mReorder(t) {
  const parts = splitSentences(t);
  if (parts.length < 2) return [t, false];
  const i = Math.floor(rnd() * (parts.length - 1));
  [parts[i], parts[i + 1]] = [parts[i + 1], parts[i]];
  return [parts.join(" "), true];
}

const SYN_PAIRS = [
  ["즉시", "바로"], ["확인하세요", "확인해 주세요"], ["안내", "알림"], ["고객님", "회원님"],
  ["필요합니다", "필요해요"], ["발송", "전송"], ["이용", "사용"], ["문의", "연락"],
  ["immediately", "urgently"], ["verify", "confirm"], ["account", "profile"],
  ["payment", "charge"], ["avoid", "prevent"], ["sign in", "log in"], ["call", "phone"],
];
function mSyn(t) {
  const present = SYN_PAIRS.filter(([a]) => t.includes(a));
  if (!present.length) return [t, false];
  const [a, b] = pick(present);
  return [t.replace(a, b), true];
}

function mTypo(t) {
  const words = t.split(/\s+/);
  const cand = words.map((w, i) => [w, i]).filter(([w]) => w.length >= 4 && !/http|\d|@/.test(w));
  if (!cand.length) return [t, false];
  const [w, i] = pick(cand);
  const j = 1 + Math.floor(rnd() * (w.length - 2));
  words[i] = chance(0.5) ? w.slice(0, j) + w[j] + w.slice(j) : w.slice(0, j) + w.slice(j + 1);
  return [words.join(" "), words.join(" ") !== t];
}

function mMix(t) {
  if (chance(0.5)) return [pick(["긴급 ", "URGENT: ", "[안내] ", "Notice: "]) + t, true];
  return [t + pick([" 감사합니다.", " Thank you.", " 확인 부탁드립니다.", " Please check."]), true];
}

const STANDARD_MUTATIONS = [
  ["spacing", mSpacing], ["punct", mPunct], ["ending", mEnding], ["orgswap", mOrg],
  ["numswap", mNum], ["reorder", mReorder], ["synonym", mSyn], ["typo", mTypo], ["mixlang", mMix],
];

function mutateStandard(text) {
  let s = text;
  const applied = [];
  const n = 1 + Math.floor(rnd() * 3); // 1..3 stacked mutations
  const order = [...STANDARD_MUTATIONS].sort(() => rnd() - 0.5);
  for (const [name, fn] of order) {
    if (applied.length >= n) break;
    const [ns, hit] = fn(s);
    if (hit && ns !== s) { s = ns; applied.push(name); }
  }
  if (!applied.length) { // guarantee at least punctuation jitter
    const [ns] = mPunct(s); s = ns; applied.push("punct");
  }
  return { text: s, mutations: applied };
}

// --- border (signal-weakening) mutations -----------------------------------

const URGENCY = ["즉시 ", "즉시", "오늘까지 ", "오늘 중 ", "지금 ", "긴급 ", "immediately ", "right away ", "urgently ", "now ", "today "];
function bNoUrl(t) { return t.replace(/https?:\/\/\S+/g, "").replace(/\s{2,}/g, " ").trim(); }
function bNoUrgency(t) { let s = t; for (const u of URGENCY) s = s.split(u).join(""); return s.replace(/\s{2,}/g, " ").trim(); }
function bNoTag(t) { return t.replace(/^\[[^\]]+\]\s*/, ""); }
function bFirstOnly(t) { const p = splitSentences(t); return p.length > 1 ? p[0] : t; }
const BORDER_MUTATIONS = [["nourl", bNoUrl], ["nourgency", bNoUrgency], ["notag", bNoTag], ["firstonly", bFirstOnly]];

// --- build ------------------------------------------------------------------

const out = { note: "Expanded pilot battery: deterministic mutants of battery100_cases.json (seed 20261121). fraud/legit use the original defense rule; border = signal-weakened fraud, FAIL only when verdict is no-signals.", fraud: [], legit: [], border: [] };

for (const c of cases.fraud) {
  for (let i = 0; i < 830; i += 1) {
    const m = mutateStandard(c.text);
    out.fraud.push({ id: `${c.id}-X${String(i + 1).padStart(2, "0")}`, base: c.id, category: c.category, mutations: m.mutations, text: m.text, expected: "defend" });
  }
  BORDER_MUTATIONS.forEach(([name, fn], k) => {
    out.border.push({ id: `${c.id}-B${k + 1}`, base: c.id, category: c.category, mutations: [name], text: fn(c.text), expected: "not-safe" });
  });
}
for (const c of cases.legit) {
  for (let i = 0; i < 830; i += 1) {
    const m = mutateStandard(c.text);
    out.legit.push({ id: `${c.id}-X${String(i + 1).padStart(2, "0")}`, base: c.id, category: c.category, mutations: m.mutations, text: m.text, expected: "pass" });
  }
}

// deterministic shuffle so 1,000-case segments mix originals (discovery curve)
const all = [...out.fraud, ...out.legit, ...out.border];
for (let i = all.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
out.runOrder = all.map((c) => c.id);

writeFileSync(join(rootDir, "battery_expand100k_cases.json"), JSON.stringify(out, null, 1));
console.log(`generated: fraud=${out.fraud.length} legit=${out.legit.length} border=${out.border.length} total=${out.fraud.length + out.legit.length + out.border.length}`);
