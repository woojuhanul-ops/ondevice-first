# Verification batteries — reproduce the published figures

Every figure on this project's Devpost page comes from the batteries in this
folder. They execute the actual shipping modules (`public/js/config.js`,
`pii-mask.js`, `ledger.js`, `shield.js`, with `public/data/ledger.json`) —
not a reimplementation. The cloud path inside the Node batteries is a
deterministic stub, exactly as described on the project page; live cloud
behaviour is a separate browser verification and is not claimed here.

## Run them yourself

Requirements: Node.js 18 or newer. No dependencies to install.

```sh
cd verification
node tests/battery.mjs              # module battery            -> 55 of 55 checks
node tests/battery100.mjs           # 100-case battery          -> fraud 100/100, legit 20/20
node tests/battery100.mjs det       # determinism: 5 runs compared, all identical
node tests/battery_marketplace.mjs  # marketplace measurement   -> fraud defended 10/10, legit false-block 0/4
node tests/battery_marketplace2.mjs # marketplace Gate A        -> 35 of 35
node tests/battery_expand.mjs       # 10,000-case pilot         -> 8000/8000, 1600/1600, border 400/400
node tests/battery_expand100k.mjs   # 100,000-case expansion    -> fraud 82,994/83,000, legit 16,600/16,600, border 400/400
node verify_results.mjs             # compares result files against the published figures
```

Notes:

- The 100,000-case run exits with code 1 **by design**: it has six documented
  misses (compound corruption — a whitespace collapse and a typo hitting the
  same phrase at once). `verify_results.mjs` checks that the reproduced
  figures, including exactly those six case IDs, match the published ones.
- `app/` inside this folder holds byte-identical copies of the shipping
  modules and data files so the batteries run standalone. The GitHub Actions
  workflow re-syncs them from `public/` before every run, so CI always tests
  the code that is actually shipping.

## Continuous verification

The **Verification batteries** workflow (`.github/workflows/battery.yml`)
runs the full set on GitHub's runners — see the repository's **Actions** tab
for the public run logs and the result files attached to each run.

## The case sets

- `battery100_cases.json` — 100 fraud cases rebuilt from public scam
  typologies (Canadian Anti-Fraud Centre / police advisory categories) plus
  20 legitimate controls. All data is fictional: invented names, 555-range or
  test-format numbers, and `example.com` / `example.net` / `example.ca`
  domains only. No real incident text, no real malicious URLs, no real
  personal data.
- `battery_expand_cases.json` and `battery_expand100k_cases.json` — label-
  preserving mutations of the 100-case set, generated deterministically
  (mulberry32, seed 20261124) by `tests/gen_expand.mjs` and
  `tests/gen_expand_100k.mjs`: synonym swaps, typos, whitespace collapse,
  punctuation and structural edits — 80 mutations per original for the pilot,
  830 per original for the expansion run (83,000 fraud + 16,600 legit + 400
  boundary cases).
- `marketplace_cases_2026-11-24.json` — cases for the marketplace message
  surface, built from scam attempts received by a small freelance shop on
  2026-11-23/24. The case texts are pattern reconstructions, labeled per case
  (one one-line case is verbatim; it contains no personal identifiers).
  Sender display names and platform usernames are partially masked in this
  public copy under the project's privacy review standard; the batteries read
  only each case's `id` and `text`, so masking cannot change any result.

## What is not in this folder

Two further internal measurement batteries are not published: a public-corpus
battery whose source texts were collected verbatim from live public posts,
and a preserved-original real-case check. Their source material is internal
record — it contains live scam links and personal identifiers (real names,
phone numbers, wallet addresses) — so the texts are not redistributed. No
headline figure on the project page is produced by those two batteries; every
figure listed above is reproduced by the batteries in this folder.
