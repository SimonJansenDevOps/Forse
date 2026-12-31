# Forse

**The AI audit team that checks itself.**

Built during the Gemini New Year Virtual Hackathon (Google DeepMind × Cerebral Valley), 31 Dec 2026 – 10 Jan 2027. Focus area: Future of Work.

## Problem
Fraud hides in plain sight in company books. A single AI can hallucinate. Small firms cannot afford a full audit team.

## Solution
Forse is a trustworthy multi-bot audit team powered by the Gemini API at runtime:

- **Team Leader** validates the brief, decides procedures and alternatives, splits work into jobs
- **Confirmation Bot** independently agrees or disagrees with Leader decisions
- **Worker bots** — completeness, business process understanding, process audit, journal entries, cash flow, contracts, consolidation, controls, diagrams
- **Independent Reviewers** re-derive findings from source evidence and can reject them
- **Coordinator** ensures every job is done, with no gaps
- **Risk Identifier + Double Checker + Final Reviewer** before human sign-off

Deterministic rules decide all numbers. Gemini explains, flags and drafts only. Every finding cites evidence. Uncited findings are auto-rejected.

## Demo
One-click synthetic company with planted fraud: duplicate payment, ghost vendor, approval bypass, round-sum journal entry, consolidation mismatch, cut-off manipulation and contract risk. Watch the bot team find, challenge and confirm each issue, with a live token counter and cost estimator, fraud-path diagram and final score.

## Tech
Gemini API (runtime), Antigravity-built, TypeScript, Vite, Tailwind.

## Status
Hackathon build in progress. Live app link and demo video to follow before submission deadline 10 Jan 2027 23:59 PT.
