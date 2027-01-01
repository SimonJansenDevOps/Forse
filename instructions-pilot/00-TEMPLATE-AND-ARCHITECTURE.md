# Forse Instruction Architecture — Template (Pilot v1.0, 2027-01-01)

## The 3 layers, simply (for Simon)
Think of a courtroom. **Layer 1 = the law** (same for everyone, never changes in a case).
**Layer 2 = what perfect looks like for this type of transaction** (the benchmark).
**Layer 3 = one person's job description** (what this bot does, step by step).
Old v2/registry files mixed all three into ~2 KB per bot, 3–4 steps — a summary, so each run
the bot improvises the detail. BAND worked because instructions were executable. This pilot
separates the layers so detail is written once, reused, and cannot diverge between bots.

| Layer | File(s) | Changes when | Who may change |
|---|---|---|---|
| 1 Core guardrails | `01-CORE-GUARDRAILS.md` | Almost never | Simon only; self-improver NEVER |
| 2 Cycle instructions | `cycle-p2p.md`, `cycle-o2c.md`, later 19 cycles | Ideal System version published | Simon approves; in-app Ideal System is source |
| 3 Bot instructions | `bot-*.md` (45 bots eventually) | Conversion from Layer 2 + test gate | Self-improver proposes, human activates, backup last 5 |

A bot at runtime receives: Layer 1 (whole) + its Layer 3 file + only the Layer 2 cycle
sections its steps cite (by control ID). It never receives ground truth, expected findings,
other bots' reasoning (reviewers), or this template.

## Materiality rule (Simon, 2027-01-01 — applies in every file)
- **Default: NO materiality is set. Fraud has no materiality threshold.**
- Fraud, SoD-bypass, override and control-bypass tests: **no amount threshold — report every instance**, €1 or €1m.
- Other analytics: report all instances; rank by amount, and by % of benchmark if materiality is set.
- Materiality is OPTIONAL, only for audit-firm use: user selects benchmark (revenue default option,
  or profit before tax / total assets / equity) + %, performance materiality %, clearly trivial.
  Clearly-trivial may suppress only NON-fraud trivial items, only if user set it. Never suppress fraud.
- Team Leader proposes materiality only as an optional-value proposal at the single human review
  gate; until human approves, run proceeds with no materiality (fraud-first mode).

## Fixed template — every bot file, same sections, same order
1. Header: role ID, display name, layer/mandate band, version, source Ideal System version,
   paired bot, model/provider placeholder, change log.
2. Mandate (one paragraph, what success is, what this bot never does).
3. Inputs + completeness gate (exact documents/fields; missing → escalate, never clean verdict).
4. Ordered procedure steps, numbered, each citing control IDs tested (e.g. P2P-AC-02).
5. Analytics: exact formulas, population (full population, never sample unless stated),
   thresholds per materiality rule above.
6. Classification decision tree: design deficiency / operating failure / fraud suspected /
   missing evidence-escalate / false alarm — with the evidence needed for each.
7. Evidence citation format + worked examples (document/page/sheet/row/line, quoted value,
   expected vs shown, clickable ref).
8. Output schema (JSON fields, incl. `dependency_tags` for single human review gate §13 V5).
9. Self-check checklist (bot must pass every item before submitting).
10. Escalation / stop conditions.
11. Boundaries / must-not list.
12. Reviewer blind variant (for worker files: what paired reviewer re-derives, blind).

## Fixed template — every cycle file
Objective/assertions; theoretical perfect flow (actor/system/document per step); SoD role matrix
(Initiate/Authorise/Execute/Record/Custody/Reconcile/Review), forbidden combinations + risk,
minimum headcount + compensating controls; ITGC; application controls catalogue (stable IDs,
objective, exact rule/tolerance, block vs warning, frequency, evidence/log, assertion);
monitoring controls (owner/frequency/KPI threshold/escalation); preventative/detective/corrective;
fraud schemes; analytics formulas; typology variations; detection signal (run/skip rule).
Control IDs are the traceability spine: Ideal System → cycle file → bot step → finding →
scorecard. Never renumber an ID; deprecate and add new.

## Naming
Cycles: `P2P`, `O2C`, later `CASH, INV, FA, IA, PAY, OPEX, JE-R, JE-NR, LOAN, TAX, EQ, PROV,
LEASE, RP, M&A, MFG, INVST`. Controls: `<CYCLE>-AC-nn` application, `<CYCLE>-MC-nn` monitoring,
`<CYCLE>-SOD-nn` forbidden combination. Findings cite control ID + evidence refs.

## Pilot scope
Leader, Confirmation, P2P worker+reviewer, O2C worker+reviewer. Prove old-vs-new on 16 blind
cases (README scoring), then generate remaining cycles/bots mechanically from this template.
Simon is never labelled RA. Ground truth stays outside the app, scoring only.
