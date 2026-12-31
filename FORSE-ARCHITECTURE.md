# Forse Architecture v2

Lessons from previous hackathon failure: scope cut early, demo path only,
freeze date, daily demo test, backup video early, no parallel versions.

## Layers
0. General Bot Assignment (Vireon flexibility layer)
   - Any role can be assigned any model/provider in UI; demo uses Gemini + Antigravity-built code only
   - Assignment registry: role, model, temperature, tools, permissions, cost cap
1. Team Leader Bot
   - Receives brief, decides procedures required vs alternatives when info lacking
   - Issues orders/jobs with acceptance criteria
2. Confirmation Bot
   - Sole job: agree/disagree with Team Leader decisions, with reasons
   - Disagreement -> Team Leader revises once -> human escalation if still split
3. Worker Bots (independent, job-scoped context)
   - Diagram Builder (professional process/fraud-path/org diagrams, deterministic layout from structured data, Gemini labels only)
   - Completeness Checker, Business Process Understanding, Process Audit,
     JE, Cash Flow, Contract, Consolidation, Controls, Planning
4. Reviewer per Worker (independent context, re-derive from source)
5. Coordinator Bot
   - Ensures every job done, no gaps/duplicates, state machine integrity
   - Only bot with whole-picture view; cannot edit findings
6. Risk Identifier + Double Checker
   - Cross-cutting risks across workers; re-checks high-risk findings
7. Final Reviewer
   - Checks final pack vs brief, evidence, reviewer verdicts; human sign-off after

## Improvements suggested
- Decision log: every Leader decision + Confirmation verdict stored, shown in demo
- Alternatives protocol: when info missing, Leader must list alternatives considered + why chosen
- Escalation rule: Leader/Confirmation split twice = human decides, bots stop
- Live token counter + cost estimator per job/bot/total; NO hard cap
- Confidence calibration: worker confidence vs reviewer verdict tracked in benchmark
- Fraud path view: process steps with bypass points highlighted
- One-click synthetic demo + recorded fallback run
