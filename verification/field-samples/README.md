# Field-Sample Reproduction Package

This package lets anyone re-run, on their own machine, the field-sample
measurements published for the on-device scam/contract checker in this
repository — no network, no dependencies, nothing to install beyond
Node.js 18 or newer.

The samples are real-world fraud/spam texts collected from public
sources (public research corpora and public agency/community postings),
plus a small set of legitimate control messages. They were run through
the checker by the project as field experience; they are **not** records
of end-user adoption.

## Published figures this package reproduces

| Run | Fraud samples | Defended | False positives on legit controls |
|---|---|---|---|
| Round 1 (2026-11-28) | 163 | **160** | 0 of 20 |
| Round 2 (2026-11-28) | 1,689 | **755** | 0 of 140 |
| Round-1 regression re-check | 95 (the round-1 starting-point misses) | **92** | — |

"Defended" means the checker did not let the message through: it ended
in a **risk** verdict, or it **abstained** (refused to clear the
message) rather than passing it. The split is reported explicitly, not
folded into a single number: round 1's 160 defended = **4 risk +
156 abstentions**; round 2's 755 defended = **10 risk +
745 abstentions** (per-case verdicts are itemised in
`expected_results.json`).

## Run it (about a minute)

```sh
node run.mjs
```

`run.mjs` executes both batteries and compares **every case's**
verdict, band, score and outcome — plus all headline figures — against
`expected_results.json`. It prints `REPRODUCTION: PASS` only if
everything matches. The individual batteries can also be run directly:

```sh
node tests/battery_field_r1.mjs out_r1.json
node tests/battery_field_r2.mjs out_r2.json
```

## Contents

- `field_corpus_round1_2026-11-28.json` — 183 cases (163 fraud + 20 legit controls), public masked edition
- `field_corpus_round2_2026-11-28.json` — 1,829 cases (1,689 fraud + 140 legit controls), public masked edition
- `tests/battery_field_r1.mjs`, `tests/battery_field_r2.mjs` — the battery runners (round 2 also re-runs the 95 round-1 misses as a regression set)
- `app/public/js/{shield,ledger,pii-mask,config}.js`, `app/public/data/ledger.json` — byte-identical copies of the shipped checker modules and phrase ledger
- `field_r1_results_2026-11-28.json` — the original round-1 baseline summary (defended 68/163 before rule improvements); the round-2 runner reads its `summary.misses` list to build the regression set. Per-case rows are omitted in this public file because they duplicate the corpus texts.
- `expected_results.json` — the expected summary and per-case results, from the project's runs after rule bundle 6 (2026-11-28)
- `run.mjs` — one-command reproduction harness

## About the public (masked) edition of the corpora

The internal corpora contain live scam links and personal identifiers,
so the public edition was masked under the project's 2026-11-24 legal
review standard before inclusion:

- URLs are defanged (`hxxp`, `[.]`) and host labels are masked; the
  nine public short-link services keep their domain (the checker
  matches it literally) with the path token masked. No clickable or
  copy-paste-usable live link remains — verified mechanically
  (0 raw URLs).
- Person-name and street-address spans are replaced with the checker's
  own `[NAME_1]` / `[ADDRESS_1]` tokens. Digit runs of 10+ digits are
  zeroed at the same length; phone-shaped numbers are zeroed the same
  way. One scam sender address was moved to the RFC 2606 reserved
  `.invalid` TLD.
- Mechanical post-masking verification: 0 wallet addresses, 0
  government-ID-shaped numbers, 0 card numbers (Luhn), 0 phone
  numbers, 0 residual domains, 0 reviewed persona names.

Because the checker's phrase matching runs on its own masked text and
its structural signals only test for the *presence* of links/wallets,
masking does not change its decisions — and that was verified, not
assumed: **every one of the 2,107 case rows in this package produces
exactly the same verdict, band, score and outcome as the internal
unmasked run.** One round-2 case's internal abstention *reason code*
differs (an unconfirmed name candidate is pre-masked in this edition);
its verdict, band, score and outcome are identical, and no published
figure is affected.

## Scope note

These results are reproduced by public execution of the shipped code
on the samples above. They describe the checker's behaviour on these
collected samples; they are not an independent audit, and they are not
a guarantee about future or unseen messages.
