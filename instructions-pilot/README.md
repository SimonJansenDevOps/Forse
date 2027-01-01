# Forse Instructions Pilot — README (v1.0, 2027-01-01)
Simon approved pilot 2027-01-01. Materiality: default NONE, fraud no threshold (see 00/01).

## Index
- `00-TEMPLATE-AND-ARCHITECTURE.md` — 3 layers explained, fixed templates, naming.
- `01-CORE-GUARDRAILS.md` — Layer 1 immutable, injected whole into every bot.
- `cycle-p2p.md` / `cycle-o2c.md` — Layer 2 benchmark: perfect flow, SoD, AC/MC catalogue,
  preventative/detective/corrective, fraud schemes, analytics formulas.
- `bot-team-leader.md`, `bot-confirmation.md` — planning/challenge pair (Sterreveld typology,
  cycle detection, optional-value proposals, single human gate dependency tags).
- `bot-p2p-worker.md` + `bot-p2p-reviewer.md` (blind), `bot-o2c-worker.md` + `bot-o2c-reviewer.md` (blind).
Note: registry (45 bots) has process_audit+reviewer but no dedicated O2C worker/reviewer —
pilot creates both; Antigravity registers roles, uses these files as mandate source.

## How pilot scoring old vs new works (16 blind cases)
Corpus: 6 sets + 10 scenarios as normal engagements. Ground truth/expected sheets held by
Pax/Simon OUTSIDE app, imported only into scoring module after runs; bots never see them.
Runs: same cases, same Ideal System version, same model/provider/settings recorded; A = current
registry instructions, B = pilot files (Leader/Confirmation/P2P/O2C only, other bots unchanged —
score pilot bots/cycles separately so unchanged bots don't dilute result).
Scorecard per bot/cycle/case/total: recall caught/missed, false positives, hallucinations
blocked/accepted (=0 required), classification accuracy, citation completeness %, amount
accuracy %, typology accuracy, cycle detection accuracy, escalation correctness, tokens/cost/time.
Composite weights: recall 30, false positives 15, hallucinations 20, classification 10,
citations 10, amount 5, typology/cycle 5, escalation 5 (=100; formula + weights in export).
Gate: B ≥ A on EVERY case composite AND better on target (P2P/O2C/typology) AND hallucinations
accepted 0 AND Confirmation AGREE → human may activate; backup previous set, keep last 5, restore.
Reperformance record: case hashes, instruction hashes/versions, Ideal System version, model/
settings, timestamps; export PDF/CSV/JSON. Expected sheets not yet downloaded by Simon
(deliberately, to avoid fake results) — scoring waits for Pax after reset; pilot design does not.

## Acceptance checklist (pilot design)
☐ Simon approves 3-layer template (00) ☐ materiality rule correct in every file (grep: no fraud
suppression) ☐ control IDs consistent cycle↔bot↔finding schema ☐ every bot file has all 12
template sections ☐ reviewer files blind, uncited auto-reject ☐ dependency tags present for
single gate ☐ no RA label ☐ ground truth nowhere in files ☐ Antigravity loads files versioned,
registry export matches, backup-5/restore works ☐ scoring A/B run + gate reported before activation.
Next after pilot pass: generate remaining 17 cycles + remaining bots from same template,
one conversion batch, same gate, human activation.
