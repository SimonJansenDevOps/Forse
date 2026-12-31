# Forse Detailed Spec (companion to Antigravity prompt)
Project folder on Simon machine: C:\agy devs\forse
Put this file + ANTIGRAVITY-PROMPT-FORSE.md + FORSE-ARCHITECTURE.md in that folder.
Tell Antigravity: read all three files in project folder before coding.

## Bot mandates (adapted BAND)
Team Leader (Planner): decomposition, decisions, alternatives, no production findings.
Confirmation: agree/disagree Leader decisions only.
Workers (Builders): one job at a time, evidence, tests, handoff format.
Reviewers (Checkers): independent, re-derive, approve only with own evidence.
Coordinator (Integrator): state, completeness, merge only reviewer-approved.
Risk Identifier, Double Checker, Final Reviewer as architecture file.

## Schemas
Brief {engagement, client_synthetic, period, materiality, processes[], documents[], questions[]}
Job {id, worker_role, brief_ref, inputs[], acceptance_criteria[], status, tokens, est_cost}
Finding {id, job_id, title, amount, rule_id, evidence_refs[], source_excerpt, confidence, recommendation}
Review {finding_id, verdict confirm|reject|insufficient, reasons, evidence_refs[]}
Decision {id, leader_decision, alternatives[], rationale, confirmation_verdict, escalation}
Handoff {increment, owner, next_owner, evidence, assumptions, risks, status}

## Rules examples (deterministic)
JE: round sum >= materiality/2, weekend posting, duplicate amount+vendor+date,
just-below-approval-limit, dormant account, manual revenue entry.
Process: payment without PO/GRN, same user create+approve vendor, bank detail
change + payment within 7 days, duplicate invoice number.
Consolidation: intercompany balance mismatch > tolerance, unmatched elimination.
Cash flow: negative operating CF + rising debt, DSO spike, covenant headroom.
Contract: completion payment before acceptance, uncapped liability, auto-renewal.

## Synthetic dataset detail
Company: Noordwind Trading BV (synthetic). TB, 200 JE lines, 80 AP transactions,
P2P + O2C process descriptions, contract excerpt. Planted 7 errors listed in prompt.
Ground truth file hidden from bots, used only by scoring screen.

## Demo script 2 min
0:00 hook fraud hides, one AI hallucinates, Forse checks itself
0:20 one-click synthetic load, Leader jobs, Confirmation agrees/disagrees live
0:50 workers find, fraud path diagram builds
1:20 reviewer rejects weak finding, confirms ghost vendor with evidence
1:45 score 7/7, tokens/cost, human sign-off
1:55 close future of work trust

## Acceptance tests
- Gemini API called at runtime, visible in network/logs, no mock in live path
- Reviewer independence: separate context, cannot see worker reasoning
- Uncited finding auto-rejected test
- Leader/Confirmation split escalation test
- Planted score reproducible, false alarms counted
- Live app public, no login, public GitHub, no secrets
