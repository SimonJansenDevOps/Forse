# Forse Self-Improver (Simon direction 2026-12-31)
## Human review gate
After each process/run, human reviewer inspects full detailed bot reports before approving process: per bot mandate, inputs/evidence refs, reasoning summary, findings, reviewer verdicts, tokens/cost, disagreements, incomplete/escalations. Approve / approve with comments / reject per process and per bot.
## Improver Bot
Inputs: independent reviewer comments (rejections, weak evidence, false positives/negatives), human reviewer comments, run metrics (planted score, false alarms, uncited blocked, incomplete correctly flagged), ground-truth scoring where test set.
Output: proposed change to a specific bot's instructions/process only: diff old->new, reason, evidence examples, expected improvement, risk, affected bots.
## No backwards change controls
1. Versioned instructions, never overwrite live version; proposal = new version candidate.
2. Human approves proposal before activation; improver cannot self-activate.
3. Regression test candidate against all 6 test sets (perfect clean, 2 SoD design, paper!=practice, missing info, hidden IBAN fraud) before activation. Must not regress: clean set stays clean, fraud still caught, missing still escalates, SoD still flagged.
4. Champion/challenger: candidate scores >= current on every set, strictly better on target weakness, else rejected/parked.
5. Scope lock: cannot weaken evidence citation, reviewer independence, human sign-off, ground-truth hiding, no-hallucination rules. Those are immutable guardrails.
6. One bot/one change at a time, changelog, rollback to previous version one click.
7. Confirmation Bot reviews improver proposal agree/disagree; disagreement -> human decides.
8. Audit log: who/what proposed, test results, human approver, activation date.
## UI
War room: Improver bot node, proposal card slides to human, regression scoreboard 6 sets current vs candidate, approve/reject, version history per bot on hover/click.
