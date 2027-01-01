# AGENTS.md — Forse Repository & Release Governance

These rules apply to every coding agent working in `C:\AGY devs\Forse` (`https://github.com/SimonJansenDevOps/Forse`, live at `https://forse.volundstudio.com`).

## 1. Hard Security & Integrity Guardrails
- **API Keys Server-Only:** Never print, log, commit, or expose any API key value in browser code, git commits, exports, or screenshots. Keys live strictly in server-side `.env` / vault.
- **Ground Truth Isolation:** Ground truth / expected-answer files (`server/data/groundTruth.ts`, `*GROUND-TRUTH*`, `*EXPECTED*`, private test corpora) must **never** be committed to git, uploaded into engagements, or readable by bots (`canReadGroundTruth = false`). Production code must boot cleanly with zero ground truth files present.
- **No Credential Claims:** Simon is **not** an RA. Never label Simon or the human reviewer role `"RA"` anywhere in UI, reports, docs, or code.
- **Test-Only Elements Default OFF:** `show_test_elements` defaults to `false` in production/public/demo deployments.
- **Human Activation Gate:** Never auto-activate candidate instruction sets without explicit human approval and automatic pre-activation backup (keep last 5).

## 2. Version Numbering Rule
- **Tweaks / Fixes:** Increment ONLY the 3rd number (`v1.4.2` → `v1.4.3`).
- **Functionality Additions:** Increment ONLY the 2nd number and reset 3rd to `0` (`v1.4.x` → `v1.5.0`).
- **Major Version (`v2.0.0`):** Increment ONLY when Simon explicitly says *"this is a full next version"*.
- Every release must update `package.json`, `FORSE_APP_VERSION`, and `APP_RELEASE_CHANGELOG` in `shared/registry.ts`.

## 3. Mandatory Post-Acceptance Auto-Commit, Secret Scan & Tag Freeze Workflow
After every accepted release / milestone:
1. Run `npm run build` (`vite build && tsc --noEmit`) and `npx vitest run` — all acceptance tests must pass.
2. Verify `.gitignore` excludes `.env*` (except `.env.example`), `/data/`, `server/data/groundTruth.*`, `bot-instructions/.backups/`, `*.zip`, `Test data/`, and `forse-test-data-*`.
3. Run a secret & forbidden-file scan across all tracked/staged files (`0` key patterns, `0` ground-truth files).
4. Commit clean source changes with a concise versioned message, create/update an annotated git tag (`vX.Y.Z`), and push `main` + tag to `origin` (`https://github.com/SimonJansenDevOps/Forse.git`).
5. Report the exact commit SHA, tag name, and verification evidence in the delivery report.
