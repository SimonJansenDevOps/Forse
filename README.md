# Forse — Assurance, re-assured

> **The AI audit team that checks itself.**

- **Live Application:** [https://forse.volundstudio.com](https://forse.volundstudio.com)
- **Public Repository:** [https://github.com/SimonJansenDevOps/Forse](https://github.com/SimonJansenDevOps/Forse)
- **Current Release:** `v1.10.0`

---

## What Forse Does

Forse is a multi-bot assurance and internal-control verification platform built around a live **War Room** instead of a static dashboard. Rather than trusting a single LLM prompt, Forse separates work across **71 specialized roles** (18 grouped monoliths) with strict **Builder vs. Blind Checker** isolation:

1. **Layer 1 — Team Leader & Confirmation Bot (Challenge Loop):** Inspects uploaded engagement evidence, determines the Sterreveld company typology, detects which audit cycles are present (skipping absent cycles with stated reasons), and proposes optional scoping/materiality values. The Confirmation Bot independently challenges every decision; two-round splits halt execution for mandatory human escalation.
2. **Layer 2 — Cycle Benchmarks (Ideal System):** Verbatim structured cycle instructions (P2P, O2C, Inventory & Manufacturing, Personnel & Payroll, Cash & Low-CPI, Consolidation & Cut-Off) governed by immutable **Layer 1 Core Guardrails (`G1–G11`)**.
3. **Layer 3 — Specialist Workers & Layer 4 — Blind Reviewers:** Every worker finding must cite primary source records (document, sheet, row, or page). Paired **Blind Reviewers** receive **only** the finding claim fields and primary source records — **never** the worker's reasoning or confidence (`worker_reasoning_excluded = true`, verified by automated canary-marker isolation test `P3.4-CANARY-21`). Uncited or uncorroborated claims are automatically rejected (`0` hallucinations accepted).
4. **Layer 5–8 — Coordinator, Risk Identifier, Double Checker, Final Reviewer & Self-Improver:** Merges only reviewer-confirmed findings, deduplicates distinct exposure across separated categories (Fraud, Operating, FS/Assets/Loans, Low-CPI Channel, Incomplete PBC), masks IBANs (last 4 digits only), and gates final sign-off behind human approval.

---

## Gemini Runtime Architecture

- **Server-Side Only:** All live Gemini API calls run exclusively through the Express backend (`server/engine/geminiClient.ts` using `@google/genai`, default model `gemini-3.5-flash-lite`). API keys live strictly in server-side `.env` / vault storage and are **never** sent to the browser or committed to GitHub.
- **Real Usage Telemetry:** Live runs drive War Room ECG heartbeats, traffic pulses, token counts (`inputTokens`, `outputTokens`, `totalTokens`), and EUR cost estimates directly from Gemini `usageMetadata`.
- **Rate-Limit Resilience:** Server-side multi-key rotation on HTTP `429` / quota exhaustion with `retryDelay` pacing and visible `"Rate limited — retrying in Xs"` UI state.
- **Live vs. Recorded Clarity:** Live runs are clearly badged `● LIVE RUN`; historical replays are badged `■ RECORDED RUN`.

---

## Disclosures

- **Built with Google Antigravity:** Forse was designed, engineered, and iteratively verified with [Google Antigravity](https://antigravity.google/), using Antigravity's agentic coding, browser verification, and automated testing workflows.
- **Synthetic Data Only:** All example engagements (including *Noordwind Trading BV*) are **100% synthetic test data**. No real client financial statements, personal IBANs, or confidential audit records are included in this repository.
- **Publicly Intended Instructions:** The `instructions-pilot/` (Layer 1 Core Guardrails `G1–G11`, Layer 2 Cycle Benchmarks, Layer 3 Pilot Bots) and `bot-instructions/` (24 versioned per-role instruction files) directories are **intentionally public** as Forse's transparent, auditable assurance methodology.
- **Blind Testing & Ground Truth Isolation:** Private evaluation scenarios and ground-truth/expected answer sheets are **excluded from this public repository** and are never accessible to audit bots at runtime (`canReadGroundTruth = false`).
- **Human Sign-Off & Governance:** Forse is an assurance decision-support tool. Every formal engagement report requires explicit human review and sign-off; no automated credential or statutory auditor (RA) title is claimed.

---

## Local Setup & Quickstart

### Prerequisites
- **Node.js 20+** and **npm 10+**
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. Clone & Install
```bash
git clone https://github.com/SimonJansenDevOps/Forse.git
cd Forse
npm install
```

### 2. Configure Environment (No Secrets in Repo)
```bash
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=<your-key>
```

### 3. Build & Run
```bash
# Production build (Vite client + TypeScript check)
npm run build

# Start Express API & War Room server (serves built client on http://localhost:3001)
npx tsx server/index.ts
```

For hot-reload development (client + server):
```bash
npm run dev
```

### 4. Run Automated Tests
```bash
npx vitest run
```

---

## Architecture Overview

```text
├── shared/                 # Zod schemas, 49-role registry, single-source integrity helpers
├── server/
│   ├── index.ts            # Express 5 API, SSE War Room stream, server-side Gemini proxy
│   ├── ingestion/          # Document register (SHA-256), PDF/XLSX/CSV/EML parsers
│   ├── engine/             # Orchestrator, deterministic cycle engines, blind reviewers, PDF report
│   └── persistence/        # Run history, engagement sessions, backups (max 5)
├── src/                    # React 19 + Tailwind War Room, Engagements, Settings, Report UI
├── instructions-pilot/     # 3-layer verbatim Core (G1–G11), Cycle, and Pilot Bot instructions
├── bot-instructions/       # Versioned per-role instruction files
└── tests/                  # Automated Vitest acceptance suite
```
