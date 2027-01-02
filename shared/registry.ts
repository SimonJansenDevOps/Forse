import type { BotAssignment, BotRoleId, WorkerRole } from './schemas.js';

export const FORSE_APP_VERSION = 'v1.13.1';
export const FORSE_BASELINE_VERSION = 'v1.1.68';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const USD_TO_EUR = 0.92;

export interface AppReleaseChangelogEntry {
  version: string;
  date: string;
  type: 'baseline' | 'functionality' | 'tweak';
  summary: string;
  files_changed: string[];
}

export const APP_RELEASE_CHANGELOG: AppReleaseChangelogEntry[] = [
  {
    version: 'v1.13.1',
    date: '2027-01-02',
    type: 'tweak',
    summary:
      'Cinematic Landing Video Playback, Preloader, Transitions, On-Demand Story & War Room Morph: added media-src \'self\' blob: to Express CSP; built Forse Logo in-memory asset preloader (fetches all 10 .mp4 clips + 6 .webp images into Blob URLs before starting cinematics for zero buffering delay); implemented double-buffered <video> playback chaining real scene clips and 2s transition videos (transition1-2..4-5, rewind-2s) via onEnded; hid story/narrative presentation card by default so it opens only on clicking the Story button; added smooth 950ms scale/dissolve morph from Scene 5 directly into the living War Room with the most recently run session pre-selected.',
    files_changed: [
      'server/index.ts',
      'src/components/LandingScrollView.tsx',
      'src/App.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.13.0',
    date: '2027-01-02',
    type: 'functionality',
    summary:
      'Cinematic Scrolling Landing Page & Startup Flow: extracted all 29 assets from forse-landing-assets.zip into public/landing/ (5 stills, 4s/6s/original scene clips, 2s transitions, 2s rewind, transparent logo); built LandingScrollView with scroll-driven + auto-play 5-scene story (<= 30s exact: 4s scenes 1–4 + 2s transitions + 6s Scene 5 glow3, optional 2s rewind on loop), Skip button, progress bar, muted/no autoplay audio, prefers-reduced-motion static stills, lazy video loading with poster stills and automatic still fallback on error, responsive desktop/mobile crop with zero CLS; exact copy ("Forse", "Assurance, re-assured", "The AI audit team that checks itself", "€1.25m advance at risk" — never RECOVERED, "71 bots", "18 groups", "Gemini runtime"); wired Settings checkboxes (display_landing_scroll_animation, use_live_warroom) and judge seeded-fraud vs returning-user startup routing with bottom Engagements entry.',
    files_changed: [
      'public/landing/* (29 extracted landing assets)',
      'src/components/LandingScrollView.tsx',
      'src/App.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.12.1',
    date: '2027-01-02',
    type: 'tweak',
    summary:
      'Design System Styling Polish & Classic War Room Parity: applied unified design tokens (#07111f bg, rgba(13,27,48,0.82) glass blur panels, rgba(201,162,39,0.35) borders, #c9a227 gold, #e8eef7 text, #93a4bb muted, #e5484d danger, #30a46c ok, 12px panel / 8px control radii, sticky zebra hover tables, thin gold/navy scrollbars, AA gold focus rings, premium serif headings outside War Room stage); kept Live War Room v2 100% unchanged; aligned Classic War Room cards with the exact 18 groups, 71 real registry bots, callsigns, bot counts, Level 0->1->2 drill-down, and canonical status/count truth.',
    files_changed: [
      'src/index.css',
      'src/components/WarRoom.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.12.0',
    date: '2027-01-02',
    type: 'functionality',
    summary:
      'Self-Improver Consistency Checker, Audit Log & 1-Click Rollback: auto-corrects ONLY provable deterministic mismatches (label vs derived verdict, arithmetic/decomposition footing, token sum, and cross-screen FS error count) with full before/after/rule/run_id/timestamp audit log and 1-click rollback; flags run identity mismatches without silently swapping; escalates judgement/classification/exposure-type disputes UNCHANGED to Single Human Review Gate; integrates with FailureDeterminationManager (failure record required, procedural -> code fix only, never self-activates instructions); added ConsistencyCheckerPanel inside Tools > Review & Improver.',
    files_changed: [
      'server/engine/consistencyChecker.ts',
      'server/index.ts',
      'src/components/ConsistencyCheckerPanel.tsx',
      'src/components/ReviewGateAndImproverView.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.11.0',
    date: '2027-01-02',
    type: 'functionality',
    summary:
      'Root-Cause A–J Procedural Fixes, Typed 7-Field Exposures, Single Derived Verdict/Counts & Self-Improver Failure Determination Engine: separated exposures strictly into 7 non-summable typed fields (confirmed_fraud, fs_misstatement, at_risk, population, opportunity, susceptibility, commitment) with code-gated decomposition footing (auto-rejected by blind reviewer if parts fail to foot); unified verdict/rating in deriveCanonicalVerdictAndRating (FS errors force FS_MISSTATEMENT_EXCEPTION, never CLEAN; TRUE_FRAUD restricted strictly to proven diversion; structuring/commission classified SUSPECTED_FRAUD_ESCALATE); unified counts (total/confirmed/blocked/rejected, registry 71 everywhere, zero 47) across Engagements list, War Room, Report, and Export; added code-gated cycle checks for Case E (at_risk unsupported only vs separate population), Case G (decomposed shortage/recipe/NRV), Case H (ghost + FA + covenant + shareholder loan), Case I (suspected escalation + separate susceptibility), Case J (IC + cut-off + advance + separate commitment); fixed TEST OFF sub-checkboxes disabled & unchecked; disabled Retry/Cancel on approved/recorded jobs; added Self-Improver Failure Determination Engine (7 signals with thresholds, root-cause dedupe, Confirmation FP check, severity gates, lifecycle, per-bot metrics, hard gate blocking instruction patches for procedural bugs or missing failure records).',
    files_changed: [
      'shared/schemas.ts',
      'shared/p1Integrity.ts',
      'shared/registry.ts',
      'server/engine/rules.ts',
      'server/engine/cycleFixEngines.ts',
      'server/engine/orchestrator.ts',
      'server/engine/failureDetermination.ts',
      'server/persistence/runStore.ts',
      'server/index.ts',
      'src/components/WarRoomV2.tsx',
      'src/components/SettingsView.tsx',
      'src/components/JobBoardAndRegistry.tsx',
      'src/components/ReviewGateAndImproverView.tsx',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.10.0',
    date: '2027-01-02',
    type: 'functionality',
    summary:
      'Canonical v4 Cycles (20), 12×20 Risk Matrix, 50 Risks (R01–R50), 71-Bot Registry (11+11 Tier 1+2 Conditional Bots), Audit Methodology Settings & War Room New 18 Groups / L0→L1→L2 Drill-Down / Face-Anchored Labels / Soft Beam Pulse: implemented 20 canonical cycles (RJ/NRJ/CLOSE always applicable without presence test; 9 minimum-expected with cited FS element presence & Confirmation challenge; 8 conditional), 12 canonical Starreveld typologies, exact 12×20 C/E/S/— matrix, and R01–R50 risks in Settings > Audit Methodology (mandatory locked at engagement, snapshot pinned, override rationale logged, reset & change log); added 22 verbatim conditional bot/reviewer files (template v2.0, registry 49→71, groups 18); enriched all findings with 5 canonical fields (dependency_tags, typology_id, cycle_id, control_ids, ideal_sod_refs); remapped 18 War Room monoliths to new groups (DP01=16, RW01=16, RO01=16, BP01 moved to 86%,47%) with Level 0→1→2 drill-down; fixed monolith label/heartbeat offsets via per-sprite front-face rect anchoring + slab-scaled fonts; softened 8 beams pulse to match screen frames/logo (warm gold #ffc44d, 0.26→0.98, 3.2s, zero white-hot core).',
    files_changed: [
      'FORSE-CYCLES-CANONICAL-v4.md',
      'bot-instructions/*.md (22 new v2.0 files)',
      'shared/canonicalV4.ts',
      'shared/schemas.ts',
      'shared/registry.ts',
      'shared/warRoomGroups.ts',
      'server/engine/cycleDetector.ts',
      'server/engine/auditMethodology.ts',
      'server/engine/instructionFiles.ts',
      'server/engine/botInstructionsExport.ts',
      'server/engine/orchestrator.ts',
      'server/engine/sterreveldTypology.ts',
      'server/index.ts',
      'src/components/AuditMethodologyPanel.tsx',
      'src/components/SettingsView.tsx',
      'src/components/BotGroupOverlays.tsx',
      'src/components/WarRoomV2.tsx',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.9.2',
    date: '2027-01-02',
    type: 'tweak',
    summary:
      'War Room v1.9.2 Exact Monolith Placer Coordinates, Layer Order & Heartbeat Stroke: applied Simon\'s exact 18 monolith sheet sprites (sheet-01..18.png extracted untouched from monoliths.webp), exact centres, widths/heights, horizontal mirroring (CF02, CO03, FR04 sprite-only), relative z-order (21..40), and per-slab face label & heartbeat centre/width/scale coordinates; enforced light beams drawn FIRST (z-10) strictly behind all monoliths (z 21..40); set standard ECG heartbeat line thickness to 2; applied exact table logo overlay (50.0%, 75.5%, 23.5% × 19.3% after scaleY(0.45) with synchronized 3.2s pulse); preserved the 3 rear screens, 8 beams, Classic War Room, audit logic, and Settings completely unchanged.',
    files_changed: [
      'public/monoliths/sheet-01.png..18.png',
      'public/monoliths/monolith-01.png..18.png',
      'shared/warRoomGroups.ts',
      'src/components/WarRoomV2.tsx',
      'src/components/BotGroupOverlays.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.9.1',
    date: '2027-01-02',
    type: 'tweak',
    summary:
      'War Room v1.9.1 Corrective Fix: replaced non-animating CSS <g> filter pulse with synchronized 3.2s SMIL stroke-opacity/stroke-width beam pulse + 3.2s table logo brightness/scale breathing (active in both recorded & live modes, steady glow under reduced-motion); rebuilt 6 column angle-class monolith PNGs with corrected §7 outward-descending base slopes (left descends outward-left, centre near-level, right mirrored descending outward-right); re-spaced all 18 monoliths along elliptical pavilion tiers with zero face occlusion, depth brightness, and sloped contact shadows; re-registered all 3 rear screen homography polygons directly to warroombackdrop-final.webp inner gold frames; aligned Classic War Room FS count badge with Live War Room; updated CSP for Google Fonts (0 console errors).',
    files_changed: [
      'public/monoliths/monolith-angle-col1..6.png',
      'shared/warRoomGroups.ts',
      'shared/registry.ts',
      'src/components/WarRoomV2.tsx',
      'src/components/WarRoom.tsx',
      'server/index.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.9.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'Forse War Room Final Backdrop, 8 Catmull-Rom Light Beams, 18 Monolith Bot Groups & Classic/Live Interface Parity: uses approved warroombackdrop-final.webp (aspect-locked, zero distortion) and 18 transparent monoliths extracted from monoliths.webp (no feet/frames/halos) at exact §5 positions; maps all 49 real registry bots across 18 display groups (Self-Improver = group 18) with identical solid opaque hover cards and click drill-down in both Live War Room and Classic War Room; draws exact 8 warm orange/gold Catmull-Rom spline beams with shared Beam 6/7 junction pulsing in phase with screen surrounds and transparent table logo; adds persisted Settings -> Runtime checkboxes ("Display landing scroll animation at startup" and "Use live warroom") with single War Room routing.',
    files_changed: [
      'public/warroombackdrop-final.webp',
      'public/monoliths/monolith-01.png..18.png',
      'shared/warRoomGroups.ts',
      'shared/schemas.ts',
      'shared/registry.ts',
      'src/components/BotGroupOverlays.tsx',
      'src/components/WarRoomV2.tsx',
      'src/components/WarRoom.tsx',
      'src/components/SettingsView.tsx',
      'src/App.tsx',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.8.2',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'War Room v2 above-fold footer overlay fix: pinned bottom utility bar strictly above the 1438x789 viewport fold (`fixed bottom-1.5`) and fitted the 16:9 aspect-locked pavilion stage cleanly within `calc(100vh - 184px)` so zero controls ever clip below the fold even when top navigation wraps.',
    files_changed: [
      'src/components/WarRoomV2.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.8.1',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'War Room v2 lights & UX fix: removed yellow cross arcs over the table logo, aligned continuous pavilion strips strictly to the amphitheatre step geometry, added outward-travelling synchronized pulse wave (Logo -> Table Rim & Inner Steps -> Outer Steps -> Screen Surrounds), overlaid bottom utility bar cleanly above the 1438x789 fold, enhanced centre cylindrical screen shading, shifted back-tier monoliths clear of screen borders, made hover tooltip 100% solid opaque, and aligned left tilted menu top-to-bottom with normal interface order (FS & Fraud, Bot Brain Scan, Diagrams, Evidence, Decisions, Report & Sign-off; War Room v1 removed).',
    files_changed: [
      'src/components/WarRoomV2.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.8.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'War Room v2 Final Placement (warroombackdrop.webp + forse-logo-transparent.png + WARROOM-OVERLAY-PLACEMENT (2).md): exact 16:9 aspect-locked stage (zero stretch/zoom), mathematical 3D projective homography (CSS matrix3d) warping Menu, Centre (with cylindrical curve shading), and Right screens into their exact 4-corner polygons with transformed hover/click hit-testing; exact 49 registry monoliths across 17/16/16 pavilion tiers (active animated amplitude-driven ECG, idle dim flatline, frames off, 2-letter+2-digit callsigns); transparent runtime logo pulsing at table centre synchronized with continuous pavilion level beams and screen surround beam strips.',
    files_changed: [
      'public/warroombackdrop.webp',
      'public/forse-logo-transparent.png',
      'src/components/WarRoomV2.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.7.2',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'War Room v2 1438x789 viewport polish: fitted pavilion + bottom utility bar cleanly inside 1438x789 (zero offscreen clipping), eliminated LP02/Verdict Spotlight overlap, removed FRAUD RATING & left menu sublabel truncation, and enabled table communication & stair light pulses by default.',
    files_changed: [
      'src/components/WarRoomV2.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.7.1',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'War Room v2 pavilion plate upgrade (warroom (1).webp + WARROOM-OVERLAY-PLACEMENT (1).md): frameless real-bot monoliths with 2-letter+2-digit callsigns and amplitude-driven animated ECG waveforms, tilted session-only left menu (War Room v2, FS & Fraud, Evidence, Diagrams, Report & Sign-off, Decisions Gate; Engagements in bottom bar), runtime table logo pulse + config-driven amphitheatre stair light pulses, table communication strictly behind labels, responsive 1438x789 + mobile layout with keyboard & reduced-motion support.',
    files_changed: [
      'public/warroom-v2.webp',
      'src/components/WarRoomV2.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.7.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'War Room v2 (Selectable Experimental Main Screen): preserves original War Room unchanged while adding War Room v2 built on the clean plate image (/warroom.webp) and WARROOM-OVERLAY-PLACEMENT.md coordinates — 5 perspective left menu boxes, centre big live task & decision stream, right Verdict Spotlight screen, central table communication pulses strictly behind monolith labels with camera-angle FORSE emblem, ONLY real active bots placed on monolith arcs (idle registry bots hidden with count summary), uniform monolith labels (name, role, status, live ECG heartbeat, tokens, findings, tools, hover tooltip, click evidence drawer), persisted Experiment Default toggle, and Cinematic / High-Contrast + Pulses performance toggles.',
    files_changed: [
      'public/warroom.webp',
      'src/components/WarRoomV2.tsx',
      'src/App.tsx',
      'shared/registry.ts',
      'package.json',
      'README.md',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.6.1',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'Single Human Review Gate alignment: unified single-source-of-truth pending count across Header, Report & Sign-Off, and Gate (all items counted, e.g. Case H = 15, Case E = 13); removed duplicate Decisions/Proposals/Typology lists below the gate (one list only); Sign-Off pinned last with dependency lock until all prerequisites are staged/approved (enforced in UI & API); enforced required bulk-reject rationale with visible red asterisk (*).',
    files_changed: [
      'shared/singleHumanGate.ts',
      'shared/p1Integrity.ts',
      'shared/registry.ts',
      'server/engine/singleHumanGate.ts',
      'server/index.ts',
      'src/components/SingleHumanGatePanel.tsx',
      'src/components/DecisionsAndDisagreements.tsx',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.6.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'P6 Single Human Review Gate: runs execute uninterrupted with provisional values & dependency tags, interrupting pre-worker ONLY when Leader + Confirmation detect a material override (typology/cycle/materiality >10%); consolidated end-of-run approval list (proposals, typology, cycles, blocked findings, fraud/findings, sign-off) with bulk select + staged approve/reject/edit + rationale; single Apply action either seals sign-off immediately (all approved) or selectively reruns ONLY rejected+dependent workers as vN+1 while reusing unaffected outputs, reporting exact tokens saved & new-items-only gate.',
    files_changed: [
      'shared/schemas.ts',
      'shared/registry.ts',
      'server/engine/singleHumanGate.ts',
      'server/engine/orchestrator.ts',
      'server/index.ts',
      'src/components/SingleHumanGatePanel.tsx',
      'src/components/DecisionsAndDisagreements.tsx',
      'package.json',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.5.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'P5 Public Production Hardening & Demo Lock: fully decoupled groundTruth (production imports none; verified boot without file), enforced server-side demo_run_cap=5/day (UTC reset, HTTP 429), added public demo-lock admin middleware (x-forse-admin-token / read-only 403), strict same-origin CORS + CSP + security headers + sliding-window API rate limit, hardened Multer upload MIME/size/count limits (25MB/25 files), localhost 127.0.0.1 bind behind Caddy, stripped testSets leak from /api/health, added Clean+Fraud public demo seed script, and added AGENTS.md governance.',
    files_changed: [
      'server/index.ts',
      'server/engine/groundTruthLoader.ts',
      'server/scripts/seedPublicDemo.ts',
      'AGENTS.md',
      '.env.example',
      '.gitignore',
      'shared/registry.ts',
      'package.json',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.4.2',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'Unified War Room header / FINAL PACK / FS & Fraud rating to single canonical derived source (H/I HIGH_CONFIRMED_EXPOSURE, G/J ELEVATED_OPERATING_RISK); normalized getRun() to merge duplicate Case J IC-001 (FND-004/FND-005) into one confirmed finding with consistent counts everywhere; separated Engagement name from Loaded Run vN header without trailing v1 ambiguity.',
    files_changed: [
      'server/persistence/runStore.ts',
      'src/components/WarRoom.tsx',
      'src/App.tsx',
      'src/components/FinalPackAndScoreView.tsx',
      'shared/registry.ts',
      'package.json',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.4.1',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'Single-source derived labels from confirmed findings (no rerun/live, no new features): unified Fraud Rating from verdict + confirmed fraud (fixing H/I showing LOW); separated Exposure breakdown into Fraud / Operating / FS & Assets-Loans / Low-CPI Channel / Incomplete PBC (fixing H €1.88M & E €1.276M); enforced UNSCORED with blind-case reason when no ground truth linked; derived War Room central table strictly from live run verdict/findings/exposure (removed static CLEAN fallback); deduplicated findings by rule+source+amount (merging Case J IC duplicate); computed progress % strictly from verified pairs (e.g. 19/20=95%); clarified Engagement name vs Loaded Run version.',
    files_changed: [
      'shared/p1Integrity.ts',
      'server/persistence/runStore.ts',
      'src/components/WarRoom.tsx',
      'src/components/FinalPackAndScoreView.tsx',
      'server/engine/signOffPdf.ts',
      'shared/registry.ts',
      'package.json',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.4.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'P4 Root-Cause Fix Pack (instructions-fix.zip): loaded 4 new cycle instruction files verbatim (Inventory & Manufacturing v2, Personnel & Payroll v2, Cash & Low-CPI v2, Consolidation & Cut-off v2); added dedicated personnel_payroll worker + blind reviewer pair (49 roles, 49 unique SHA-256 assembled-prompt hashes); mapped full extra Excel/PDF input manifests per bot (Cases G/H/I/J); added quantified shortage/recipe/NRV exceptions (G), duplicate-IBAN ghost payroll + FA depreciation + loan covenant checks (H), Low-CPI channel + structuring aggregation + agent bribery escalation (I), IC raw recomputation + DAP cut-off + confirmed-only verdict/exposure (J), at-risk exposure for missing PBC (E), distinct exposure dedupe (D), and live War Room RUNNING stream + tokens/sec heartbeat amplitude + legend.',
    files_changed: [
      'instructions-pilot/cycle-inventory-manufacturing.md',
      'instructions-pilot/cycle-personnel-payroll.md',
      'instructions-pilot/cycle-cash-cpi.md',
      'instructions-pilot/cycle-consolidation-cutoff.md',
      'shared/schemas.ts',
      'shared/registry.ts',
      'shared/p1Integrity.ts',
      'server/engine/pilotInstructions.ts',
      'server/engine/botInstructionsExport.ts',
      'server/engine/inventoryAudit.ts',
      'server/engine/lowCpiAndCash.ts',
      'server/engine/rules.ts',
      'server/engine/orchestrator.ts',
      'src/components/WarRoom.tsx',
      'package.json',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.3.1',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'P3.7 Labels & Evidence polish (no new features, hashes unchanged, pilot active preserved): surfaced Blind reviewer canary test PASS (WORKER_REASONING_CANARY_MARKER_99182, 2027-01-01, P3.4-CANARY-21) & uncited auto-reject PASS in Settings > Cycles & Instructions and Report; replaced stale CANDIDATE wording with ACTIVE v2.0-pilot when activation record exists; normalized internal v2.0-pilot version headers across all 6 pilot bots; updated backup heading to "Active: v2.0-pilot (6) + v1.0 (41)"; separated backup entry counts from 6+41=47 bot role counts.',
    files_changed: [
      'server/engine/pilotInstructions.ts',
      'server/engine/botInstructionsExport.ts',
      'server/engine/signOffPdf.ts',
      'src/components/IdealSystemSettingsPanel.tsx',
      'src/components/FinalPackAndScoreView.tsx',
      'shared/registry.ts',
      'package.json',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.3.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'P3 Pilot 3-Layer Instructions Activation Gate & Governance: unique SHA-256 assembled-prompt hashes for all 47 bot roles (Core+Cycle+Bot), live Assembled Prompt Preview per role with materiality rule & immutable Core edit block logging, real Backup/Restore (max 5) integrated inside Settings > Cycles & Instructions, automated Blind Reviewer isolation canary-marker & uncited auto-reject proofs, and explicit Human Activation Gate (diff + Confirmation AGREE + rationale + Cancel; never auto-activated).',
    files_changed: [
      'server/engine/pilotInstructions.ts',
      'server/engine/botInstructionsExport.ts',
      'server/index.ts',
      'shared/registry.ts',
      'package.json',
      'src/components/IdealSystemSettingsPanel.tsx',
      'tests/forse.acceptance.test.ts',
    ],
  },
  {
    version: 'v1.2.4',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'P2 Live Gemini Verification readiness: added live 429 "Rate limited — retrying in Xs" state reporting & simulated 429 recovery test (test-only), added demo_run_cap & Judge Budget estimate in Settings > Runtime, and added Competition Gemini Verification Evidence Pack ZIP export (JSON + PDF with model, timestamps, usageMetadata, prompt hashes, instruction versions, masked citations, reviewer verdicts; zero keys, zero ground truth).',
    files_changed: [
      'server/engine/geminiClient.ts',
      'server/index.ts',
      'shared/schemas.ts',
      'shared/registry.ts',
      'package.json',
      'server/persistence/runStore.ts',
      'src/components/FinalPackAndScoreView.tsx',
      'src/components/WarRoom.tsx',
      'src/components/SettingsView.tsx',
    ],
  },
  {
    version: 'v1.2.3',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'Simon P1 sign-off gate fixes: (1) Benchmark Scorecards now reads the exact same single-source latest-run score object as Engagements & Report (stale historical batches separated under "Historical batch <date>"); (2) unified 47 bot count across export/UI; (3) Engagements Set 6 row shows "SIGNED (LEGACY) — 13 pending" instead of "SIGNED OFF"; (4) Test Elements defaults OFF everywhere (ON only when Simon enables locally); (5) Model Pricing Table aligned with all selected Gemini models (incl. gemini-3.6-flash / gemini-flash-latest); (6) Score Checks footnote explains denominator (Set 6 = 1/1 planted IBAN fraud, Set 4 = 7/7 = 3 P2P + 4 FS) and Set 5 blind-batch unscored reason; (7) Materiality note documents €50,000 -> €100,000 (~1.2% FY2025 revenue benchmark) and why €86,750 management fraud drives Adverse/Fraud Suspected opinion despite being below €100k (fraud has no materiality threshold); (8) visible Ground Truth isolation statement on Benchmark & Engagements.',
    files_changed: [
      'shared/p1Integrity.ts',
      'shared/schemas.ts',
      'shared/registry.ts',
      'package.json',
      'server/persistence/runStore.ts',
      'server/engine/botInstructionsExport.ts',
      'src/App.tsx',
      'src/components/HistoryAndBatchView.tsx',
      'src/components/EngagementsHomeView.tsx',
      'src/components/FinalPackAndScoreView.tsx',
      'src/components/ReviewGateAndImproverView.tsx',
    ],
  },
  {
    version: 'v1.2.2',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'P1.9 Test-Only Elements governance: wrapped every test-only control/banner/panel in a standout hazard amber/black diagonal-stripe block with TEST ONLY badge, added instant master tick "Show test-only elements" + per-element ticks in Settings > Developer / Admin (persisted, zero restart), added header "TEST ELEMENTS: ON/OFF" indicator, and defaulted production/public deploy to OFF.',
    files_changed: [
      'src/components/TestOnlyBlock.tsx',
      'shared/schemas.ts',
      'shared/registry.ts',
      'server/persistence/runStore.ts',
      'src/App.tsx',
      'src/components/SettingsView.tsx',
      'src/components/WarRoom.tsx',
      'src/components/ProvidersVaultPanel.tsx',
      'src/components/ImproverConversionPanel.tsx',
      'src/components/ReviewGateAndImproverView.tsx',
    ],
  },
  {
    version: 'v1.2.1',
    date: '2027-01-01',
    type: 'tweak',
    summary:
      'Competition P1 integrity fixes: single canonical score source of truth (P1.1), sign-off gate blocking pending proposals/decisions & relabelling legacy signed runs (P1.2), fault-injection banner bound strictly to run record (P1.3), unified 47-bot & sets/runs counts + session-only provider label + replay tagging (P1.4), single-count deduplicated fraud exposure €86,750 (P1.5), IBAN masking last-4 + Frose->Forse fix + password eye toggle (P1.6), model pricing source table + cost tooltips (P1.7), and explicit denominator nouns (P1.8).',
    files_changed: [
      'shared/p1Integrity.ts',
      'shared/registry.ts',
      'package.json',
      'server/engine/orchestrator.ts',
      'server/engine/providerVault.ts',
      'server/engine/signOffPdf.ts',
      'server/persistence/runStore.ts',
      'server/index.ts',
      'src/App.tsx',
      'src/components/FinalPackAndScoreView.tsx',
      'src/components/WarRoom.tsx',
      'src/components/ProvidersVaultPanel.tsx',
      'src/components/SettingsView.tsx',
      'src/components/EngagementsHomeView.tsx',
    ],
  },
  {
    version: 'v1.2.0',
    date: '2027-01-01',
    type: 'functionality',
    summary:
      'Integrated 3-layer Pilot Instruction Architecture (Layer 1 immutable Core Guardrails G1-G11, Layer 2 P2P & O2C Ideal System cycles with stable control IDs, Layer 3 6 pilot bot files verbatim), registered new O2C worker+reviewer pair, enforced fraud-without-materiality rule, blind reviewer prompt isolation with logged SHA-256 prompt hashes, backup-last-5 + restore, quantified comparison scorecard, and V5 Engagements/New Engagement refactor.',
    files_changed: [
      'server/engine/pilotInstructions.ts',
      'server/engine/idealSystem.ts',
      'server/engine/sterreveldTypology.ts',
      'server/engine/instructionBackups.ts',
      'server/engine/quantifiedScoring.ts',
      'server/engine/botInstructionsExport.ts',
      'server/engine/orchestrator.ts',
      'server/engine/signOffPdf.ts',
      'server/persistence/runStore.ts',
      'server/index.ts',
      'shared/registry.ts',
      'shared/schemas.ts',
      'src/components/EngagementsHomeView.tsx',
      'src/components/SettingsView.tsx',
      'src/components/IdealSystemSettingsPanel.tsx',
      'src/components/ImproverConversionPanel.tsx',
    ],
  },
  {
    version: 'v1.1.68',
    date: '2027-01-01',
    type: 'baseline',
    summary:
      'Locked baseline version per Simon versioning rule (supersedes prior experimental v3.6.0/v4.0.0/v5.0.0 labels; historical run records preserved as recorded).',
    files_changed: ['shared/registry.ts', 'package.json'],
  },
];

export const AVAILABLE_MODELS = [
  {
    provider: 'google-gemini' as const,
    model: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite (Fast, Low-Cost Default)',
    inputPer1M: 0.10,
    outputPer1M: 0.40,
  },
  {
    provider: 'google-gemini' as const,
    model: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash (Balanced Audit Reasoning)',
    inputPer1M: 0.15,
    outputPer1M: 0.60,
  },
  {
    provider: 'google-gemini' as const,
    model: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview (Deep Audit Reasoning)',
    inputPer1M: 1.25,
    outputPer1M: 10.0,
  },
  {
    provider: 'google-gemini' as const,
    model: 'gemini-flash-latest',
    label: 'Gemini Flash Latest (Auto-Alias)',
    inputPer1M: 0.15,
    outputPer1M: 0.60,
  },
  {
    provider: 'agy-cli' as const,
    model: 'agy-cli-session',
    label: 'Local AGY CLI Session (Dev/Test — No API Key)',
    inputPer1M: 0.0,
    outputPer1M: 0.0,
  },
  {
    provider: 'openai-compatible' as const,
    model: 'gpt-4.1-mini (registry option)',
    label: 'OpenAI-compatible (Registry demo option)',
    inputPer1M: 0.40,
    outputPer1M: 1.60,
  },
  {
    provider: 'anthropic-compatible' as const,
    model: 'claude-sonnet (registry option)',
    label: 'Anthropic-compatible (Registry demo option)',
    inputPer1M: 3.00,
    outputPer1M: 15.0,
  },
];

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const entry = AVAILABLE_MODELS.find((m) => m.model === model) ?? AVAILABLE_MODELS[0];
  const cost =
    (inputTokens / 1_000_000) * entry.inputPer1M + (outputTokens / 1_000_000) * entry.outputPer1M;
  return Number(cost.toFixed(6));
}

export function estimateCostEur(model: string, inputTokens: number, outputTokens: number): number {
  return Number((estimateCostUsd(model, inputTokens, outputTokens) * USD_TO_EUR).toFixed(6));
}

const WORKER_DEFS: Array<{
  role: WorkerRole;
  displayName: string;
  description: string;
  tools: string[];
}> = [
  {
    role: 'planning_risk',
    displayName: 'Planning & Risk Worker',
    description: 'Calculates deterministic materiality thresholds and scopes inherent audit risk areas.',
    tools: ['tb_reader', 'materiality_calculator', 'brief_analyzer'],
  },
  {
    role: 'completeness',
    displayName: 'Completeness Checker',
    description: 'Verifies PBC completeness checklist, Trial Balance equilibrium, JE rollforward, and missing evidence escalations.',
    tools: ['pbc_checklist_validator', 'tb_balancer', 'je_reconciler', 'ap_subledger_check'],
  },
  {
    role: 'business_process_understanding',
    displayName: 'Business Process Understanding',
    description: 'Separates written control design from operating execution across P2P, O2C, and R2R narratives and ERP role tables.',
    tools: ['process_doc_parser', 'sod_design_evaluator', 'control_matrix_extractor'],
  },
  {
    role: 'process_audit',
    displayName: 'Process Audit Worker',
    description:
      'Tests AP transactions, vendor master, change logs, bank statements, and expense claims for duplicate payments, ghost vendors, approval bypasses, and temporary IBAN diversions.',
    tools: ['ap_rule_engine', 'vendor_change_log_correlator', 'bank_payee_matcher', 'fraud_path_tracer'],
  },
  {
    role: 'je_anomaly',
    displayName: 'JE Anomaly Worker',
    description:
      'Scans 200 JE lines for round-sum weekend entries, cut-off manipulation, and manual journal SoD patterns.',
    tools: ['je_rule_engine', 'cutoff_delivery_matcher', 'manual_je_sod_scanner'],
  },
  {
    role: 'consolidation',
    displayName: 'Consolidation Worker',
    description: 'Checks intercompany balances and elimination entries across group entities.',
    tools: ['intercompany_reconciler', 'elimination_checker'],
  },
  {
    role: 'cash_flow',
    displayName: 'Cash Flow & Going Concern Worker',
    description: 'Evaluates operating cash flow divergence, debt trajectory, DSO spike, and covenant headroom.',
    tools: ['cashflow_ratio_engine', 'covenant_headroom_calc'],
  },
  {
    role: 'cash_audit',
    displayName: 'Cash & Bank Audit Worker',
    description:
      'Dedicated bank-to-GL-to-FS Note 7.5 tie-out, AP disbursement wire trace, IBAN verification, and year-end cash cut-off testing.',
    tools: ['bank_reader', 'fs_note75_reader', 'ap_wire_matcher', 'iban_checker'],
  },
  {
    role: 'low_cpi_sales',
    displayName: 'Low-CPI Sales (O2C) Worker',
    description:
      'Dedicated Low-CPI Sales substantive engine: revenue completeness, DAP delivery cut-off, concentration, and credit-note review.',
    tools: ['je_reader', 'delivery_reader', 'fs_pl_reader'],
  },
  {
    role: 'low_cpi_purchases',
    displayName: 'Low-CPI Purchases (P2P) Worker',
    description:
      'Dedicated Low-CPI Purchases substantive engine: 3-way match coverage, split-below-threshold scan, non-PO spend, and vendor concentration.',
    tools: ['ap_reader', 'invoice_reader', 'vendor_reader', 'changelog_reader'],
  },
  {
    role: 'inventory_audit',
    displayName: 'Inventory & Manufacturing Audit Worker',
    description:
      'Reconciles full goods movement (quantities & value) across TB/GL/AP/AR/GRN/dispatch, evaluates 8 manufacturing pillars (BOM, std vs actual, yield/scrap, WIP, overhead, variances, by-products, subcontracting), runs standard count/cut-off/FIFO-WAC/NRV/obsolescence checks, and explains DIO/turnover/margin/stock-cover ratios.',
    tools: [
      'goods_movement_reconciler',
      'manufacturing_variance_engine',
      'nrv_obsolescence_checker',
      'inventory_ratio_engine',
    ],
  },
  {
    role: 'personnel_payroll',
    displayName: 'Personnel & Payroll Audit Worker',
    description:
      'Reconciles employee master vs payroll vs bank disbursements, detects duplicate IBANs & ghost employees, tests joiners/leavers/salary approvals and HR-payroll-payment SoD, and flags linked Fixed Asset depreciation or Loan covenant issues.',
    tools: [
      'payroll_master_reconciler',
      'duplicate_iban_ghost_detector',
      'hr_payroll_sod_checker',
      'fa_loan_covenant_checker',
    ],
  },
  {
    role: 'extra_doc_evaluator',
    displayName: 'Extra Evidence Evaluator Worker',
    description:
      'Individually evaluates every supplemental/extra uploaded file for consistency and accuracy against all other engagement records, assesses value vs existing findings, and promotes material contradictions or new risks to findings.',
    tools: ['extra_doc_parser', 'cross_ledger_matcher', 'iban_amount_correlator'],
  },
  {
    role: 'ma_contract',
    displayName: 'Contract & Agreement Worker',
    description:
      'Audits framework/acquisition agreements for completion-risk terms, uncapped liability, and official supplier IBAN verification.',
    tools: ['contract_clause_scanner', 'iban_clause_extractor'],
  },
  {
    role: 'internal_control',
    displayName: 'Internal Control Worker',
    description: 'Evaluates design effectiveness vs operating effectiveness separately across P2P, O2C, and R2R.',
    tools: ['design_vs_operating_matrix', 'exception_rate_calculator'],
  },
  {
    role: 'diagram_builder',
    displayName: 'Diagram Builder Worker',
    description:
      'Generates deterministic P2P/O2C process diagrams and fraud-path graphs from structured evidence; Gemini labels only.',
    tools: ['deterministic_graph_layout', 'fraud_node_highlighter'],
  },
  {
    role: 'fs_math_checker',
    displayName: 'FS Math Accuracy Worker',
    description:
      'Recalculates every cast, subtotal, cross-cast, note-to-face tie, cash flow tie, equity rollforward, and comparative in Draft FS.',
    tools: ['fs_table_parser', 'deterministic_cast_engine', 'note_face_reconciler'],
  },
  {
    role: 'fs_cast_call_checker',
    displayName: 'FS Cast & Call Worker',
    description:
      'Audits general elements, accounting policies vs note treatments, cross-references, and Directors Report figures/narrative vs FS.',
    tools: ['policy_consistency_scanner', 'directors_report_comparator'],
  },
  {
    role: 'fs_outlook_analyst',
    displayName: 'FS Detailed Outlook Worker',
    description:
      'Computes liquidity, solvency, margins, ROE/ROCE, DSO/DIO/DPO, CCC, OCF/NI, interest cover, and Net debt/EBITDA with company-specific trend analysis.',
    tools: ['fs_ratio_calculator', 'going_concern_analyzer'],
  },
  {
    role: 'o2c_worker',
    displayName: 'O2C Worker Bot',
    description:
      'Audits Order-to-Cash (O2C) full population: customer onboarding SoD, delivery-before-invoice cut-off, credit notes, lapping, refund IBAN diversion, and sequence gaps.',
    tools: ['o2c_cutoff_engine', 'credit_note_analyzer', 'ar_lapping_scanner', 'refund_iban_correlator'],
  },
  {
    role: 'fraud_consideration',
    displayName: 'Fraud Consideration Bot',
    description:
      'Evaluates all-info fraud susceptibility, clearly separates susceptibility/deficiency/operating failure/confirmed fraud, and traces financial impact of known fraud elements.',
    tools: ['fraud_triangle_evaluator', 'known_fraud_impact_tracer'],
  },
  // Canonical v4 Tier 1 + Tier 2 Detail Process Workers (11 new workers -> 71 total bots)
  {
    role: 'fixed_assets_audit',
    displayName: 'Fixed Assets Worker',
    description:
      'Existence, ownership, valuation, depreciation, disposals, and impairment of tangible fixed assets (PPE; bot-instructions/fixed-assets.md v2.0).',
    tools: ['fa_register_reconciler', 'depreciation_recalculator', 'impairment_scanner'],
  },
  {
    role: 'loans_audit',
    displayName: 'Loans & Financing Worker',
    description:
      'Completeness, classification, interest recalculation, debt covenants, and collateral disclosures for loans and borrowings (FIN; bot-instructions/loans.md v2.0).',
    tools: ['loan_schedule_reconciler', 'covenant_headroom_checker', 'interest_recalculator'],
  },
  {
    role: 'tax_audit',
    displayName: 'Tax Worker',
    description:
      'Current corporate income tax, deferred tax assets/liabilities, VAT/BTW reconciliations, and tax disclosures (TAX; bot-instructions/tax.md v2.0).',
    tools: ['tax_reconciliation_engine', 'vat_turnover_tie', 'deferred_tax_checker'],
  },
  {
    role: 'equity_audit',
    displayName: 'Equity Worker',
    description:
      'Share capital, reserves roll-forward, retained earnings, dividend legality, and shareholder resolutions (EQ; bot-instructions/equity.md v2.0).',
    tools: ['equity_rollforward_engine', 'dividend_legality_checker'],
  },
  {
    role: 'provisions_audit',
    displayName: 'Provisions & Estimates Worker',
    description:
      'Estimation methods, completeness, retrospective review, and contingent liability disclosures for provisions (PROV; bot-instructions/provisions.md v2.0).',
    tools: ['provision_rollforward_engine', 'retrospective_estimate_checker'],
  },
  {
    role: 'leases_audit',
    displayName: 'Leases Worker',
    description:
      'Lease classification, ROU asset and lease liability schedules, incremental borrowing rate, and lease disclosures (LEASE; bot-instructions/leases.md v2.0).',
    tools: ['lease_schedule_recalculator', 'rou_liability_tie'],
  },
  {
    role: 'related_parties_audit',
    displayName: 'Related Parties Worker',
    description:
      'Related-party completeness, arm\'s-length terms, director loans, intercompany balances, and disclosures (RP; bot-instructions/related-parties.md v2.0).',
    tools: ['related_party_scanner', 'ic_elimination_checker'],
  },
  {
    role: 'investment_audit',
    displayName: 'Investment Worker',
    description:
      'Participations, securities, loans granted, valuation/impairment, and investment income completeness (INVST; bot-instructions/investment.md v2.0).',
    tools: ['investment_register_tie', 'fair_value_impairment_checker'],
  },
  {
    role: 'intangible_assets_audit',
    displayName: 'Intangible Assets Worker',
    description:
      'Goodwill, capitalised R&D, software/licences recognition criteria, amortisation, and impairment testing (INTANG; bot-instructions/intangible-assets.md v2.0).',
    tools: ['intangible_capitalisation_checker', 'amortisation_recalculator'],
  },
  {
    role: 'other_expenses_audit',
    displayName: 'Other Expenses Worker',
    description:
      'Non-PO operating/overhead expenses completeness, cut-off, accruals, and unusual vendor/period spikes excluding PAY and P2P (OPEX; bot-instructions/other-expenses.md v2.0).',
    tools: ['opex_analytical_scanner', 'accrual_cutoff_checker'],
  },
  {
    role: 'close_reporting_audit',
    displayName: 'Close & Reporting Worker',
    description:
      'Financial close checklist integrity, late/post-close journals, cut-off, subsequent events, going-concern consistency, and disclosure completeness (CLOSE; bot-instructions/close-reporting.md v2.0).',
    tools: ['close_checklist_verifier', 'cutoff_subsequent_events_scanner', 'disclosure_consistency_checker'],
  },
];

const CONDITIONAL_V4_WORKER_ROLES = new Set<WorkerRole>([
  'fixed_assets_audit',
  'loans_audit',
  'tax_audit',
  'equity_audit',
  'provisions_audit',
  'leases_audit',
  'related_parties_audit',
  'investment_audit',
  'intangible_assets_audit',
  'other_expenses_audit',
  'close_reporting_audit',
]);

export function createDefaultRegistry(modelOverride?: string): BotAssignment[] {
  const model = modelOverride || DEFAULT_GEMINI_MODEL;

  const assignments: BotAssignment[] = [
    {
      role: 'team_leader',
      displayName: 'Team Leader Bot',
      layer: 'layer_1_leader',
      bandMandate: 'Planner',
      description:
        'Validates engagement brief and PBC completeness, documents alternatives when info is missing, decomposes audit into jobs with acceptance criteria.',
      provider: 'google-gemini',
      model,
      temperature: 0.2,
      tools: ['brief_validator', 'job_decomposer', 'alternatives_protocol'],
      permissions: {
        canProduceFindings: false,
        canEditWorkerOutput: false,
        canApproveFindings: false,
        canReadOtherWorkerReasoning: false,
        canReadGroundTruth: false,
        canModifyStateMachine: true,
        canEscalateToHuman: true,
      },
      softCostNoticeUsd: null,
      instructionVersion: 'v1.0',
    },
    {
      role: 'confirmation_bot',
      displayName: 'Confirmation Bot',
      layer: 'layer_2_confirmation',
      bandMandate: 'DecisionChecker',
      description:
        'Independent decision verifier: agrees or disagrees with Team Leader decisions and Self-Improver proposals with explicit reasons. Split twice -> Human Escalation.',
      provider: 'google-gemini',
      model,
      temperature: 0.1,
      tools: ['decision_challenger', 'brief_cross_check', 'improver_proposal_checker'],
      permissions: {
        canProduceFindings: false,
        canEditWorkerOutput: false,
        canApproveFindings: false,
        canReadOtherWorkerReasoning: false,
        canReadGroundTruth: false,
        canModifyStateMachine: false,
        canEscalateToHuman: true,
      },
      softCostNoticeUsd: null,
      instructionVersion: 'v1.0',
    },
  ];

  // Layer 3 Workers
  for (const w of WORKER_DEFS) {
    assignments.push({
      role: w.role,
      displayName: w.displayName,
      layer: 'layer_3_worker',
      bandMandate: 'Builder',
      description: w.description,
      provider: 'google-gemini',
      model,
      temperature: 0.15,
      tools: w.tools,
      permissions: {
        canProduceFindings: true,
        canEditWorkerOutput: false,
        canApproveFindings: false,
        canReadOtherWorkerReasoning: false,
        canReadGroundTruth: false,
        canModifyStateMachine: false,
        canEscalateToHuman: false,
      },
      softCostNoticeUsd: null,
      instructionVersion: CONDITIONAL_V4_WORKER_ROLES.has(w.role) ? 'v2.0' : 'v1.0',
    });
  }

  // Layer 4 Independent Reviewers (1-to-1 per worker)
  for (const w of WORKER_DEFS) {
    const reviewerRole = getReviewerForWorker(w.role);
    assignments.push({
      role: reviewerRole,
      displayName: w.role === 'o2c_worker' ? 'O2C Reviewer Bot' : `Reviewer (${w.displayName.replace(' Worker', '')})`,
      layer: 'layer_4_reviewer',
      bandMandate: 'Checker',
      description:
        'Independent context: never sees worker reasoning. Re-derives from raw source records; auto-rejects uncited findings. Cannot edit worker output.',
      provider: 'google-gemini',
      model,
      temperature: 0.05,
      tools: ['raw_source_lookup', 'deterministic_rederiver', 'citation_verifier'],
      pairedWorker: w.role,
      permissions: {
        canProduceFindings: false,
        canEditWorkerOutput: false,
        canApproveFindings: true,
        canReadOtherWorkerReasoning: false,
        canReadGroundTruth: false,
        canModifyStateMachine: false,
        canEscalateToHuman: false,
      },
      softCostNoticeUsd: null,
      instructionVersion: CONDITIONAL_V4_WORKER_ROLES.has(w.role) ? 'v2.0' : 'v1.0',
    });
  }

  // Layer 5 Coordinator
  assignments.push({
    role: 'coordinator',
    displayName: 'Coordinator Bot',
    layer: 'layer_5_coordinator',
    bandMandate: 'Integrator',
    description:
      'Holds whole-picture state, checks job completion proof, detects gaps/duplicates, merges ONLY reviewer-confirmed findings. Cannot edit findings.',
    provider: 'google-gemini',
    model,
    temperature: 0.1,
    tools: ['state_machine_verifier', 'dedupe_checker', 'completeness_proof'],
    permissions: {
      canProduceFindings: false,
      canEditWorkerOutput: false,
      canApproveFindings: false,
      canReadOtherWorkerReasoning: false,
      canReadGroundTruth: false,
      canModifyStateMachine: true,
      canEscalateToHuman: false,
    },
    softCostNoticeUsd: null,
    instructionVersion: 'v1.0',
  });

  // Layer 6 Risk Identifier + Double Checker
  assignments.push(
    {
      role: 'risk_identifier',
      displayName: 'Risk Identifier Bot',
      layer: 'layer_6_risk_doublecheck',
      bandMandate: 'RiskAssessor',
      description:
        'Synthesizes cross-cutting fraud schemes and systemic risks spanning multiple workers and business cycles.',
      provider: 'google-gemini',
      model,
      temperature: 0.2,
      tools: ['cross_cycle_correlator', 'exposure_aggregator'],
      permissions: {
        canProduceFindings: false,
        canEditWorkerOutput: false,
        canApproveFindings: false,
        canReadOtherWorkerReasoning: false,
        canReadGroundTruth: false,
        canModifyStateMachine: false,
        canEscalateToHuman: false,
      },
      softCostNoticeUsd: null,
      instructionVersion: 'v1.0',
    },
    {
      role: 'double_checker',
      displayName: 'Double Checker Bot',
      layer: 'layer_6_risk_doublecheck',
      bandMandate: 'DoubleChecker',
      description:
        'Independently re-verifies every high/critical confirmed finding directly against primary ledger/contract rows.',
      provider: 'google-gemini',
      model,
      temperature: 0.05,
      tools: ['primary_evidence_recheck', 'amount_recalculator'],
      permissions: {
        canProduceFindings: false,
        canEditWorkerOutput: false,
        canApproveFindings: true,
        canReadOtherWorkerReasoning: false,
        canReadGroundTruth: false,
        canModifyStateMachine: false,
        canEscalateToHuman: false,
      },
      softCostNoticeUsd: null,
      instructionVersion: 'v1.0',
    },
  );

  // Layer 7 Final Reviewer
  assignments.push({
    role: 'final_reviewer',
    displayName: 'Final Reviewer Bot',
    layer: 'layer_7_final_reviewer',
    bandMandate: 'FinalApprover',
    description:
      'Audits the final executive pack against original brief, evidence citations, and reviewer verdicts before Human Sign-Off.',
    provider: 'google-gemini',
    model,
    temperature: 0.15,
    tools: ['brief_vs_pack_checker', 'signoff_gate_validator'],
    permissions: {
      canProduceFindings: false,
      canEditWorkerOutput: false,
      canApproveFindings: true,
      canReadOtherWorkerReasoning: false,
      canReadGroundTruth: false,
      canModifyStateMachine: false,
      canEscalateToHuman: true,
    },
    softCostNoticeUsd: null,
    instructionVersion: 'v1.0',
  });

  // Layer 8 Self-Improver Bot (cannot self-activate; gated by Guardrails + Confirmation + 6-Set Regression + Human)
  assignments.push({
    role: 'improver_bot',
    displayName: 'Self-Improver Bot',
    layer: 'layer_8_self_improver',
    bandMandate: 'SelfImprover',
    description:
      'Proposes single-bot instruction diffs from reviewer + human feedback, runs 6-set Champion/Challenger regression, and submits to Confirmation & Human approval. Cannot self-activate or weaken guardrails.',
    provider: 'google-gemini',
    model,
    temperature: 0.2,
    tools: ['feedback_synthesizer', 'guardrail_scope_lock', 'regression_harness_6sets'],
    permissions: {
      canProduceFindings: false,
      canEditWorkerOutput: false,
      canApproveFindings: false,
      canReadOtherWorkerReasoning: false,
      canReadGroundTruth: false,
      canModifyStateMachine: false,
      canEscalateToHuman: true,
    },
    softCostNoticeUsd: null,
    instructionVersion: 'v1.0',
  });

  return assignments;
}

export function getReviewerForWorker(workerRole: WorkerRole): BotRoleId {
  if (workerRole === 'o2c_worker') return 'o2c_reviewer';
  return `reviewer_${workerRole}` as BotRoleId;
}
