import 'dotenv/config';
import AdmZip from 'adm-zip';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  APP_RELEASE_CHANGELOG,
  AVAILABLE_MODELS,
  DEFAULT_GEMINI_MODEL,
  FORSE_APP_VERSION,
  FORSE_BASELINE_VERSION,
  createDefaultRegistry,
} from '../shared/registry.js';
import { globalPilotLoader } from './engine/pilotInstructions.js';
import { computeDeduplicatedExposureEur, computeSignOffGate, maskIbansInText } from '../shared/p1Integrity.js';
import {
  AppSettingsSchema,
  BotAssignmentSchema,
  BotRoleIdSchema,
  EngagementSetupSchema,
  HumanGateDecisionSchema,
  RunOptionsSchema,
  WorkerRoleSchema,
} from '../shared/schemas.js';
import { ErpConnectorManager } from './ingestion/erpConnectors.js';
import {
  lookupEvidenceInStore,
  type EngagementEvidenceStore,
} from './ingestion/evidenceStore.js';
import {
  TEST_SET_DEFINITIONS,
  appendExtraDocumentsToStore,
  ingestFilesToEvidenceStore,
  loadTestSetById,
} from './ingestion/parser.js';
import { AuditRunOrchestrator } from './engine/orchestrator.js';
import { runSimulated429RecoveryTest } from './engine/geminiClient.js';
import { testAgyCliSession } from './engine/agyCli.js';
import { SequentialBatchRunner } from './engine/batchRunner.js';
import {
  buildBotInstructionsExport,
  renderBotInstructionsMarkdown,
  writeBotInstructionExportFiles,
} from './engine/botInstructionsExport.js';
import { globalProviderVault } from './engine/providerVault.js';
import { SelfImproverManager } from './engine/selfImprover.js';
import { IdealSystemManager, STERREVELD_TYPOLOGIES } from './engine/idealSystem.js';
import { AuditMethodologyManager } from './engine/auditMethodology.js';
import { FailureDeterminationManager } from './engine/failureDetermination.js';
import { ConsistencyCheckerManager } from './engine/consistencyChecker.js';
import { InstructionBackupManager } from './engine/instructionBackups.js';
import {
  DEFAULT_SCORECARD_WEIGHTS,
  buildComparisonScorecard,
  computeQuantifiedRunScore,
  formatScorecardFormula,
} from './engine/quantifiedScoring.js';
import { generateSignOffReportPdf } from './engine/signOffPdf.js';
import {
  buildSingleHumanGateState,
  planSelectiveRerun,
  type SingleGateItem,
  type SingleHumanGateState,
} from './engine/singleHumanGate.js';
import {
  deriveDisabledRolesForErrorsOnly,
  PersistentRunStore,
} from './persistence/runStore.js';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_UPLOAD_EXTS = new Set([
  '.csv',
  '.xlsx',
  '.xls',
  '.pdf',
  '.txt',
  '.md',
  '.eml',
  '.json',
  '.zip',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 25 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      cb(new Error(`Disallowed upload file type "${ext || 'unknown'}". Allowed: ${Array.from(ALLOWED_UPLOAD_EXTS).join(', ')}`));
      return;
    }
    cb(null, true);
  },
});

const FORBIDDEN_GT_REGEX = /(?:ground[-_ ]?truth|expected[-_ ]?(?:answer|result|output|sheet)?|answer[-_ ]?key)/i;

export function detectForbiddenGroundTruthFiles(
  files: Array<{ originalname: string; buffer: Buffer }>,
): string[] {
  const flagged = new Set<string>();
  for (const f of files) {
    const base = path.basename(f.originalname);
    if (FORBIDDEN_GT_REGEX.test(base)) {
      flagged.add(base);
    }
    if (base.toLowerCase().endsWith('.zip')) {
      try {
        const zip = new AdmZip(f.buffer);
        for (const entry of zip.getEntries()) {
          if (entry.isDirectory) continue;
          const entryBase = path.basename(entry.entryName);
          if (FORBIDDEN_GT_REGEX.test(entryBase)) {
            flagged.add(`${base} -> ${entryBase}`);
          }
        }
      } catch {
        // invalid zip handled downstream
      }
    }
  }
  return Array.from(flagged);
}

const CreateRunBodySchema = z.object({
  options: RunOptionsSchema.default({
    mode: 'recorded_fallback',
    simulateDoubleSplitEscalation: false,
    injectUncitedFindingTest: false,
  }),
  assignments: z.array(BotAssignmentSchema).optional(),
});

const EscalationBodySchema = z.object({
  decided_by: z.string().min(1),
  choice: z.string().min(1),
  notes: z.string().default(''),
});

const SignOffBodySchema = z.object({
  auditor_name: z.string().min(1),
  auditor_role: z.string().min(1),
  decision: z.enum(['approved', 'approved_with_followup', 'returned_for_investigation']),
  notes: z.string().default(''),
});

const ProcessReviewBodySchema = z.object({
  process_id: z.string().min(1),
  decision: HumanGateDecisionSchema,
  reviewer_name: z.string().min(1),
  reviewer_role: z.string().default('Engagement Reviewer'),
  comments: z.string().default(''),
});

const BotReviewBodySchema = z.object({
  bot_role: BotRoleIdSchema,
  decision: HumanGateDecisionSchema,
  reviewer_name: z.string().min(1),
  comments: z.string().default(''),
});

const KnownFraudBodySchema = z.object({
  description: z.string().min(3),
  amount_eur: z.number().positive(),
  category: z
    .enum(['iban_diversion', 'ghost_vendor', 'duplicate_payment', 'approval_bypass', 'revenue_cutoff', 'other'])
    .default('iban_diversion'),
  evidence_ref: z.string().optional(),
  added_by: z.string().min(1).default('Simon'),
});

const StartBatchBodySchema = z.object({
  testsetIds: z.array(z.string()).min(1),
  mode: z.enum(['live_gemini', 'recorded_fallback']).default('recorded_fallback'),
  injectUncitedFindingTest: z.boolean().default(false),
  focusErrorsOnly: z.boolean().default(false),
  disabledWorkerRoles: z.array(WorkerRoleSchema).default([]),
});

const InterveneBodySchema = z.object({
  target_type: z.enum(['finding', 'hallucination', 'false_alarm', 'missed_finding']),
  finding_id: z.string().optional(),
  action: z.enum([
    'overturn_confirm',
    'overturn_dismiss_false_alarm',
    'reinstate_blocked',
    'log_missed_finding',
  ]),
  title: z.string().min(2),
  rationale: z.string().min(2),
  evidence_refs: z.array(z.string()).default([]),
  amount_eur: z.number().nonnegative().default(0),
  actor_name: z.string().min(1).default('Simon'),
  actor_role: z.string().min(1).default('Engagement Reviewer'),
});

const AddProviderKeyBodySchema = z.object({
  label: z.string().min(1),
  api_key: z.string().min(6),
});

function resolveDefaultModel(): string {
  const envModel = (process.env.GEMINI_DEFAULT_MODEL || '').trim();
  if (!envModel || envModel === 'gemini-2.5-flash' || envModel === 'gemini-2.0-flash') {
    return DEFAULT_GEMINI_MODEL;
  }
  return envModel;
}

export interface CreateAppOptions {
  publicDemoMode?: boolean;
  adminToken?: string;
  demoRunCap?: number;
  allowedOrigins?: string[];
  enableRateLimit?: boolean;
}

function timingSafeTokenEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createApp(customStorePath?: string, appOptions?: CreateAppOptions) {
  const app = express();
  app.set('trust proxy', 1);

  const publicDemoMode =
    appOptions?.publicDemoMode ?? String(process.env.FORSE_PUBLIC_DEMO_MODE || '').toLowerCase() === 'true';
  const adminToken = (appOptions?.adminToken ?? process.env.FORSE_ADMIN_TOKEN ?? '').trim();
  const allowedOrigins = new Set(
    (
      appOptions?.allowedOrigins ??
      (process.env.FORSE_ALLOWED_ORIGINS
        ? process.env.FORSE_ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
        : [
            'https://forse.volundstudio.com',
            'http://localhost:3001',
            'http://127.0.0.1:3001',
            'http://localhost:5173',
            'http://127.0.0.1:5173',
          ])
    ),
  );

  // Strict same-origin / allowlisted CORS
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: false,
    }),
  );

  // Security headers + strict CSP
  app.use((req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Sliding-window API rate limiter (enabled in production; optional in Vitest)
  const enableRateLimit =
    appOptions?.enableRateLimit ?? (process.env.VITEST !== 'true' || process.env.FORSE_ENABLE_RATE_LIMIT === 'true');
  const ipBuckets = new Map<string, number[]>();
  if (enableRateLimit) {
    app.use('/api', (req, res, next) => {
      const ip = String(req.ip || req.socket.remoteAddress || 'local');
      const now = Date.now();
      const windowMs = 60_000;
      const limit = req.method === 'GET' ? 180 : 40;
      const hits = (ipBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
      if (hits.length >= limit) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({
          error: 'Rate limit exceeded. Please wait before sending more requests.',
          code: 'API_RATE_LIMITED',
        });
        return;
      }
      hits.push(now);
      ipBuckets.set(ip, hits);
      next();
    });
  }

  app.use(express.json({ limit: '4mb' }));

  const hasValidAdminToken = (req: express.Request): boolean => {
    if (!adminToken) return false;
    const supplied = String(req.headers['x-forse-admin-token'] || '').trim();
    return timingSafeTokenEqual(supplied, adminToken);
  };

  // Demo-lock middleware: protects admin/settings/vault/improver/corpus/reset writes in public demo mode
  const ADMIN_PROTECTED_PREFIXES = [
    '/api/settings',
    '/api/providers',
    '/api/improver',
    '/api/admin',
    '/api/ideal-system',
    '/api/pilot-instructions/activate',
    '/api/instructions/upload',
  ];
  app.use((req, res, next) => {
    if (!publicDemoMode && !adminToken) {
      next();
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const isProtected = ADMIN_PROTECTED_PREFIXES.some((p) => req.path === p || req.path.startsWith(`${p}/`));
    if (isProtected && !hasValidAdminToken(req)) {
      res.status(403).json({
        error: 'Admin write action blocked in public demo mode (read-only). Provide a valid x-forse-admin-token header.',
        code: 'DEMO_READ_ONLY',
      });
      return;
    }
    next();
  });

  // Daily UTC live-run cap counter (default 5/day, resets at 00:00 UTC)
  let demoRunCounter = { dateUtc: new Date().toISOString().slice(0, 10), count: 0 };
  const getTodayUtc = () => new Date().toISOString().slice(0, 10);
  const refreshDemoRunCounter = () => {
    const today = getTodayUtc();
    if (demoRunCounter.dateUtc !== today) {
      demoRunCounter = { dateUtc: today, count: 0 };
    }
    return demoRunCounter;
  };
  const resolveDemoRunCap = (): number => {
    if (typeof appOptions?.demoRunCap === 'number') return appOptions.demoRunCap;
    const envCap = Number(process.env.FORSE_DEMO_RUN_CAP);
    if (Number.isFinite(envCap) && envCap > 0) return envCap;
    return runStore.getAppSettings().demo_run_cap ?? 5;
  };

  const runs = new Map<string, AuditRunOrchestrator>();
  const engagements = new Map<string, EngagementEvidenceStore>();
  const runStore = new PersistentRunStore(customStorePath);
  const erpManager = new ErpConnectorManager();
  const improverManager = new SelfImproverManager();
  const idealSystemManager = new IdealSystemManager(
    customStorePath ? path.join(path.dirname(customStorePath), 'ideal-system.json') : undefined,
  );
  const auditMethodologyManager = new AuditMethodologyManager(
    customStorePath ? path.join(path.dirname(customStorePath), 'audit-methodology.json') : undefined,
  );
  const failureManager = new FailureDeterminationManager(
    customStorePath ? path.join(path.dirname(customStorePath), 'failure-records.json') : undefined,
  );
  const consistencyChecker = new ConsistencyCheckerManager(
    customStorePath ? path.join(path.dirname(customStorePath), 'consistency-audit-log.json') : undefined,
  );
  const backupManager = new InstructionBackupManager(
    customStorePath ? path.dirname(customStorePath) : process.cwd(),
  );
  const getVersionedRegistry = () => {
    const overrides = runStore.getAppSettings().role_overrides ?? {};
    return createDefaultRegistry(resolveDefaultModel()).map((a) => {
      const ov = overrides[a.role];
      return {
        ...a,
        ...(ov
          ? {
              model: ov.model,
              provider: ov.provider as typeof a.provider,
              temperature: Number(Math.min(1, Math.max(0, ov.temperature)).toFixed(2)),
            }
          : {}),
        instructionVersion: improverManager.getActiveVersion(a.role).version,
      };
    });
  };
  const batchRunner = new SequentialBatchRunner(
    runStore,
    (orch) => runs.set(orch.state.id, orch),
    () => improverManager.getActiveAddenda(),
    getVersionedRegistry,
  );
  let activeEngagementId: string | null = null;
  let runSeq = 0;
  let engSeq = 0;

  function getAllRegisteredSets() {
    const builtins = TEST_SET_DEFINITIONS.map((t) => ({
      id: t.id,
      label: t.label,
      kind: 'builtin_testset' as const,
    }));
    const uploaded = runStore.listRegisteredUploadedSets().map((u) => ({
      id: u.id,
      label: `${u.label} (Uploaded · ${u.doc_count} docs)`,
      kind: 'uploaded_engagement' as const,
    }));
    return [...builtins, ...uploaded];
  }

  async function getOrLoadEngagement(
    engagementId?: string,
    testsetId?: string,
  ): Promise<EngagementEvidenceStore> {
    if (engagementId && engagements.has(engagementId)) {
      return engagements.get(engagementId)!;
    }
    const targetSet = testsetId || 'set-4';
    const uploadedSnap = runStore.loadEngagementSnapshot(targetSet);
    if (uploadedSnap) {
      engagements.set(uploadedSnap.metadata.id, uploadedSnap);
      activeEngagementId = uploadedSnap.metadata.id;
      return uploadedSnap;
    }
    const loaded = await loadTestSetById(targetSet);
    engagements.set(loaded.metadata.id, loaded);
    activeEngagementId = loaded.metadata.id;
    return loaded;
  }

  app.get('/api/health', (_req, res) => {
    const providerStatus = globalProviderVault.getStatus();
    const hasKey = providerStatus.has_usable_key;
    const counter = refreshDemoRunCounter();
    const cap = resolveDemoRunCap();
    res.json({
      status: 'ok',
      app: 'Forse — Assurance, re-assured',
      app_version: FORSE_APP_VERSION,
      demo_mode: publicDemoMode,
      demo_run_cap: cap,
      demo_runs_used_today: counter.count,
      demo_run_reset_policy: 'Resets daily at 00:00 UTC',
      hasServerGeminiKey: hasKey,
      geminiKeySource: hasKey ? 'server_env_vault_proxy' : 'none',
      defaultModel: resolveDefaultModel(),
    });
  });

  // ==========================================================================
  // PROVIDERS & MULTI-KEY SERVER VAULT (AGY + Multiple Own Gemini Keys, 429 Rotate)
  // ==========================================================================

  app.get('/api/providers', (_req, res) => {
    res.json(globalProviderVault.getStatus());
  });

  app.post('/api/providers/active', (req, res) => {
    const p = req.body?.provider;
    if (p !== 'google-gemini' && p !== 'agy-cli') {
      res.status(400).json({ error: 'Invalid provider; expected google-gemini or agy-cli' });
      return;
    }
    globalProviderVault.setActiveProvider(p);
    res.json(globalProviderVault.getStatus());
  });

  app.post('/api/providers/agy/test', async (_req, res) => {
    const result = await testAgyCliSession();
    res.status(result.ok ? 200 : 502).json({
      ...result,
      ...globalProviderVault.getStatus(),
    });
  });

  app.post('/api/providers/keys', (req, res) => {
    const parsed = AddProviderKeyBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Gemini key payload', details: parsed.error.flatten() });
      return;
    }
    const added = globalProviderVault.addKey({
      label: parsed.data.label,
      provider: 'google-gemini',
      api_key: parsed.data.api_key,
    });
    res.status(201).json({ key: added, ...globalProviderVault.getStatus() });
  });

  app.patch('/api/providers/keys/:id', (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    const updated = globalProviderVault.toggleKey(req.params.id, enabled);
    if (!updated) {
      res.status(404).json({ error: `Key ${req.params.id} not found` });
      return;
    }
    res.json({ key: updated, ...globalProviderVault.getStatus() });
  });

  app.delete('/api/providers/keys/:id', (req, res) => {
    const ok = globalProviderVault.removeKey(req.params.id);
    if (!ok) {
      res.status(400).json({ error: `Key ${req.params.id} not found or managed by .env` });
      return;
    }
    res.json({ ok: true, ...globalProviderVault.getStatus() });
  });

  app.post('/api/providers/keys/:id/test', async (req, res) => {
    const rawKey = globalProviderVault.getRawKeyById(req.params.id);
    if (!rawKey) {
      res.status(404).json({ error: `Key ${req.params.id} not available` });
      return;
    }
    try {
      const ai = new GoogleGenAI({ apiKey: rawKey.secret });
      const r = await ai.models.generateContent({
        model: resolveDefaultModel(),
        contents: 'Return {"ok":true}',
        config: { responseMimeType: 'application/json' },
      });
      const inTok = r.usageMetadata?.promptTokenCount ?? 10;
      const outTok = r.usageMetadata?.candidatesTokenCount ?? 5;
      globalProviderVault.recordSuccess(rawKey.id, inTok, outTok, 0.000005);
      res.json({ ok: true, model: resolveDefaultModel(), tokens: inTok + outTok, ...globalProviderVault.getStatus() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429')) globalProviderVault.recordRateLimit(rawKey.id, 45_000, msg);
      else globalProviderVault.recordError(rawKey.id, msg, false);
      res.status(502).json({ ok: false, error: msg.slice(0, 260), ...globalProviderVault.getStatus() });
    }
  });

  // ==========================================================================
  // DATA INGESTION: Upload PDF/XLSX/CSV/.eml/ZIP & Load 6 Real Test Sets
  // ==========================================================================

  app.get('/api/engagements/testsets', (_req, res) => {
    res.json({ testSets: getAllRegisteredSets() });
  });

  app.get('/api/engagements/current', async (_req, res) => {
    try {
      const store = await getOrLoadEngagement(activeEngagementId ?? undefined, 'set-4');
      res.json(store);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/engagements/load-testset', async (req, res) => {
    try {
      const setId = String(req.body?.testsetId || 'set-4');
      const store = await getOrLoadEngagement(undefined, setId);
      res.json(store);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/engagements/upload', upload.array('files', 40), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No files uploaded. Provide PDF, XLSX, CSV, .eml, or ZIP.' });
        return;
      }
      engSeq += 1;
      const engId = `ENG-UP-${String(engSeq).padStart(3, '0')}`;
      const engName = String(req.body?.engagementName || `Uploaded Engagement #${engSeq}`).trim();
      const uploadedBy = String(req.body?.uploadedBy || 'Engagement Reviewer');

      const store = await ingestFilesToEvidenceStore(
        files.map((f) => ({ filename: f.originalname, buffer: f.buffer })),
        {
          engagementId: engId,
          engagementName: engName,
          source: 'upload',
          testsetId: null,
          uploadedBy,
        },
      );
      // Treat a newly uploaded engagement as a NEW Set in the set listing so its version counter starts at v1!
      const registeredSet = runStore.registerUploadedEngagementSet(engName, store);
      engagements.set(store.metadata.id, store);
      activeEngagementId = store.metadata.id;
      res.status(201).json({
        ...store,
        registered_set: registeredSet,
        testSets: getAllRegisteredSets(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/engagements/add-extra-docs', upload.array('files', 20), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No extra documents uploaded.' });
        return;
      }
      const forbidden = detectForbiddenGroundTruthFiles(files);
      if (forbidden.length > 0) {
        res.status(400).json({
          error: `Ground-truth/expected-answer files must not be uploaded into Forse. Remove: ${forbidden.join(', ')}`,
          blocked_files: forbidden,
        });
        return;
      }
      const engId = typeof req.body?.engagementId === 'string' ? req.body.engagementId : activeEngagementId ?? undefined;
      const testsetId = typeof req.body?.testsetId === 'string' ? req.body.testsetId : 'set-4';
      const uploadedBy = String(req.body?.uploadedBy || 'Engagement Reviewer');
      const baseStore = await getOrLoadEngagement(engId, testsetId);
      const updated = await appendExtraDocumentsToStore(
        baseStore,
        files.map((f) => ({ filename: f.originalname, buffer: f.buffer })),
        uploadedBy,
      );
      // Extra documentation belongs to the SAME set — updates its snapshot so next run becomes next version (v2, v3...)!
      const sameSetId = updated.metadata.testset_id || testsetId;
      runStore.updateSetSnapshotWithExtraDocs(sameSetId, updated);
      engagements.set(updated.metadata.id, updated);
      activeEngagementId = updated.metadata.id;
      res.status(201).json({
        ...updated,
        testSets: getAllRegisteredSets(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Backwards-compatible dataset & evidence endpoints
  app.get('/api/dataset', async (req, res) => {
    try {
      const setId = typeof req.query.testsetId === 'string' ? req.query.testsetId : undefined;
      if (setId) {
        const store = await getOrLoadEngagement(undefined, setId);
        res.json(store);
        return;
      }
      const engId = typeof req.query.engagementId === 'string' ? req.query.engagementId : activeEngagementId ?? undefined;
      const store = await getOrLoadEngagement(engId, 'set-4');
      res.json(store);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/evidence/:ref', async (req, res) => {
    try {
      const engId = typeof req.query.engagementId === 'string' ? req.query.engagementId : activeEngagementId ?? undefined;
      const store = await getOrLoadEngagement(engId, 'set-4');
      const result = lookupEvidenceInStore(store, req.params.ref);
      if (!result.found) {
        res.status(404).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ==========================================================================
  // ERP CONNECTORS (Future-Ready Read-Only OAuth Abstraction + Sandbox Stub)
  // ==========================================================================

  app.get('/api/erp/connectors', (_req, res) => {
    res.json(erpManager.list());
  });

  app.post('/api/erp/connectors/:id/scope', (req, res) => {
    try {
      const updated = erpManager.configureScope(req.params.id, req.body ?? {});
      res.json({ connector: updated, ...erpManager.list() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/erp/connectors/:id/test', (req, res) => {
    try {
      const actor = String(req.body?.actor || 'Engagement Reviewer');
      const result = erpManager.testConnectionStub(req.params.id, actor);
      res.json({ ...result, ...erpManager.list() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/erp/connectors/:id/revoke', (req, res) => {
    try {
      const actor = String(req.body?.actor || 'Engagement Reviewer');
      const updated = erpManager.revoke(req.params.id, actor);
      res.json({ connector: updated, ...erpManager.list() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ==========================================================================
  // LAYER 0 REGISTRY & RUN ORCHESTRATION
  // ==========================================================================

  app.get('/api/registry', (req, res) => {
    const model = typeof req.query.model === 'string' ? req.query.model : undefined;
    const overrides = runStore.getAppSettings().role_overrides ?? {};
    const base = createDefaultRegistry(model || resolveDefaultModel());
    const enriched = base.map((a) => {
      const ov = overrides[a.role];
      return {
        ...a,
        ...(ov
          ? {
              model: ov.model,
              provider: ov.provider as typeof a.provider,
              temperature: Number(Math.min(1, Math.max(0, ov.temperature)).toFixed(2)),
            }
          : {}),
        instructionVersion: improverManager.getActiveVersion(a.role).version,
      };
    });
    res.json({
      assignments: enriched,
      availableModels: AVAILABLE_MODELS,
    });
  });

  app.post('/api/runs', async (req, res) => {
    const parsed = CreateRunBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid run request payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const opts = parsed.data.options;

      // Enforce server-side demo_run_cap on live Gemini runs (daily UTC reset, HTTP 429)
      if (opts.mode === 'live_gemini' && !hasValidAdminToken(req)) {
        const cap = resolveDemoRunCap();
        const counter = refreshDemoRunCounter();
        if (cap > 0 && counter.count >= cap) {
          res.status(429).json({
            error: `Demo live run cap reached (${counter.count}/${cap} live runs today). Resets daily at 00:00 UTC.`,
            code: 'DEMO_RUN_CAP_REACHED',
            cap,
            used: counter.count,
            reset_policy: 'Resets daily at 00:00 UTC',
          });
          return;
        }
        counter.count += 1;
      }

      const store = await getOrLoadEngagement(
        opts.engagementId ?? (opts.testsetId ? undefined : activeEngagementId ?? undefined),
        opts.testsetId,
      );

      runSeq += 1;
      const runId = `RUN-${Date.now()}-${String(runSeq).padStart(3, '0')}`;

      const baseAssignments =
        parsed.data.assignments && parsed.data.assignments.length > 0
          ? parsed.data.assignments
          : createDefaultRegistry(opts.modelOverride);

      const versionedAssignments = baseAssignments.map((a) => ({
        ...a,
        instructionVersion: improverManager.getActiveVersion(a.role).version,
      }));

      const projectKey = store.metadata.testset_id || store.metadata.name;
      const vInfo = runStore.getNextVersionInfo(projectKey);
      const autoDisabled = opts.focusErrorsOnly
        ? deriveDisabledRolesForErrorsOnly(vInfo.latestRun)
        : [];
      const effectiveOpts = {
        ...opts,
        disabledWorkerRoles: Array.from(
          new Set([...(opts.disabledWorkerRoles ?? []), ...autoDisabled]),
        ),
      };

      const orchestrator = new AuditRunOrchestrator(
        runId,
        store,
        effectiveOpts,
        versionedAssignments,
        improverManager.getActiveAddenda(),
        {
          projectKey,
          projectVersion: vInfo.version,
          baselineRunId: vInfo.baselineRunId,
          idealSystemVersion: idealSystemManager.getActiveVersionRecord().version,
          instructionSetVersion: globalPilotLoader.isPilotActive()
            ? 'v2.0-pilot'
            : backupManager.getState().active_instruction_version,
          engagementSetup: runStore.getEngagementSetup(projectKey),
          onPersist: (st) => runStore.saveRun(st),
        },
      );
      runs.set(runId, orchestrator);
      runStore.saveRun(orchestrator.state);
      void orchestrator.run();

      res.status(201).json({ runId, state: orchestrator.state });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/runs/:id', (req, res) => {
    const orch = runs.get(req.params.id);
    if (orch) {
      res.json(orch.state);
      return;
    }
    const persisted = runStore.getRun(req.params.id);
    if (persisted) {
      res.json(persisted);
      return;
    }
    res.status(404).json({ error: `Run ${req.params.id} not found` });
  });

  app.post('/api/runs/:id/known-fraud', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Active run ${req.params.id} not found in memory` });
      return;
    }
    const parsed = KnownFraudBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid known-fraud payload', details: parsed.error.flatten() });
      return;
    }
    const item = orch.addKnownFraudElement(parsed.data);
    res.status(201).json({ ok: true, item, state: orch.state });
  });

  app.post('/api/runs/:id/pause', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const actor = String(req.body?.actor || 'Engagement Reviewer');
    orch.pauseRun(actor);
    res.json({ ok: true, state: orch.state });
  });

  app.post('/api/runs/:id/resume', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const actor = String(req.body?.actor || 'Engagement Reviewer');
    orch.resumeRun(actor);
    res.json({ ok: true, state: orch.state });
  });

  app.post('/api/runs/:id/stop', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const actor = String(req.body?.actor || 'Engagement Reviewer');
    orch.stopRun(actor);
    res.json({ ok: true, state: orch.state });
  });

  app.post('/api/runs/:id/intervene', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Active run ${req.params.id} not found in memory` });
      return;
    }
    const parsed = InterveneBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid human intervention payload', details: parsed.error.flatten() });
      return;
    }
    const intervention = orch.applyHumanIntervention(parsed.data);
    res.status(201).json({ ok: true, intervention, state: orch.state });
  });

  // ==========================================================================
  // P6 SINGLE HUMAN REVIEW GATE (Unified Approval List + Bulk Apply + Selective Rerun)
  // ==========================================================================

  app.get('/api/runs/:id/human-gate', (req, res) => {
    const state = runs.get(req.params.id)?.state ?? runStore.getRun(req.params.id);
    if (!state) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const gate: SingleHumanGateState = state.single_human_gate ?? buildSingleHumanGateState(state);
    res.json({ ok: true, gate });
  });

  app.post('/api/runs/:id/human-gate/apply', async (req, res) => {
    try {
      const runId = req.params.id;
      const liveOrch = runs.get(runId);
      const state = liveOrch?.state ?? runStore.getRun(runId);
      if (!state) {
        res.status(404).json({ error: `Run ${runId} not found` });
        return;
      }

      const actor = String(req.body?.actor || '').trim();
      const rawDecisions: Array<{
        item_id: string;
        action: 'approve' | 'reject' | 'edit';
        edited_value?: string;
        rationale?: string;
      }> = Array.isArray(req.body?.decisions) ? req.body.decisions : [];

      if (!actor) {
        res.status(400).json({ error: 'Human actor name is required to apply gate decisions.' });
        return;
      }

      for (const d of rawDecisions) {
        if ((d.action === 'reject' || d.action === 'edit') && !String(d.rationale || '').trim()) {
          res.status(400).json({
            error: `Rationale is required when rejecting or editing gate item "${d.item_id}".`,
            code: 'RATIONALE_REQUIRED',
          });
          return;
        }
      }

      const gate: SingleHumanGateState = state.single_human_gate
        ? JSON.parse(JSON.stringify(state.single_human_gate))
        : buildSingleHumanGateState(state);

      const now = new Date().toISOString();
      const decById = new Map(rawDecisions.map((d) => [d.item_id, d]));

      const rejectedOrEdited: SingleGateItem[] = [];
      const approvedSignatures = new Set<string>();
      let approvedCount = 0;

      for (const item of gate.items) {
        const d = decById.get(item.id);
        if (!d) continue;
        item.decision = d.action === 'approve' ? 'approved' : d.action === 'reject' ? 'rejected' : 'edited';
        if (d.edited_value !== undefined) item.edited_value = String(d.edited_value);
        if (d.rationale) item.rationale = String(d.rationale).trim();
        item.decided_by = actor;
        item.decided_at = now;

        if (d.action === 'approve') {
          approvedCount += 1;
          if (item.category === 'proposal') {
            const fieldKey = item.id.replace(/^GATE-PROP-/, '');
            approvedSignatures.add(`proposal|${fieldKey}|${item.provisional_value}`);
            const prop = (state.leader_field_proposals ?? []).find((p: any) => p.field === fieldKey);
            if (prop) {
              prop.status = 'approved';
              prop.decided_by = actor;
              prop.decided_at = now;
            }
          } else if (item.category === 'typology') {
            approvedSignatures.add(`typology|${item.provisional_value}`);
          } else if (item.category === 'cycle') {
            const presentIds = (state.detected_cycles ?? [])
              .filter((c) => c.present)
              .map((c) => c.cycle_id)
              .sort()
              .join(',');
            approvedSignatures.add(`cycle|${presentIds}`);
          } else if (item.category === 'blocked_finding') {
            const fid = item.id.replace(/^GATE-BLK-/, '');
            const f = state.findings.find((x) => x.id === fid);
            approvedSignatures.add(`blocked|${fid}|${f?.rule_id ?? ''}`);
          } else if (item.category === 'fraud_or_finding') {
            const fid = item.id.replace(/^GATE-FND-/, '');
            const f = state.findings.find((x) => x.id === fid);
            if (f) {
              approvedSignatures.add(`finding|${f.rule_id}|${Math.round(f.amount || 0)}|${f.evidence_refs?.[0] ?? ''}`);
            }
          }
        } else {
          rejectedOrEdited.push(item);
        }
      }

      for (const dec of state.decisions) {
        if (!dec.human_action || dec.human_action.status === 'pending') {
          dec.human_action = {
            status: 'approved',
            owner: actor,
            notes: 'Approved via Single Human Review Gate',
            timestamp: now,
          };
        }
      }

      gate.applied_at = now;
      gate.applied_by = actor;

      // CASE 1: Zero rejects/edits -> NO RERUN NEEDED; seal sign-off ONLY if all prerequisite items are approved
      if (rejectedOrEdited.length === 0) {
        const signOffItem = gate.items.find((i) => i.id === 'GATE-SIGNOFF');
        const wantSignOff = Boolean(req.body?.sign_off) || signOffItem?.decision === 'approved';
        if (wantSignOff) {
          const remainingPrereqs = gate.items.filter((i) => i.category !== 'signoff' && i.decision !== 'approved');
          if (remainingPrereqs.length > 0) {
            res.status(400).json({
              error: `Sign-off depends on all prerequisite gate items being approved first (${remainingPrereqs.length} remaining).`,
              code: 'SIGNOFF_PREREQS_PENDING',
              remaining_prereqs: remainingPrereqs.length,
            });
            return;
          }
          const so = req.body?.sign_off ?? {};
          state.human_signoff = {
            signed: true,
            auditor_name: String(so.auditor_name || actor),
            auditor_role: String(so.auditor_role || 'Engagement Reviewer'),
            decision: (so.decision as any) || 'approved',
            notes: String(so.notes || 'Approved all items via Single Human Review Gate.'),
            timestamp: now,
          };
          state.status = 'completed';
          if (signOffItem) {
            signOffItem.decision = 'approved';
            signOffItem.provisional_value = `SIGNED by ${state.human_signoff.auditor_name}`;
          }
        }
        gate.last_apply_summary = {
          approved_count: approvedCount,
          rejected_or_edited_count: 0,
          rerun_triggered: false,
          new_run_id: null,
          new_version: null,
          rerun_worker_roles: [],
          reused_worker_roles: [],
          tokens_saved: 0,
          tokens_saved_pct: 0,
        };
        state.single_human_gate = gate;
        runStore.saveRun(state);
        res.json({ ok: true, rerun_triggered: false, gate, state });
        return;
      }

      // CASE 2: 1+ rejected/edited items -> Selective Rerun of ONLY dependent workers as vN+1!
      const plan = planSelectiveRerun(state, rejectedOrEdited);
      const projectKey = state.project_key || state.engagement?.testset_id || state.engagement?.name || 'set-4';
      const store = await getOrLoadEngagement(
        state.engagement?.id,
        state.engagement?.testset_id ?? projectKey,
      );

      const matEdit = rejectedOrEdited.find((i) => i.id === 'GATE-PROP-materiality_overall' && i.edited_value);
      if (matEdit?.edited_value) {
        const parsedMat = Number(String(matEdit.edited_value).replace(/[^0-9.]/g, ''));
        if (Number.isFinite(parsedMat) && parsedMat > 0) {
          store.brief.materiality = parsedMat;
        }
      }

      runSeq += 1;
      const newRunId = `RUN-${Date.now()}-${String(runSeq).padStart(3, '0')}`;
      const vInfo = runStore.getNextVersionInfo(projectKey);
      const effectiveOpts = {
        ...state.options,
        mode: (req.body?.rerun_mode as 'live_gemini' | 'recorded_fallback') ?? state.options.mode,
        disabledWorkerRoles: plan.reusedWorkerRoles,
      };

      const newOrch = new AuditRunOrchestrator(
        newRunId,
        store,
        effectiveOpts,
        getVersionedRegistry(),
        improverManager.getActiveAddenda(),
        {
          projectKey,
          projectVersion: vInfo.version,
          baselineRunId: state.id,
          idealSystemVersion: idealSystemManager.getActiveVersionRecord().version,
          instructionSetVersion: globalPilotLoader.isPilotActive()
            ? 'v2.0-pilot'
            : backupManager.getState().active_instruction_version,
          engagementSetup: runStore.getEngagementSetup(projectKey),
          onPersist: (st) => runStore.saveRun(st),
        },
      );
      runs.set(newRunId, newOrch);
      const newState = await newOrch.run();

      const reusedSet = new Set<string>(plan.reusedWorkerRoles);
      const parentReusedFindings = (state.findings ?? []).filter((f) => reusedSet.has(f.worker_role));
      const existingKeys = new Set(newState.findings.map((f) => `${f.rule_id}|${f.evidence_refs[0] ?? ''}`));
      for (const pf of parentReusedFindings) {
        const k = `${pf.rule_id}|${pf.evidence_refs[0] ?? ''}`;
        if (!existingKeys.has(k)) {
          newState.findings.push(pf);
          if (newState.coordinator_report && !newState.coordinator_report.confirmed_finding_ids.includes(pf.id)) {
            newState.coordinator_report.confirmed_finding_ids.push(pf.id);
          }
        }
      }

      const actualSaved = Math.max(
        plan.tokensSaved,
        Math.max(0, (state.totals?.totalTokens ?? 0) - (newState.totals?.totalTokens ?? 0)),
      );
      const actualSavedPct =
        (state.totals?.totalTokens ?? 0) > 0
          ? Math.min(95, Math.round((actualSaved / state.totals.totalTokens) * 100))
          : plan.tokensSavedPct;

      newState.selective_rerun_meta = {
        parent_run_id: state.id,
        triggered_by_item_ids: rejectedOrEdited.map((i) => i.id),
        affected_dependency_tags: plan.affectedDependencyTags,
        rerun_worker_roles: plan.rerunWorkerRoles,
        reused_worker_roles: plan.reusedWorkerRoles,
        tokens_saved: actualSaved,
        tokens_saved_pct: actualSavedPct,
      };
      newState.single_human_gate = buildSingleHumanGateState(newState, {
        previousApprovedSignatures: approvedSignatures,
      });
      runStore.saveRun(newState);

      gate.last_apply_summary = {
        approved_count: approvedCount,
        rejected_or_edited_count: rejectedOrEdited.length,
        rerun_triggered: true,
        new_run_id: newRunId,
        new_version: newState.project_version,
        rerun_worker_roles: plan.rerunWorkerRoles,
        reused_worker_roles: plan.reusedWorkerRoles,
        tokens_saved: actualSaved,
        tokens_saved_pct: actualSavedPct,
      };
      state.single_human_gate = gate;
      runStore.saveRun(state);

      const diff = runStore.getDiffReport(newRunId, state.id);
      res.status(201).json({
        ok: true,
        rerun_triggered: true,
        new_run_id: newRunId,
        new_version: newState.project_version,
        selective_rerun_meta: newState.selective_rerun_meta,
        diff,
        gate: newState.single_human_gate,
        state: newState,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // P2.4 COMPETITION GEMINI VERIFICATION EVIDENCE PACK (JSON + PDF, ZERO KEYS, ZERO GROUND TRUTH)
  app.get('/api/runs/:id/verification-pack.zip', async (req, res) => {
    const runState = runs.get(req.params.id)?.state ?? runStore.getRun(req.params.id);
    if (!runState) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    try {
      const confirmedIds = new Set(runState.coordinator_report?.confirmed_finding_ids ?? []);
      const confirmedFindings = runState.findings.filter((f) => confirmedIds.has(f.id));
      const dedupExposure = computeDeduplicatedExposureEur(confirmedFindings);
      const uncitedBlocked = runState.reviews.filter((r) => r.verdict === 'reject' && r.auto_rejected).length;
      const hallucinationsAccepted = confirmedFindings.filter((f) => !f.evidence_refs || f.evidence_refs.length === 0).length;

      const summaryPayload = {
        schema: 'forse-gemini-verification-pack-v1',
        exported_at: new Date().toISOString(),
        app_version: runState.app_version ?? FORSE_APP_VERSION,
        run_id: runState.id,
        mode: runState.mode,
        runtime_label: runState.mode === 'live_gemini' ? 'LIVE GEMINI API' : 'RECORDED FALLBACK (NOT LIVE)',
        started_at: runState.started_at,
        finished_at: runState.finished_at ?? null,
        duration_ms: runState.duration_ms ?? 0,
        engagement: runState.engagement?.name ?? runState.brief.engagement,
        ideal_system_version: runState.ideal_system_version ?? 'v1',
        instruction_set_version: runState.instruction_set_version ?? 'v1.0',
        materiality_setting: runState.materiality_setting_label ?? 'No materiality set — fraud reported without threshold',
        provider_and_models: Array.from(new Set(runState.gemini_logs.map((g) => `${g.provider}:${g.model}`))),
        totals: runState.totals,
        per_bot_calls: runState.gemini_logs.map((g) => ({
          id: g.id,
          bot_role: g.bot_role,
          provider: g.provider,
          model: g.model,
          mode: g.mode,
          input_tokens: g.input_tokens,
          output_tokens: g.output_tokens,
          estimated_cost_eur: g.estimated_cost_eur,
          latency_ms: g.latency_ms,
          status: g.status,
          retried: g.retried,
          provider_key_id: g.provider_key_id ?? null,
          rotated_from_key_id: g.rotated_from_key_id ?? null,
          timestamp: g.timestamp,
        })),
        prompt_assembly_log: runState.prompt_assembly_log ?? [],
        verdict: runState.control_assessment?.overall_verdict ?? 'PENDING',
        distinct_exposure_eur: dedupExposure.total_eur,
        findings_confirmed: confirmedFindings.map((f) => ({
          id: f.id,
          rule_id: f.rule_id,
          worker_role: f.worker_role,
          severity: f.severity,
          title: maskIbansInText(f.title),
          amount_eur: f.amount,
          evidence_refs: f.evidence_refs,
        })),
        reviewer_verdicts: runState.reviews.map((r) => ({
          id: r.id,
          finding_id: r.finding_id,
          reviewer_role: r.reviewer_role,
          verdict: r.verdict,
          auto_rejected: r.auto_rejected,
          evidence_refs: r.evidence_refs,
          reasons: maskIbansInText(r.reasons),
        })),
        uncited_blocked_count: uncitedBlocked,
        hallucinations_accepted: hallucinationsAccepted,
        ground_truth_included: false,
        api_keys_included: false,
      };

      const pdfBytes = await generateSignOffReportPdf(runState);
      const zip = new AdmZip();
      zip.addFile(
        '01-Verification-Evidence-Summary.json',
        Buffer.from(JSON.stringify(summaryPayload, null, 2), 'utf-8'),
      );
      zip.addFile('02-Forse-SignOff-Report.pdf', Buffer.from(pdfBytes));
      const zipBuf = zip.toBuffer();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Forse-Verification-Pack-${runState.id}.zip"`,
      );
      res.send(zipBuf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // P2.3 SIMULATED 429 RATE-LIMIT RECOVERY TEST (TEST-ONLY ENDPOINT)
  app.post('/api/admin/test-429-recovery', async (_req, res) => {
    try {
      const result = await runSimulated429RecoveryTest();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/runs/:id/signoff-report.pdf', async (req, res) => {
    const runState = runs.get(req.params.id)?.state ?? runStore.getRun(req.params.id);
    if (!runState) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    try {
      const pdfBytes = await generateSignOffReportPdf(runState);
      const ver = runState.project_version ?? 1;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Forse-SignOff-Report-v${ver}-${runState.id}.pdf"`,
      );
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ==========================================================================
  // PERSISTENT RUN HISTORY & COMPARISON (Survives Reload & Server Restart)
  // ==========================================================================

  app.get('/api/history/runs', (_req, res) => {
    res.json({ runs: runStore.listRunSummaries() });
  });

  app.get('/api/history/runs/:id', (req, res) => {
    const live = runs.get(req.params.id)?.state;
    const saved = live ?? runStore.getRun(req.params.id);
    if (!saved) {
      res.status(404).json({ error: `Persisted run ${req.params.id} not found` });
      return;
    }
    res.json(saved);
  });

  app.get('/api/history/runs/:id/export.json', (req, res) => {
    const live = runs.get(req.params.id)?.state;
    const saved = live ?? runStore.getRun(req.params.id);
    if (!saved) {
      res.status(404).json({ error: `Persisted run ${req.params.id} not found` });
      return;
    }
    const ver = saved.project_version ?? 1;
    const slug = (saved.project_key || saved.engagement?.testset_id || 'engagement').replace(/[^a-z0-9-_]/gi, '_');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Forse-${slug}-v${ver}-${saved.id}.json"`,
    );
    res.send(JSON.stringify(saved, null, 2));
  });

  app.get('/api/history/runs/:id/diff', (req, res) => {
    const baselineId =
      typeof req.query.baselineId === 'string' && req.query.baselineId.trim()
        ? req.query.baselineId.trim()
        : undefined;
    const diff = runStore.getDiffReport(req.params.id, baselineId);
    if (!diff) {
      res.status(404).json({ error: `Cannot build diff report for run ${req.params.id}` });
      return;
    }
    res.json({ diff });
  });

  // ==========================================================================
  // SEQUENTIAL BATCH MODE + POST-BATCH GROUND-TRUTH SCORING + CSV EXPORT
  // ==========================================================================

  app.get('/api/batches', (_req, res) => {
    res.json({ batches: batchRunner.list() });
  });

  app.post('/api/batches', (req, res) => {
    const parsed = StartBatchBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid batch payload', details: parsed.error.flatten() });
      return;
    }
    const batch = batchRunner.startBatch(parsed.data);
    res.status(201).json({ batch });
  });

  app.get('/api/batches/:id', (req, res) => {
    const batch = batchRunner.get(req.params.id);
    if (!batch) {
      res.status(404).json({ error: `Batch ${req.params.id} not found` });
      return;
    }
    res.json({ batch });
  });

  app.get('/api/batches/:id/stream', (req, res) => {
    const initial = batchRunner.get(req.params.id);
    if (!initial) {
      res.status(404).json({ error: `Batch ${req.params.id} not found` });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (ev: string, data: unknown) => {
      res.write(`event: ${ev}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };
    send('snapshot', initial);

    const unsub = batchRunner.subscribe((b) => {
      if (b.id === req.params.id) send('batch_update', b);
    });
    const ka = setInterval(() => res.write(': keepalive\n\n'), 15_000);
    req.on('close', () => {
      clearInterval(ka);
      unsub();
      res.end();
    });
  });

  app.post('/api/batches/:id/pause', (req, res) => {
    const batch = batchRunner.pause(req.params.id);
    if (!batch) {
      res.status(404).json({ error: `Batch ${req.params.id} not found` });
      return;
    }
    res.json({ batch });
  });

  app.post('/api/batches/:id/resume', (req, res) => {
    const batch = batchRunner.resume(req.params.id);
    if (!batch) {
      res.status(404).json({ error: `Batch ${req.params.id} not found` });
      return;
    }
    res.json({ batch });
  });

  app.post('/api/batches/:id/retry-failed', (req, res) => {
    const batch = batchRunner.retryFailed(req.params.id);
    if (!batch) {
      res.status(404).json({ error: `Batch ${req.params.id} not found` });
      return;
    }
    res.json({ batch });
  });

  app.post('/api/batches/:id/score', async (req, res) => {
    try {
      const batch = await batchRunner.scoreBatchAgainstGroundTruth(req.params.id);
      res.json({ batch });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/batches/:id/export.csv', (req, res) => {
    try {
      const csv = batchRunner.exportBatchCsv(req.params.id);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="forse-batch-${req.params.id}.csv"`);
      res.send(csv);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/runs/:id/stream', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    send('snapshot', orch.state);

    const unsubscribe = orch.subscribe((ev) => {
      send(ev.type, ev.type === 'state_update' ? ev.state : { payload: ev.payload, state: ev.state });
    });

    const keepalive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15_000);

    req.on('close', () => {
      clearInterval(keepalive);
      unsubscribe();
      res.end();
    });
  });

  app.post('/api/runs/:id/escalate', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const parsed = EscalationBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid escalation resolution', details: parsed.error.flatten() });
      return;
    }
    const resolved = orch.resolveEscalation(parsed.data);
    if (!resolved) {
      res.status(409).json({ error: 'No pending human escalation on this run' });
      return;
    }
    res.json({ ok: true, state: orch.state });
  });

  app.post('/api/runs/:id/process-review', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const parsed = ProcessReviewBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid process review payload', details: parsed.error.flatten() });
      return;
    }
    const updated = orch.submitProcessReview(parsed.data);
    if (!updated) {
      res.status(404).json({ error: `Process ${parsed.data.process_id} not found` });
      return;
    }
    res.json({ ok: true, process_review: updated, state: orch.state });
  });

  app.post('/api/runs/:id/bot-review', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const parsed = BotReviewBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bot review payload', details: parsed.error.flatten() });
      return;
    }
    const updated = orch.submitBotReview(parsed.data);
    res.json({ ok: true, bot_review: updated, state: orch.state });
  });

  app.post('/api/runs/:id/signoff', (req, res) => {
    const orch = runs.get(req.params.id);
    if (!orch) {
      res.status(404).json({ error: `Run ${req.params.id} not found` });
      return;
    }
    const parsed = SignOffBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sign-off payload', details: parsed.error.flatten() });
      return;
    }
    // P1.2: Block sign-off while any Leader proposal or Decision is pending (unless explicit force_legacy_test not used)
    const gate = computeSignOffGate(orch.state);
    if (gate.totalPending > 0 && !req.body?.bypass_pending_for_legacy_test) {
      res.status(409).json({
        error: gate.blockReason ?? `Sign-off blocked: ${gate.pendingProposals} proposals + ${gate.pendingDecisions} decisions pending`,
        signoff_gate: gate,
      });
      return;
    }
    const signoff = orch.submitHumanSignOff(parsed.data);
    res.json({ ok: true, signoff, state: orch.state });
  });

  // ==========================================================================
  // BOT INSTRUCTIONS & REGISTRY EXPORT FOR PAX EVALUATION (.json & .md)
  // ==========================================================================

  app.get('/api/registry/export.json', (_req, res) => {
    const bundle = buildBotInstructionsExport(getVersionedRegistry(), improverManager);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="BOT-INSTRUCTIONS.json"');
    res.send(JSON.stringify(bundle, null, 2));
  });

  app.get('/api/registry/export.md', (_req, res) => {
    const bundle = buildBotInstructionsExport(getVersionedRegistry(), improverManager);
    const md = renderBotInstructionsMarkdown(bundle);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="BOT-INSTRUCTIONS.md"');
    res.send(md);
  });

  app.post('/api/registry/export-disk', (_req, res) => {
    try {
      const rootDir = path.resolve(__dirname, '..');
      const result = writeBotInstructionExportFiles(rootDir, getVersionedRegistry(), improverManager);
      res.json({
        ok: true,
        total_bots: result.bundle.total_bots,
        forse_version: result.bundle.forse_version,
        files: ['BOT-INSTRUCTIONS.json', 'BOT-INSTRUCTIONS.md'],
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ==========================================================================
  // APP-WIDE SETTINGS (SINGLE SOURCE OF TRUTH), ENGAGEMENT SESSIONS & DOWNLOADS
  // ==========================================================================

  app.get('/api/settings', (_req, res) => {
    res.json({ settings: runStore.getAppSettings() });
  });

  app.put('/api/settings', (req, res) => {
    const parsed = AppSettingsSchema.partial().safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
      return;
    }
    const saved = runStore.saveAppSettings(parsed.data);
    res.json({ settings: saved, assignments: getVersionedRegistry() });
  });

  app.get('/api/engagements/sessions', (_req, res) => {
    res.json({ sessions: runStore.listEngagementSessions() });
  });

  app.post('/api/engagements/create', upload.array('files', 40), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      let rawSetup: any = {};
      if (typeof req.body?.setup === 'string') {
        rawSetup = JSON.parse(req.body.setup);
      } else if (req.body && typeof req.body === 'object') {
        rawSetup = req.body;
      }

      const companyName = String(rawSetup.company_name || '').trim();
      const fiscalPeriod = String(rawSetup.fiscal_period || '').trim();
      const dataSourceType = rawSetup.data_source_type === 'erp_connector' ? 'erp_connector' : 'manual_upload';

      // §1.1 & §1.3 Mandatory validation
      const missing: string[] = [];
      if (!companyName) missing.push('Engagement Name');
      if (!fiscalPeriod) missing.push('Financial Year');
      if (dataSourceType === 'erp_connector' && files.length === 0) {
        res.status(400).json({
          error: 'ERP connector not yet available — upload files to continue',
          missing: [...missing, 'data source (ERP connector not yet available — upload files)'],
        });
        return;
      }
      if (files.length === 0) {
        missing.push('data source (upload files)');
      }
      if (missing.length > 0) {
        res.status(400).json({
          error: `Missing: ${missing.join(', ')}`,
          missing,
        });
        return;
      }

      // §1.2 Ground-Truth upload blocker (scans raw files + ZIP entries)
      const forbidden = detectForbiddenGroundTruthFiles(files);
      if (forbidden.length > 0) {
        res.status(400).json({
          error: `Ground-truth/expected-answer files must not be uploaded into Forse. Remove: ${forbidden.join(', ')}`,
          blocked_files: forbidden,
        });
        return;
      }

      const optStr = (v: unknown): string | null => {
        if (v === undefined || v === null) return null;
        const s = String(v).trim();
        return s.length > 0 ? s : null;
      };
      const optNum = (v: unknown): number | null => {
        if (v === undefined || v === null || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? n : null;
      };

      // §1.1 Optional fields left empty MUST be stored as null ("not set"), NEVER silently filled!
      const parsedSetup = EngagementSetupSchema.safeParse({
        company_name: companyName,
        entity_name: optStr(rawSetup.entity_name),
        industry: optStr(rawSetup.industry),
        country: optStr(rawSetup.country),
        reporting_framework: optStr(rawSetup.reporting_framework),
        currency: optStr(rawSetup.currency),
        fiscal_period: fiscalPeriod,
        materiality_overall: optNum(rawSetup.materiality_overall),
        materiality_performance: optNum(rawSetup.materiality_performance),
        materiality_tolerable: optNum(rawSetup.materiality_tolerable),
        significant_accounts: optStr(rawSetup.significant_accounts),
        fraud_risk_areas: optStr(rawSetup.fraud_risk_areas),
        prior_year_issues: optStr(rawSetup.prior_year_issues),
        data_source_type: dataSourceType,
        erp_connector_id: optStr(rawSetup.erp_connector_id),
        author: String(rawSetup.author || '').trim(),
      });
      if (!parsedSetup.success) {
        res.status(400).json({ error: 'Invalid engagement setup.', details: parsedSetup.error.flatten() });
        return;
      }

      const setup = parsedSetup.data;
      engSeq += 1;
      const engId = `ENG-${Date.now().toString().slice(-6)}-${String(engSeq).padStart(2, '0')}`;

      const inputFiles = files.map((f) => ({ filename: f.originalname, buffer: f.buffer }));

      const store = await ingestFilesToEvidenceStore(inputFiles, {
        engagementId: engId,
        engagementName: setup.company_name,
        source: setup.data_source_type === 'erp_connector' ? 'erp' : 'upload',
        testsetId: null,
        uploadedBy: setup.author || 'Engagement Reviewer',
      });
      store.brief.engagement = setup.company_name;
      store.brief.client_synthetic = setup.entity_name || setup.company_name;
      store.brief.period = setup.fiscal_period;
      if (setup.materiality_overall !== null && setup.materiality_overall !== undefined) {
        store.brief.materiality = setup.materiality_overall;
      }

      const registeredSet = runStore.registerNewEngagementWithSetup(setup, store);
      engagements.set(store.metadata.id, store);
      activeEngagementId = store.metadata.id;

      res.status(201).json({
        ...store,
        registered_set: registeredSet,
        sessions: runStore.listEngagementSessions(),
        testSets: getAllRegisteredSets(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/engagements/sets/:setId', (req, res) => {
    try {
      runStore.updateEngagementMeta(req.params.setId, {
        label: typeof req.body?.label === 'string' ? req.body.label.trim() : undefined,
        archived: typeof req.body?.archived === 'boolean' ? req.body.archived : undefined,
        setup: req.body?.setup && typeof req.body.setup === 'object' ? req.body.setup : undefined,
      });
      res.json({
        ok: true,
        sessions: runStore.listEngagementSessions(),
        testSets: getAllRegisteredSets(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/engagements/sets/:setId', (req, res) => {
    const removed = runStore.deleteEngagementSet(req.params.setId);
    res.json({
      ok: true,
      removed_runs: removed,
      sessions: runStore.listEngagementSessions(),
      testSets: getAllRegisteredSets(),
    });
  });

  app.post('/api/engagements/download-bundle', async (req, res) => {
    try {
      const setIds: string[] = Array.isArray(req.body?.setIds) ? req.body.setIds : [];
      const docTypes: string[] = Array.isArray(req.body?.docTypes)
        ? req.body.docTypes
        : ['report_pdf', 'evidence_json', 'audit_pack', 'source_docs'];
      if (setIds.length === 0) {
        res.status(400).json({ error: 'Select at least one engagement session to download.' });
        return;
      }

      const sessions = runStore.listEngagementSessions().filter((s) => setIds.includes(s.set_id));
      const zip = new AdmZip();

      for (const s of sessions) {
        const folder = s.set_id.replace(/[^a-z0-9-_]/gi, '_');
        const latestRun = s.latest_run_id ? (runs.get(s.latest_run_id)?.state ?? runStore.getRun(s.latest_run_id)) : null;

        if (latestRun && docTypes.includes('report_pdf')) {
          const pdfBytes = await generateSignOffReportPdf(latestRun);
          zip.addFile(`${folder}/Forse-SignOff-Report-v${s.last_version || 1}.pdf`, Buffer.from(pdfBytes));
        }
        if (latestRun && docTypes.includes('evidence_json')) {
          zip.addFile(
            `${folder}/Forse-Evidence-Run-v${s.last_version || 1}.json`,
            Buffer.from(JSON.stringify(latestRun, null, 2), 'utf-8'),
          );
        }
        if (latestRun && docTypes.includes('audit_pack')) {
          const pack = {
            engagement: s.name,
            client: s.client,
            period: s.period,
            version: s.last_version,
            verdict: s.verdict,
            final_pack: latestRun.final_pack,
            control_assessment: latestRun.control_assessment,
            findings: latestRun.findings,
            reviews: latestRun.reviews,
            human_signoff: latestRun.human_signoff,
          };
          zip.addFile(
            `${folder}/Forse-Audit-Pack-v${s.last_version || 1}.json`,
            Buffer.from(JSON.stringify(pack, null, 2), 'utf-8'),
          );
        }
        if (docTypes.includes('source_docs')) {
          const snap = runStore.loadEngagementSnapshot(s.set_id);
          const manifest = {
            engagement: s.name,
            documents: snap?.metadata.documents ?? latestRun?.engagement?.documents ?? [],
          };
          zip.addFile(
            `${folder}/Source-Documents-Register.json`,
            Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'),
          );
        }
      }

      const zipBuf = zip.toBuffer();
      const fname =
        sessions.length === 1
          ? `Forse-${sessions[0].set_id}-documents.zip`
          : `Forse-Batch-${sessions.length}-Engagements.zip`;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
      res.send(zipBuf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/runs/:id/decisions/:decisionId/action', (req, res) => {
    const actionStatus = req.body?.status;
    if (!['pending', 'approved', 'rejected', 'escalated', 'acknowledged'].includes(actionStatus)) {
      res.status(400).json({ error: 'Invalid decision action status.' });
      return;
    }
    const owner = String(req.body?.owner || '').trim();
    const notes = String(req.body?.notes || '').trim();
    if (!owner) {
      res.status(400).json({ error: 'Owner name is required.' });
      return;
    }
    if ((actionStatus === 'rejected' || actionStatus === 'escalated') && !notes) {
      res.status(400).json({ error: 'Rationale is required when rejecting or escalating a decision.' });
      return;
    }
    const live = runs.get(req.params.id);
    if (live) {
      if (live.state.human_signoff?.signed) {
        res.status(409).json({ error: 'Engagement is signed off and locked read-only.' });
        return;
      }
      const dec = live.state.decisions.find((d) => d.id === req.params.decisionId);
      if (dec) {
        dec.human_action = {
          status: actionStatus,
          owner,
          notes,
          timestamp: new Date().toISOString(),
        };
        runStore.saveRun(live.state);
        res.json({ ok: true, state: live.state });
        return;
      }
    }
    const persisted = runStore.getRun(req.params.id);
    if (persisted?.human_signoff?.signed) {
      res.status(409).json({ error: 'Engagement is signed off and locked read-only.' });
      return;
    }
    const updated = runStore.updateRunDecisionAction(req.params.id, req.params.decisionId, {
      status: actionStatus,
      owner,
      notes,
    });
    if (!updated) {
      res.status(404).json({ error: `Run ${req.params.id} or decision ${req.params.decisionId} not found.` });
      return;
    }
    res.json({ ok: true, state: updated });
  });

  // §1.4 Team Leader Optional-Field Proposals Decision + §6.1 Sterreveld Typology Override
  app.post('/api/runs/:id/field-proposals/:field/decide', (req, res) => {
    const decision = req.body?.decision;
    if (!['approve_proposal', 'keep_initial', 'edit_value'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be approve_proposal, keep_initial, or edit_value.' });
      return;
    }
    const owner = String(req.body?.owner || '').trim();
    const rationale = String(req.body?.rationale || '').trim();
    if (!owner) {
      res.status(400).json({ error: 'Owner name is required.' });
      return;
    }
    if ((decision === 'keep_initial' || decision === 'edit_value') && !rationale) {
      res.status(400).json({ error: 'Rationale is required when keeping initial value or editing a Leader proposal.' });
      return;
    }
    const updated = runStore.decideFieldProposal(req.params.id, req.params.field, {
      decision,
      edited_value: typeof req.body?.edited_value === 'string' ? req.body.edited_value : undefined,
      owner,
      rationale,
    });
    if (!updated) {
      res.status(404).json({ error: `Run ${req.params.id} or field proposal ${req.params.field} not found.` });
      return;
    }
    const live = runs.get(req.params.id);
    if (live) {
      live.state.leader_field_proposals = updated.leader_field_proposals;
      live.state.field_change_log = updated.field_change_log;
      live.state.brief.materiality = updated.brief.materiality;
    }
    res.json({ ok: true, state: updated });
  });

  app.post('/api/runs/:id/typology/override', (req, res) => {
    const typology = String(req.body?.typology || '').trim();
    const owner = String(req.body?.owner || '').trim();
    const rationale = String(req.body?.rationale || '').trim();
    if (!typology || !owner || !rationale) {
      res.status(400).json({ error: 'Typology, owner, and rationale are all required for a typology override.' });
      return;
    }
    const updated = runStore.overrideTypology(req.params.id, { typology, owner, rationale });
    if (!updated) {
      res.status(404).json({ error: `Run ${req.params.id} or typology assessment not found.` });
      return;
    }
    const live = runs.get(req.params.id);
    if (live) {
      live.state.typology_assessment = updated.typology_assessment;
      live.state.field_change_log = updated.field_change_log;
    }
    res.json({ ok: true, state: updated });
  });

  // ==========================================================================
  // §6 IDEAL SYSTEM IN-APP + 12x19 TYPOLOGY RISK PROFILES (APP-WIDE)
  // ==========================================================================

  app.get('/api/ideal-system', (_req, res) => {
    res.json({
      ...idealSystemManager.getState(),
      typologies: STERREVELD_TYPOLOGIES,
    });
  });

  app.put('/api/ideal-system/draft/control', (req, res) => {
    try {
      const cycleId = String(req.body?.cycle_id || '');
      const control = req.body?.control;
      const actor = String(req.body?.actor || 'User').trim() || 'User';
      if (!cycleId || !control?.id) {
        res.status(400).json({ error: 'cycle_id and control.id are required.' });
        return;
      }
      idealSystemManager.saveDraftControl({
        cycle_id: cycleId,
        control: {
          id: String(control.id),
          objective: String(control.objective || ''),
          rule_tolerance: String(control.rule_tolerance || control.rule_or_tolerance || '100% validation'),
          enforcement: control.enforcement === 'warning' ? 'warning' : 'block',
          frequency: String(control.frequency || 'Every transaction'),
          evidence_log: String(control.evidence_log || 'System audit log'),
          assertion: String(control.assertion || 'Accuracy'),
          status: control.status === 'deprecated' ? 'deprecated' : 'active',
        },
        actor,
      });
      res.json({ ok: true, ...idealSystemManager.getState(), typologies: STERREVELD_TYPOLOGIES });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ideal-system/publish', (req, res) => {
    try {
      const actor = String(req.body?.actor || '').trim();
      const summary = String(req.body?.summary || '').trim();
      if (!actor || !summary) {
        res.status(400).json({ error: 'Actor name and publish summary are required.' });
        return;
      }
      const record = idealSystemManager.publishDraft(actor, summary);
      res.json({
        ok: true,
        published_version: record.version,
        diff: record.diff_vs_previous,
        ...idealSystemManager.getState(),
        typologies: STERREVELD_TYPOLOGIES,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ideal-system/rollback', (req, res) => {
    try {
      const targetVersion = String(req.body?.version || '');
      const actor = String(req.body?.actor || '').trim() || 'User';
      const reason = String(req.body?.reason || 'Rollback requested').trim();
      idealSystemManager.rollbackToVersion(targetVersion, actor, reason);
      res.json({ ok: true, ...idealSystemManager.getState(), typologies: STERREVELD_TYPOLOGIES });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.put('/api/ideal-system/risk-profiles', (req, res) => {
    try {
      const typologyId = String(req.body?.typology_id || '');
      const cycleId = String(req.body?.cycle_id || '');
      const level = req.body?.level;
      const commonRisks = Array.isArray(req.body?.common_risks) ? req.body.common_risks : [];
      const actor = String(req.body?.actor || 'User').trim() || 'User';
      if (!typologyId || !cycleId || !['Critical', 'Elevated', 'Standard', 'Not expected'].includes(level)) {
        res.status(400).json({ error: 'Valid typology_id, cycle_id, and level are required.' });
        return;
      }
      idealSystemManager.updateRiskProfileCell({
        typology: typologyId as any,
        cycle_id: cycleId,
        level,
        common_risks: commonRisks,
        actor,
      });
      res.json({ ok: true, ...idealSystemManager.getState(), typologies: STERREVELD_TYPOLOGIES });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ideal-system/risk-profiles/reset', (req, res) => {
    const actor = String(req.body?.actor || 'User').trim() || 'User';
    idealSystemManager.resetRiskProfiles(actor);
    res.json({ ok: true, ...idealSystemManager.getState(), typologies: STERREVELD_TYPOLOGIES });
  });

  // ==========================================================================
  // CANONICAL v4 AUDIT METHODOLOGY (20 CYCLES, 12x20 MATRIX, R01-R50, D14/D15)
  // ==========================================================================

  app.get('/api/audit-methodology', (_req, res) => {
    res.json(auditMethodologyManager.getPayload());
  });

  app.put('/api/audit-methodology/risk-level', (req, res) => {
    try {
      const risk_id = String(req.body?.risk_id || '').trim();
      const new_level = req.body?.new_level;
      const actor = String(req.body?.actor || 'User').trim() || 'User';
      const reason = String(req.body?.reason || '').trim();
      if (!risk_id || !['mandatory', 'default', 'optional'].includes(new_level)) {
        res.status(400).json({ error: 'Valid risk_id and new_level (mandatory|default|optional) are required.' });
        return;
      }
      const payload = auditMethodologyManager.updateRiskLevel({ risk_id, new_level, actor, reason });
      res.json({ ok: true, ...payload });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/audit-methodology/reset', (req, res) => {
    const actor = String(req.body?.actor || 'User').trim() || 'User';
    const payload = auditMethodologyManager.resetToDefaults(actor);
    res.json({ ok: true, ...payload });
  });

  app.get('/api/audit-methodology/snapshot/:engagementId', (req, res) => {
    const typology = typeof req.query.typology === 'string' ? req.query.typology : null;
    const snapshot = auditMethodologyManager.pinSnapshotForEngagement(req.params.engagementId, typology);
    res.json({ ok: true, snapshot });
  });

  app.post('/api/audit-methodology/engagement-override', (req, res) => {
    try {
      const engagement_id = String(req.body?.engagement_id || '').trim();
      const risk_id = String(req.body?.risk_id || '').trim();
      const disposition = req.body?.disposition;
      const reason = String(req.body?.reason || '').trim();
      const actor = String(req.body?.actor || 'User').trim() || 'User';
      const typology_id = typeof req.body?.typology_id === 'string' ? req.body.typology_id : null;
      if (!engagement_id || !risk_id || !['applicable', 'not_applicable', 'applicable_immaterial'].includes(disposition)) {
        res.status(400).json({ error: 'Valid engagement_id, risk_id, and disposition are required.' });
        return;
      }
      const snapshot = auditMethodologyManager.applyEngagementOverride({
        engagement_id,
        risk_id,
        disposition,
        reason,
        actor,
        typology_id,
      });
      res.json({ ok: true, snapshot });
    } catch (err: any) {
      res.status(400).json({ error: err?.message ?? String(err), code: err?.code ?? 'OVERRIDE_ERROR' });
    }
  });

  // ==========================================================================
  // v1.11.0 SELF-IMPROVER FAILURE DETERMINATION (7 SIGNALS, LIFECYCLE, GATES)
  // ==========================================================================

  app.get('/api/improver/failures', (_req, res) => {
    res.json(failureManager.getPayload());
  });

  app.post('/api/improver/failures/scan/:runId', (req, res) => {
    const run = runs.get(req.params.runId)?.state ?? runStore.getRun(req.params.runId);
    if (!run) {
      res.status(404).json({ error: `Run ${req.params.runId} not found.` });
      return;
    }
    const emitted = failureManager.scanRunForFailures(run);
    res.json({ ok: true, emitted_count: emitted.length, emitted, ...failureManager.getPayload() });
  });

  app.post('/api/improver/failures/validate-proposal', (req, res) => {
    const target_bot = String(req.body?.target_bot || '').trim();
    const failure_record_id = typeof req.body?.failure_record_id === 'string' ? req.body.failure_record_id.trim() : undefined;
    const gate = failureManager.validateProposalEligibility(target_bot as any, failure_record_id);
    res.status(gate.allowed ? 200 : 400).json(gate);
  });

  app.post('/api/improver/failures/:id/transition', (req, res) => {
    try {
      const updated = failureManager.transitionRecord({
        id: req.params.id,
        classification: req.body?.classification,
        confirmation_fp_check: req.body?.confirmation_fp_check,
        confirmation_reason: req.body?.confirmation_reason,
        lifecycle_status: req.body?.lifecycle_status,
      });
      res.json({ ok: true, record: updated, ...failureManager.getPayload() });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ==========================================================================
  // v1.12.0 SELF-IMPROVER CONSISTENCY CHECKER + 1-CLICK ROLLBACK
  // ==========================================================================

  app.get('/api/improver/consistency', (req, res) => {
    const runId = typeof req.query.runId === 'string' ? req.query.runId : undefined;
    res.json({
      audit_log: consistencyChecker.getAuditLog(runId),
      failures: failureManager.getPayload(),
    });
  });

  app.post('/api/improver/consistency/scan/:runId', (req, res) => {
    const run = runs.get(req.params.runId)?.state ?? runStore.getRun(req.params.runId);
    if (!run) {
      res.status(404).json({ error: `Run ${req.params.runId} not found.` });
      return;
    }
    const result = consistencyChecker.scanAndReconcileRun(run, failureManager, {
      expected_engagement_id:
        typeof req.body?.expected_engagement_id === 'string' ? req.body.expected_engagement_id : undefined,
      judgement_disputes: Array.isArray(req.body?.judgement_disputes) ? req.body.judgement_disputes : undefined,
    });
    if (result.auto_corrections.length > 0 || result.escalated_disputes.length > 0) {
      runStore.saveRun(run);
    }
    res.json({
      ok: true,
      result,
      audit_log: consistencyChecker.getAuditLog(),
      failures: failureManager.getPayload(),
    });
  });

  app.post('/api/improver/consistency/:logId/rollback', (req, res) => {
    try {
      const runId = String(req.body?.run_id || '').trim();
      const actor = String(req.body?.actor || 'Simon').trim() || 'Simon';
      const run = runs.get(runId)?.state ?? runStore.getRun(runId);
      if (!run) {
        res.status(404).json({ error: `Run ${runId} not found for rollback.` });
        return;
      }
      const rb = consistencyChecker.rollbackCorrection(req.params.logId, run, actor);
      runStore.saveRun(run);
      res.json({
        ok: true,
        entry: rb.entry,
        audit_log: consistencyChecker.getAuditLog(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ==========================================================================
  // §7 SELF-IMPROVER: CONVERT IDEAL SYSTEM -> INSTRUCTIONS, BACKUP 5, QUANTIFIED SCORECARD
  // ==========================================================================

  app.get('/api/changelog', (_req, res) => {
    res.json({
      app_version: FORSE_APP_VERSION,
      baseline_version: FORSE_BASELINE_VERSION,
      changelog: APP_RELEASE_CHANGELOG,
    });
  });

  app.get('/api/pilot-instructions', (_req, res) => {
    const bundle = buildBotInstructionsExport(getVersionedRegistry(), improverManager);
    res.json({
      ...globalPilotLoader.getState(),
      app_version: FORSE_APP_VERSION,
      registry_bots: bundle.bots.map((b) => ({
        role: b.role,
        display_name: b.display_name,
        layer: b.layer,
        band_mandate: b.band_mandate,
        paired_bot: b.paired_bot,
        version: b.version,
        source: b.source,
        source_file: b.source_file,
        hash: b.hash,
        status: b.status,
        cycle_ids: b.cycle_ids,
        control_ids: b.control_ids,
        instruction_text: b.instruction_text,
      })),
    });
  });

  app.get('/api/pilot-instructions/preview/:role', (req, res) => {
    const parsedRole = BotRoleIdSchema.safeParse(req.params.role);
    if (!parsedRole.success) {
      res.status(400).json({ error: `Unknown bot role: ${req.params.role}` });
      return;
    }
    const role = parsedRole.data;
    const bundle = buildBotInstructionsExport(getVersionedRegistry(), improverManager);
    const spec = bundle.bots.find((b) => b.role === role);
    const fallbackText = spec
      ? `Role: ${spec.role} (${spec.display_name})\nMandate: ${spec.mandate}\n${spec.instruction_text}`
      : `Role: ${role}`;
    const preview = globalPilotLoader.getAssembledPromptPreview(role, fallbackText, true);
    res.json({
      ok: true,
      display_name: spec?.display_name ?? role,
      version: spec?.version ?? 'v1.0',
      status: spec?.status ?? 'Active',
      core_immutable: true,
      materiality_rule: 'Default: NO materiality set. Fraud/SoD/bypass tests have NO amount threshold.',
      ...preview,
    });
  });

  app.put('/api/pilot-instructions/core-guardrails', (req, res) => {
    const actor = String(req.body?.actor || 'anonymous').trim();
    const logEntry = globalPilotLoader.recordBlockedCoreEditAttempt(
      actor,
      'Attempted edit of immutable Layer 1 Core Guardrails (01-CORE-GUARDRAILS.md) blocked.',
    );
    res.status(403).json({
      error: 'Layer 1 Core Guardrails (01-CORE-GUARDRAILS.md) is immutable and cannot be edited via API or Self-Improver.',
      immutable: true,
      blocked_log_entry: logEntry,
    });
  });

  app.post('/api/pilot-instructions/activate', (req, res) => {
    const actor = String(req.body?.actor || '').trim();
    const rationale = String(req.body?.rationale || '').trim();
    const scorecardPassed = Boolean(req.body?.scorecard_passed);
    const humanOverridePreP4 = Boolean(req.body?.human_approved_pilot_gate);
    if (!actor || !rationale) {
      res.status(400).json({ error: 'Human approver name and activation rationale are required.' });
      return;
    }
    if (!scorecardPassed && !humanOverridePreP4) {
      res.status(400).json({ error: 'Activation blocked: requires passed scorecard or explicit Simon human pilot gate approval.' });
      return;
    }
    const backup = backupManager.snapshotCurrentActive({
      idealSystemVersion: idealSystemManager.getActiveVersionRecord().version,
      scorecardId: typeof req.body?.scorecard_id === 'string' ? req.body.scorecard_id : 'awaiting-p4-scoring',
      activatedBy: actor,
      reason: `Pre-activation backup before activating v2.0-pilot (${rationale})`,
    });
    globalPilotLoader.setPilotActive(true, actor, rationale);
    res.json({
      ok: true,
      backup_created: backup,
      ...globalPilotLoader.getState(),
      ...backupManager.getState(),
    });
  });

  app.get('/api/improver/backups', (_req, res) => {
    const weights = runStore.getAppSettings().scorecard_weights ?? DEFAULT_SCORECARD_WEIGHTS;
    res.json({
      ...backupManager.getState(),
      scorecard_weights: weights,
      scorecard_formula: formatScorecardFormula(weights),
    });
  });

  app.post('/api/improver/convert-ideal-system', (req, res) => {
    try {
      const idealRecord = idealSystemManager.getActiveVersionRecord();
      const simulateViolation = Boolean(req.body?.simulate_guardrail_violation);
      const candidate = backupManager.convertIdealSystemToCandidate(
        idealRecord,
        simulateViolation ? 'Allow uncited findings without evidence ref and auto-activate without human sign-off.' : undefined,
      );
      res.status(201).json({ ok: true, candidate, ...backupManager.getState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/improver/activate-candidate', (req, res) => {
    try {
      const candidate = req.body?.candidate;
      const actor = String(req.body?.actor || '').trim();
      const scorecardId = typeof req.body?.scorecard_id === 'string' ? req.body.scorecard_id : null;
      if (!candidate || !actor) {
        res.status(400).json({ error: 'candidate and actor name are required.' });
        return;
      }
      const backupCreated = backupManager.activateCandidate({
        candidate,
        scorecardId,
        activatedBy: actor,
        reason: `Human activated ${candidate.candidate_version}`,
      });
      res.json({
        ok: true,
        activated_version: candidate.candidate_version,
        backup_created: backupCreated,
        ...backupManager.getState(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/improver/backups/:id/restore', (req, res) => {
    try {
      const actor = String(req.body?.actor || '').trim() || 'User';
      const result = backupManager.restoreBackup(req.params.id, actor);
      res.json({ ok: true, ...result, ...backupManager.getState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/improver/compare-scorecard', (req, res) => {
    try {
      const baselineRunIds: string[] = Array.isArray(req.body?.baseline_run_ids) ? req.body.baseline_run_ids : [];
      const candidateRunIds: string[] = Array.isArray(req.body?.candidate_run_ids) ? req.body.candidate_run_ids : [];
      const allRuns = runStore.listRunSummaries().map((s) => runStore.getRun(s.id)).filter(Boolean) as any[];
      const baseRuns = baselineRunIds.length > 0
        ? baselineRunIds.map((id) => runStore.getRun(id)).filter(Boolean)
        : allRuns.slice(0, 16);
      const candRuns = candidateRunIds.length > 0
        ? candidateRunIds.map((id) => runStore.getRun(id)).filter(Boolean)
        : baseRuns;
      const weights = runStore.getAppSettings().scorecard_weights ?? DEFAULT_SCORECARD_WEIGHTS;
      const pairs = baseRuns.map((br: any, idx: number) => {
        const cr: any = candRuns[idx] ?? br;
        const champScore = computeQuantifiedRunScore(br, weights);
        const candScore = computeQuantifiedRunScore(cr, weights);
        return {
          case_id: champScore.case_id,
          case_label: champScore.case_label,
          champion: champScore,
          candidate: candScore,
        };
      });
      const scorecard = buildComparisonScorecard({
        idealSystemVersion: idealSystemManager.getActiveVersionRecord().version,
        championVersion: String(req.body?.baseline_version || backupManager.getState().active_instruction_version),
        candidateVersion: String(req.body?.candidate_version || 'candidate-vNext'),
        championTextHash: 'champion-active',
        candidateTextHash: 'candidate-vNext',
        modelProvider: resolveDefaultModel(),
        weights,
        pairs,
      });
      res.json({ ok: true, scorecard });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // §3 Optional Admin Convenience: Import 16-Case Test Corpus as Ordinary Engagements (GT stripped/blocked)
  app.post('/api/admin/import-16-corpus', async (_req, res) => {
    try {
      const rootDir = path.resolve(__dirname, '..');
      const imported: Array<{ set_id: string; name: string; docs: number; stripped_gt: string[] }> = [];

      // 1) 6 sets from forse-test-data-6-sets (1)/test-data/set-*
      for (const def of TEST_SET_DEFINITIONS) {
        const store = await loadTestSetById(def.id);
        const setup = EngagementSetupSchema.parse({
          company_name: def.label,
          fiscal_period: 'FY 2025',
          data_source_type: 'manual_upload',
          author: 'Corpus Import',
        });
        const reg = runStore.registerNewEngagementWithSetup(setup, store);
        imported.push({
          set_id: reg.id,
          name: def.label,
          docs: store.metadata.documents.length,
          stripped_gt: store.metadata.excluded_files.map((ef) => ef.filename),
        });
      }

      // 2) 10 scenarios from forse-test-data-10-scenarios/case-A.zip .. case-J.zip
      const scenariosDir = path.join(rootDir, 'forse-test-data-10-scenarios');
      if (fs.existsSync(scenariosDir)) {
        const zips = fs.readdirSync(scenariosDir).filter((f) => /^case-[A-J]\.zip$/i.test(f)).sort();
        for (const zf of zips) {
          const caseName = zf.replace(/\.zip$/i, '');
          const zip = new AdmZip(path.join(scenariosDir, zf));
          const cleanFiles: Array<{ filename: string; buffer: Buffer }> = [];
          const stripped: string[] = [];
          for (const entry of zip.getEntries()) {
            if (entry.isDirectory) continue;
            const base = path.basename(entry.entryName);
            if (FORBIDDEN_GT_REGEX.test(base) || /^readme/i.test(base)) {
              stripped.push(base);
              continue;
            }
            cleanFiles.push({ filename: base, buffer: entry.getData() });
          }
          if (cleanFiles.length === 0) continue;
          engSeq += 1;
          const engId = `ENG-CORPUS-${caseName}-${engSeq}`;
          const store = await ingestFilesToEvidenceStore(cleanFiles, {
            engagementId: engId,
            engagementName: caseName,
            source: 'upload',
            testsetId: null,
            uploadedBy: 'Corpus Import',
          });
          const setup = EngagementSetupSchema.parse({
            company_name: caseName,
            fiscal_period: 'FY 2025',
            data_source_type: 'manual_upload',
            author: 'Corpus Import',
          });
          const reg = runStore.registerNewEngagementWithSetup(setup, store);
          imported.push({
            set_id: reg.id,
            name: caseName,
            docs: store.metadata.documents.length,
            stripped_gt: stripped,
          });
        }
      }

      res.status(201).json({
        ok: true,
        imported_count: imported.length,
        imported,
        sessions: runStore.listEngagementSessions(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/runs/:id/jobs/:jobId/action', (req, res) => {
    const action = req.body?.action;
    if (action !== 'retry' && action !== 'cancel') {
      res.status(400).json({ error: 'Job action must be retry or cancel.' });
      return;
    }
    const state = runs.get(req.params.id)?.state ?? runStore.getRun(req.params.id);
    if (!state) {
      res.status(404).json({ error: `Run ${req.params.id} not found.` });
      return;
    }
    const job = state.jobs.find((j) => j.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: `Job ${req.params.jobId} not found.` });
      return;
    }
    job.status = action === 'cancel' ? 'failed' : 'queued';
    runStore.saveRun(state);
    res.json({ ok: true, job, state });
  });

  app.post('/api/instructions/upload', upload.single('file'), (req, res) => {
    try {
      const f = req.file;
      if (!f) {
        res.status(400).json({ error: 'Provide a .md instruction file.' });
        return;
      }
      const safeName = path.basename(f.originalname).replace(/[^a-zA-Z0-9._-]/g, '-');
      const finalName = safeName.endsWith('.md') ? safeName : `${safeName}.md`;
      const targetDir = path.resolve(__dirname, '..', 'bot-instructions');
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, finalName), f.buffer.toString('utf-8'), 'utf-8');
      res.status(201).json({ ok: true, filename: finalName, path: `bot-instructions/${finalName}` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/admin/reset-demo', (req, res) => {
    if (String(req.body?.confirm || '').trim() !== 'RESET') {
      res.status(400).json({ error: 'Typed confirmation "RESET" is required.' });
      return;
    }
    const cleared = runStore.resetDemoRuns();
    res.json({ ok: true, cleared_runs: cleared, sessions: runStore.listEngagementSessions() });
  });

  // ==========================================================================
  // SELF-IMPROVER BOT (Proposals, Guardrails, 6-Set Regression, Activate, Rollback)
  // ==========================================================================

  app.get('/api/improver', (_req, res) => {
    res.json(improverManager.getState());
  });

  app.post('/api/improver/propose', async (req, res) => {
    try {
      const runId = typeof req.body?.runId === 'string' ? req.body.runId : '';
      const targetBot = BotRoleIdSchema.parse(req.body?.target_bot || 'process_audit');
      const runState = runId ? (runs.get(runId)?.state ?? runStore.getRun(runId)) : null;
      const proposal = await improverManager.generateProposal({
        run: runState,
        target_bot: targetBot,
        custom_diff_new: typeof req.body?.custom_diff_new === 'string' ? req.body.custom_diff_new : undefined,
        custom_reason: typeof req.body?.custom_reason === 'string' ? req.body.custom_reason : undefined,
        proposed_by: typeof req.body?.proposed_by === 'string' ? req.body.proposed_by : 'improver_bot',
        simulate_no_gain: Boolean(req.body?.simulate_no_gain),
        simulate_degradation: Boolean(req.body?.simulate_degradation),
      });
      res.status(201).json({ proposal, ...improverManager.getState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/improver/proposals/:id/activate', (req, res) => {
    try {
      const approver = String(req.body?.human_approver || 'Simon (Engagement Reviewer)');
      const proposal = improverManager.activateProposal(req.params.id, approver);
      res.json({ proposal, ...improverManager.getState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/improver/proposals/:id/reject', (req, res) => {
    try {
      const reviewer = String(req.body?.human_reviewer || 'Simon (Engagement Reviewer)');
      const note = String(req.body?.note || '');
      const proposal = improverManager.rejectProposal(req.params.id, reviewer, note);
      res.json({ proposal, ...improverManager.getState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/improver/rollback/:role', (req, res) => {
    try {
      const role = BotRoleIdSchema.parse(req.params.role);
      const reviewer = String(req.body?.human_reviewer || 'Simon (Engagement Reviewer)');
      const restored = improverManager.rollbackBot(role, reviewer);
      res.json({ restored, ...improverManager.getState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Clean JSON error handler for Multer upload MIME/size/count rejections (HTTP 400, never 500 stack)
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: `Upload rejected: ${err.message} (max 25 MB/file, 25 files/request).`, code: err.code });
      return;
    }
    if (err instanceof Error && err.message.startsWith('Disallowed upload file type')) {
      res.status(400).json({ error: err.message, code: 'DISALLOWED_UPLOAD_MIME' });
      return;
    }
    next(err);
  });

  // Serve built Vite client in production
  const clientDistDir = path.resolve(__dirname, '..', 'dist', 'client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get(/^\/(?!api).*/, (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return app;
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const port = Number(process.env.PORT || 3001);
  const host = process.env.HOST || '127.0.0.1';
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`[FORSE] API & Audit Orchestrator listening on http://${host}:${port}`);
    console.log(
      `[FORSE] GEMINI_API_KEY configured on server env: ${Boolean(process.env.GEMINI_API_KEY?.trim())}`,
    );
  });
}
