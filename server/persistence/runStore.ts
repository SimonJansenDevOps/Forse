import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  BatchRun,
  EngagementSetup,
  Finding,
  RegisteredSet,
  RunState,
  WorkerRole,
} from '../../shared/schemas.js';
import type { EngagementEvidenceStore } from '../ingestion/evidenceStore.js';
import {
  computeCanonicalExposureBreakdown,
  computeCanonicalRunScore,
  computeSignOffGate,
  dedupeConfirmedFindings,
  deriveCanonicalFraudRating,
} from '../../shared/p1Integrity.js';

export interface EngagementSessionRow {
  set_id: string;
  name: string;
  client: string;
  period: string;
  kind: 'builtin_testset' | 'uploaded_engagement';
  source: 'recorded_test_run' | 'client_engagement';
  last_version: number;
  versions_count: number;
  latest_run_id: string | null;
  status: 'draft' | 'running' | 'awaiting_signoff' | 'signed_off' | 'failed';
  status_label?: string;
  is_legacy_signed_with_pending?: boolean;
  verdict: string;
  findings_count: number;
  blocked_count: number;
  fraud_rating: string;
  fs_errors: number;
  tokens: number;
  cost_eur: number;
  score_label: string;
  score_num: number | null;
  score_tooltip: string;
  canonical_score?: ReturnType<typeof computeCanonicalRunScore>;
  signoff_badge?: string;
  fraud_exposure_eur?: number;
  exposure_breakdown?: string;
  signed: boolean;
  archived: boolean;
  author: string;
  last_modified: string;
  setup?: EngagementSetup;
  versions: Array<{
    version: number;
    run_id: string;
    started_at: string;
    status: string;
    verdict: string;
    findings_count: number;
    blocked_count: number;
    fraud_rating: string;
    fs_errors: number;
    tokens: number;
    cost_eur: number;
    score_label: string;
    replay_of_version?: number | null;
    ideal_system_version: string;
    instruction_set_version: string;
    signed: boolean;
  }>;
}

interface PersistedDb {
  runs: Record<string, RunState>;
  batches: Record<string, BatchRun>;
  registered_sets?: Record<string, RegisteredSet>;
  engagement_meta?: Record<string, { label?: string; setup?: EngagementSetup; archived?: boolean; deleted?: boolean }>;
  app_settings?: AppSettings;
}

const DEFAULT_APP_SETTINGS: AppSettings = {
  default_mode: 'live_gemini',
  rate_limit_pacing_ms: 150,
  max_parallel_batch: 3,
  demo_run_cap: 5,
  track_tokens_cost: true,
  show_progress_bar: true,
  display_landing_scroll_animation: false,
  use_live_warroom: true,
  inject_uncited_test: false,
  simulate_double_split: false,
  show_test_elements: false,
  test_element_flags: {
    fault_injection_toggle: true,
    fault_injection_banner: true,
    corpus_import: true,
    demo_reset: true,
    benchmark_scorecards: true,
    guardrail_test_button: true,
    provider_diagnostics: true,
  },
  retention_days: 365,
  auto_save_versions: true,
  role_overrides: {},
};

export interface RunSummaryItem {
  id: string;
  started_at: string;
  finished_at?: string;
  duration_ms: number;
  mode: RunState['mode'];
  status: RunState['status'];
  engagement_name: string;
  testset_id: string | null;
  project_key: string;
  project_version: number;
  baseline_run_id: string | null;
  rerun_focus_errors_only: boolean;
  disabled_worker_roles: WorkerRole[];
  verdict: string;
  findings_count: number;
  fs_errors: number;
  fraud_susceptibility: string;
  hallucinations_blocked: number;
  tokens: number;
  cost_eur: number;
  signed: boolean;
  batch_id?: string;
}

export interface RunDiffFindingItem {
  id: string;
  rule_id: string;
  worker_role: string;
  title: string;
  severity: string;
  amount: number;
  evidence_refs: string[];
}

export interface RunVersionDiffReport {
  project_key: string;
  engagement_name: string;
  baseline: {
    id: string;
    version: number;
    started_at: string;
    verdict: string;
    fs_errors: number;
    fraud_susceptibility: string;
    confirmed_findings: number;
    tokens: number;
    cost_eur: number;
    duration_ms: number;
  };
  current: {
    id: string;
    version: number;
    started_at: string;
    verdict: string;
    fs_errors: number;
    fraud_susceptibility: string;
    confirmed_findings: number;
    tokens: number;
    cost_eur: number;
    duration_ms: number;
    focus_errors_only: boolean;
    disabled_worker_roles: WorkerRole[];
  };
  deltas: {
    verdict_changed: boolean;
    fs_errors_delta: number;
    confirmed_findings_delta: number;
    tokens_delta: number;
    tokens_saved_pct: number;
    cost_eur_delta: number;
    duration_ms_delta: number;
  };
  resolved_findings: RunDiffFindingItem[];
  new_findings: RunDiffFindingItem[];
  persisting_findings: RunDiffFindingItem[];
  instruction_version_changes: Array<{
    role: string;
    baseline_version: string;
    current_version: string;
  }>;
  human_interventions_added: number;
  summary_narrative: string;
}

export const TOGGLEABLE_WORKER_ROLES: WorkerRole[] = [
  'process_audit',
  'je_anomaly',
  'consolidation',
  'cash_flow',
  'cash_audit',
  'low_cpi_sales',
  'low_cpi_purchases',
  'inventory_audit',
  'ma_contract',
  'fs_math_checker',
  'fs_cast_call_checker',
  'fs_outlook_analyst',
  'fraud_consideration',
  'diagram_builder',
];

export function computeProjectKey(r: Pick<RunState, 'project_key' | 'engagement' | 'brief'>): string {
  if (r.project_key) return r.project_key;
  if (r.engagement?.testset_id) return r.engagement.testset_id;
  return (r.engagement?.name || r.brief?.engagement || 'engagement')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

/**
 * Given a previous run of the same project/set, identifies which optional worker bots
 * had ZERO material findings or exceptions so "Focus Only on Previous Errors" can switch them off.
 */
export function deriveDisabledRolesForErrorsOnly(priorRun: RunState | null): WorkerRole[] {
  if (!priorRun) return [];
  const confirmedIds = new Set(priorRun.coordinator_report?.confirmed_finding_ids ?? []);
  const errorRoles = new Set<WorkerRole>();

  for (const f of priorRun.findings) {
    if (!confirmedIds.has(f.id)) continue;
    if (f.severity !== 'info' || f.amount > 0 || f.finding_type === 'fs_error') {
      errorRoles.add(f.worker_role);
    }
  }
  if ((priorRun.fs_health_report?.fs_errors_count ?? 0) > 0) {
    errorRoles.add('fs_math_checker');
    errorRoles.add('fs_cast_call_checker');
  }
  if (
    priorRun.fraud_consideration_report?.susceptibility_rating === 'HIGH_CONFIRMED_EXPOSURE' ||
    priorRun.fraud_consideration_report?.susceptibility_rating === 'HIGH_OPPORTUNITY'
  ) {
    errorRoles.add('fraud_consideration');
    errorRoles.add('process_audit');
  }
  if ((priorRun.inventory_audit_report?.exceptions_count ?? 0) > 0) {
    errorRoles.add('inventory_audit');
  }
  if ((priorRun.cash_audit_report?.unmatched_or_suspicious.length ?? 0) > 0) {
    errorRoles.add('cash_audit');
  }

  // If prior run was completely clean (0 error roles), keep core process_audit + fs_math_checker as sanity check
  if (errorRoles.size === 0) {
    errorRoles.add('process_audit');
    errorRoles.add('fs_math_checker');
  }

  // Always keep diagram_builder enabled or let user toggle it separately; disable all non-error optional workers
  return TOGGLEABLE_WORKER_ROLES.filter((r) => r !== 'diagram_builder' && !errorRoles.has(r));
}

function findingSignature(f: Finding): string {
  const ref = (f.evidence_refs[0] || '').toUpperCase();
  return `${f.rule_id}|${ref}|${Math.round(f.amount)}`;
}

function toDiffItem(f: Finding): RunDiffFindingItem {
  return {
    id: f.id,
    rule_id: f.rule_id,
    worker_role: f.worker_role,
    title: f.title,
    severity: f.severity,
    amount: f.amount,
    evidence_refs: f.evidence_refs,
  };
}

export function computeRunVersionDiff(
  current: RunState,
  baseline: RunState,
  currentVersion: number,
  baselineVersion: number,
): RunVersionDiffReport {
  const baseConfIds = new Set(baseline.coordinator_report?.confirmed_finding_ids ?? []);
  const currConfIds = new Set(current.coordinator_report?.confirmed_finding_ids ?? []);

  const baseFindings = baseline.findings.filter((f) => baseConfIds.has(f.id));
  const currFindings = current.findings.filter((f) => currConfIds.has(f.id));

  const baseMap = new Map(baseFindings.map((f) => [findingSignature(f), f]));
  const currMap = new Map(currFindings.map((f) => [findingSignature(f), f]));

  const resolved: RunDiffFindingItem[] = [];
  const persisting: RunDiffFindingItem[] = [];
  const added: RunDiffFindingItem[] = [];

  for (const [sig, f] of baseMap) {
    if (currMap.has(sig)) persisting.push(toDiffItem(currMap.get(sig)!));
    else resolved.push(toDiffItem(f));
  }
  for (const [sig, f] of currMap) {
    if (!baseMap.has(sig)) added.push(toDiffItem(f));
  }

  const baseVerByRole = new Map(baseline.assignments.map((a) => [a.role, a.instructionVersion ?? 'v1.0']));
  const instrChanges: RunVersionDiffReport['instruction_version_changes'] = [];
  for (const a of current.assignments) {
    const bv = baseVerByRole.get(a.role) ?? 'v1.0';
    const cv = a.instructionVersion ?? 'v1.0';
    if (bv !== cv) {
      instrChanges.push({ role: a.role, baseline_version: bv, current_version: cv });
    }
  }

  const baseTokens = baseline.totals.totalTokens;
  const currTokens = current.totals.totalTokens;
  const tokDelta = currTokens - baseTokens;
  const savedPct =
    baseTokens > 0 ? Math.round(((baseTokens - currTokens) / baseTokens) * 1000) / 10 : 0;

  const baseVerdict = baseline.control_assessment?.overall_verdict ?? baseline.status;
  const currVerdict = current.control_assessment?.overall_verdict ?? current.status;
  const baseFsErr = baseline.fs_health_report?.fs_errors_count ?? 0;
  const currFsErr = current.fs_health_report?.fs_errors_count ?? 0;

  const summary = `Version v${currentVersion} vs initial v${baselineVersion}: Verdict ${
    baseVerdict === currVerdict ? `unchanged (${currVerdict})` : `shifted ${baseVerdict} -> ${currVerdict}`
  }; ${resolved.length} resolved, ${added.length} new, ${persisting.length} persisting finding(s); ${
    tokDelta <= 0
      ? `saved ${Math.abs(tokDelta).toLocaleString('en-US')} tokens (${savedPct}%)`
      : `+${tokDelta.toLocaleString('en-US')} tokens`
  }${current.rerun_focus_errors_only ? ' [Focused on Previous Errors Only]' : ''}${
    (current.disabled_worker_roles?.length ?? 0) > 0
      ? ` [${current.disabled_worker_roles.length} bot(s) switched off]`
      : ''
  }.`;

  return {
    project_key: computeProjectKey(current),
    engagement_name: current.engagement?.name ?? current.brief.engagement,
    baseline: {
      id: baseline.id,
      version: baselineVersion,
      started_at: baseline.started_at,
      verdict: baseVerdict,
      fs_errors: baseFsErr,
      fraud_susceptibility: baseline.fraud_consideration_report?.susceptibility_rating ?? 'PENDING',
      confirmed_findings: baseFindings.length,
      tokens: baseTokens,
      cost_eur: baseline.totals.estimatedCostEur,
      duration_ms: baseline.duration_ms ?? 0,
    },
    current: {
      id: current.id,
      version: currentVersion,
      started_at: current.started_at,
      verdict: currVerdict,
      fs_errors: currFsErr,
      fraud_susceptibility: current.fraud_consideration_report?.susceptibility_rating ?? 'PENDING',
      confirmed_findings: currFindings.length,
      tokens: currTokens,
      cost_eur: current.totals.estimatedCostEur,
      duration_ms: current.duration_ms ?? 0,
      focus_errors_only: Boolean(current.rerun_focus_errors_only),
      disabled_worker_roles: current.disabled_worker_roles ?? [],
    },
    deltas: {
      verdict_changed: baseVerdict !== currVerdict,
      fs_errors_delta: currFsErr - baseFsErr,
      confirmed_findings_delta: currFindings.length - baseFindings.length,
      tokens_delta: tokDelta,
      tokens_saved_pct: savedPct,
      cost_eur_delta: Number((current.totals.estimatedCostEur - baseline.totals.estimatedCostEur).toFixed(6)),
      duration_ms_delta: (current.duration_ms ?? 0) - (baseline.duration_ms ?? 0),
    },
    resolved_findings: resolved,
    new_findings: added,
    persisting_findings: persisting,
    instruction_version_changes: instrChanges,
    human_interventions_added:
      (current.human_interventions?.length ?? 0) - (baseline.human_interventions?.length ?? 0),
    summary_narrative: summary,
  };
}

export class PersistentRunStore {
  private filePath: string;
  private db: PersistedDb = { runs: {}, batches: {} };

  constructor(customPath?: string) {
    this.filePath =
      customPath ||
      process.env.FORSE_STORE_PATH ||
      path.resolve(process.cwd(), 'data', 'forse-history.json');
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedDb>;
        this.db = {
          runs: parsed.runs ?? {},
          batches: parsed.batches ?? {},
        };
      }
    } catch (err) {
      console.warn('[FORSE][STORE] Failed to load history file, starting fresh:', err);
      this.db = { runs: {}, batches: {} };
    }
  }

  private flushToDisk(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.db, null, 2), 'utf8');
    } catch (err) {
      console.warn('[FORSE][STORE] Failed to flush history file:', err);
    }
  }

  public getProjectRunsChronological(projectKey: string): RunState[] {
    return Object.values(this.db.runs)
      .filter((r) => computeProjectKey(r) === projectKey)
      .sort((a, b) => a.started_at.localeCompare(b.started_at));
  }

  public getNextVersionInfo(projectKey: string): {
    version: number;
    baselineRunId: string | null;
    latestRun: RunState | null;
  } {
    const existing = this.getProjectRunsChronological(projectKey);
    if (existing.length === 0) {
      return { version: 1, baselineRunId: null, latestRun: null };
    }
    const maxVer = existing.reduce((m, r, idx) => Math.max(m, r.project_version || idx + 1), 0);
    return {
      version: Math.max(existing.length, maxVer) + 1,
      baselineRunId: existing[0].id,
      latestRun: existing[existing.length - 1],
    };
  }

  public saveRun(state: RunState): void {
    const key = computeProjectKey(state);
    state.project_key = key;
    if (!state.project_version) {
      const existing = this.getProjectRunsChronological(key);
      const existingIdx = existing.findIndex((x) => x.id === state.id);
      state.project_version = existingIdx >= 0 ? existingIdx + 1 : existing.length + 1;
      state.baseline_run_id = existing.length > 0 && existing[0].id !== state.id ? existing[0].id : null;
    }
    this.db.runs[state.id] = JSON.parse(JSON.stringify(state)) as RunState;
    this.flushToDisk();
  }

  public getRun(id: string): RunState | null {
    const raw = this.db.runs[id];
    if (!raw) return null;
    const dedupedFindings = dedupeConfirmedFindings(raw.findings ?? []);
    const survivingIds = new Set(dedupedFindings.map((f) => f.id));
    const canonicalRating = deriveCanonicalFraudRating(raw);
    const exposure = computeCanonicalExposureBreakdown(
      dedupedFindings.filter((f) =>
        raw.coordinator_report?.confirmed_finding_ids?.length
          ? raw.coordinator_report.confirmed_finding_ids.includes(f.id)
          : true,
      ),
    );
    return {
      ...raw,
      findings: dedupedFindings,
      coordinator_report: raw.coordinator_report
        ? {
            ...raw.coordinator_report,
            confirmed_finding_ids: (raw.coordinator_report.confirmed_finding_ids ?? []).filter((fid) =>
              survivingIds.has(fid),
            ),
          }
        : raw.coordinator_report,
      fraud_consideration_report: raw.fraud_consideration_report
        ? {
            ...raw.fraud_consideration_report,
            susceptibility_rating: canonicalRating as any,
          }
        : raw.fraud_consideration_report,
      final_pack: raw.final_pack
        ? {
            ...raw.final_pack,
            total_material_exposure_eur: exposure.headline_eur,
          }
        : raw.final_pack,
    };
  }

  public getDiffReport(runId: string, customBaselineId?: string): RunVersionDiffReport | null {
    const target = this.getRun(runId);
    if (!target) return null;
    const key = computeProjectKey(target);
    const chrono = this.getProjectRunsChronological(key);
    const targetIdx = chrono.findIndex((r) => r.id === runId);
    const targetVer = target.project_version || (targetIdx >= 0 ? targetIdx + 1 : 1);

    const baseline =
      (customBaselineId ? this.getRun(customBaselineId) : null) ??
      (target.baseline_run_id ? this.getRun(target.baseline_run_id) : null) ??
      chrono[0] ??
      target;
    const baseIdx = chrono.findIndex((r) => r.id === baseline.id);
    const baseVer = baseline.project_version || (baseIdx >= 0 ? baseIdx + 1 : 1);

    return computeRunVersionDiff(target, baseline, targetVer, baseVer);
  }

  public listRunSummaries(): RunSummaryItem[] {
    // Compute clean chronological v1, v2, v3... per project key even for legacy runs
    const byProject = new Map<string, RunState[]>();
    for (const r of Object.values(this.db.runs)) {
      const k = computeProjectKey(r);
      const list = byProject.get(k) ?? [];
      list.push(r);
      byProject.set(k, list);
    }
    const versionMap = new Map<string, { ver: number; baselineId: string | null }>();
    for (const [, list] of byProject) {
      list.sort((a, b) => a.started_at.localeCompare(b.started_at));
      const initialId = list[0]?.id ?? null;
      list.forEach((r, idx) => {
        versionMap.set(r.id, {
          ver: r.project_version || idx + 1,
          baselineId: idx === 0 ? null : r.baseline_run_id || initialId,
        });
      });
    }

    return Object.values(this.db.runs)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))
      .map((r) => {
        const key = computeProjectKey(r);
        const vm = versionMap.get(r.id) ?? { ver: 1, baselineId: null };
        return {
          id: r.id,
          started_at: r.started_at,
          finished_at: r.finished_at,
          duration_ms: r.duration_ms ?? 0,
          mode: r.mode,
          status: r.status,
          engagement_name: r.engagement?.name ?? r.brief.engagement,
          testset_id: r.engagement?.testset_id ?? null,
          project_key: key,
          project_version: vm.ver,
          baseline_run_id: vm.baselineId,
          rerun_focus_errors_only: Boolean(r.rerun_focus_errors_only),
          disabled_worker_roles: r.disabled_worker_roles ?? [],
          verdict: r.control_assessment?.overall_verdict ?? 'IN_PROGRESS',
          findings_count: r.coordinator_report?.confirmed_finding_ids.length ?? r.findings.length,
          fs_errors: r.fs_health_report?.fs_errors_count ?? 0,
          fraud_susceptibility: r.fraud_consideration_report?.susceptibility_rating ?? 'PENDING',
          hallucinations_blocked: r.reviews.filter((rv) => rv.verdict === 'reject' && rv.auto_rejected).length,
          tokens: r.totals.totalTokens,
          cost_eur: r.totals.estimatedCostEur,
          signed: Boolean(r.human_signoff?.signed),
          batch_id: r.batch_id,
        };
      });
  }

  public saveBatch(batch: BatchRun): void {
    this.db.batches[batch.id] = JSON.parse(JSON.stringify(batch)) as BatchRun;
    this.flushToDisk();
  }

  public getBatch(id: string): BatchRun | null {
    return this.db.batches[id] ?? null;
  }

  public listBatches(): BatchRun[] {
    return Object.values(this.db.batches).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  // ==========================================================================
  // REGISTERED UPLOADED ENGAGEMENT SETS (New Engagement = New Set; Extra Docs = Next Version)
  // ==========================================================================

  private getEngagementSnapshotsDir(): string {
    return path.join(path.dirname(this.filePath), 'engagements');
  }

  public registerUploadedEngagementSet(
    engagementName: string,
    store: EngagementEvidenceStore,
  ): RegisteredSet {
    const slug = engagementName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 44);
    const setId = `eng-${slug || 'custom'}`;
    const now = new Date().toISOString();
    if (!this.db.registered_sets) this.db.registered_sets = {};
    const existing = this.db.registered_sets[setId];
    const reg: RegisteredSet = {
      id: setId,
      label: engagementName,
      kind: 'uploaded_engagement',
      engagement_id: store.metadata.id,
      doc_count: store.metadata.documents.length,
      created_at: existing?.created_at ?? now,
      last_updated_at: now,
    };
    // Tag store.metadata.testset_id with setId so project_key & version counter (v1, v2...) bind to this set!
    store.metadata.testset_id = setId;
    this.db.registered_sets[setId] = reg;
    this.saveEngagementSnapshot(setId, store);
    this.flushToDisk();
    return reg;
  }

  public updateSetSnapshotWithExtraDocs(
    setId: string,
    store: EngagementEvidenceStore,
  ): void {
    store.metadata.testset_id = setId;
    if (!this.db.registered_sets) this.db.registered_sets = {};
    if (this.db.registered_sets[setId]) {
      this.db.registered_sets[setId].doc_count = store.metadata.documents.length;
      this.db.registered_sets[setId].last_updated_at = new Date().toISOString();
      this.db.registered_sets[setId].engagement_id = store.metadata.id;
    }
    this.saveEngagementSnapshot(setId, store);
    this.flushToDisk();
  }

  public saveEngagementSnapshot(setId: string, store: EngagementEvidenceStore): void {
    const dir = this.getEngagementSnapshotsDir();
    fs.mkdirSync(dir, { recursive: true });
    const fp = path.join(dir, `${setId.replace(/[^a-z0-9-_]/gi, '_')}.json`);
    fs.writeFileSync(fp, JSON.stringify(store), 'utf-8');
  }

  public loadEngagementSnapshot(setId: string): EngagementEvidenceStore | null {
    const fp = path.join(
      this.getEngagementSnapshotsDir(),
      `${setId.replace(/[^a-z0-9-_]/gi, '_')}.json`,
    );
    if (!fs.existsSync(fp)) return null;
    try {
      return JSON.parse(fs.readFileSync(fp, 'utf-8')) as EngagementEvidenceStore;
    } catch {
      return null;
    }
  }

  public listRegisteredUploadedSets(): RegisteredSet[] {
    return Object.values(this.db.registered_sets ?? {})
      .filter((s) => !this.db.engagement_meta?.[s.id]?.deleted)
      .sort((a, b) => b.last_updated_at.localeCompare(a.last_updated_at));
  }

  // ==========================================================================
  // APP-WIDE SETTINGS (SINGLE SOURCE OF TRUTH) + ENGAGEMENT SESSION MANAGEMENT
  // ==========================================================================

  public getAppSettings(): AppSettings {
    return {
      ...DEFAULT_APP_SETTINGS,
      ...(this.db.app_settings ?? {}),
      role_overrides: { ...(this.db.app_settings?.role_overrides ?? {}) },
    };
  }

  public saveAppSettings(patch: Partial<AppSettings>): AppSettings {
    const merged: AppSettings = {
      ...this.getAppSettings(),
      ...patch,
      role_overrides: patch.role_overrides
        ? { ...patch.role_overrides }
        : { ...(this.db.app_settings?.role_overrides ?? {}) },
    };
    this.db.app_settings = merged;
    this.flushToDisk();
    return merged;
  }

  public registerNewEngagementWithSetup(
    setup: EngagementSetup,
    store: EngagementEvidenceStore,
  ): RegisteredSet {
    const reg = this.registerUploadedEngagementSet(setup.company_name, store);
    reg.setup = { ...setup, last_modified: new Date().toISOString() };
    if (!this.db.engagement_meta) this.db.engagement_meta = {};
    this.db.engagement_meta[reg.id] = {
      label: setup.company_name,
      setup: reg.setup,
      archived: false,
      deleted: false,
    };
    this.flushToDisk();
    return reg;
  }

  public updateEngagementMeta(
    setId: string,
    patch: { label?: string; archived?: boolean; setup?: Partial<EngagementSetup> },
  ): void {
    if (!this.db.engagement_meta) this.db.engagement_meta = {};
    const cur = this.db.engagement_meta[setId] ?? {};
    const nextSetup: EngagementSetup | undefined = patch.setup
      ? {
          company_name: patch.setup.company_name ?? cur.setup?.company_name ?? patch.label ?? setId,
          entity_name: patch.setup.entity_name !== undefined ? patch.setup.entity_name : (cur.setup?.entity_name ?? null),
          industry: patch.setup.industry !== undefined ? patch.setup.industry : (cur.setup?.industry ?? null),
          country: patch.setup.country !== undefined ? patch.setup.country : (cur.setup?.country ?? null),
          reporting_framework: patch.setup.reporting_framework !== undefined ? patch.setup.reporting_framework : (cur.setup?.reporting_framework ?? null),
          currency: patch.setup.currency !== undefined ? patch.setup.currency : (cur.setup?.currency ?? null),
          fiscal_period: patch.setup.fiscal_period ?? cur.setup?.fiscal_period ?? '',
          materiality_overall: patch.setup.materiality_overall !== undefined ? patch.setup.materiality_overall : (cur.setup?.materiality_overall ?? null),
          materiality_performance: patch.setup.materiality_performance !== undefined ? patch.setup.materiality_performance : (cur.setup?.materiality_performance ?? null),
          materiality_tolerable: patch.setup.materiality_tolerable !== undefined ? patch.setup.materiality_tolerable : (cur.setup?.materiality_tolerable ?? null),
          significant_accounts: patch.setup.significant_accounts !== undefined ? patch.setup.significant_accounts : (cur.setup?.significant_accounts ?? null),
          fraud_risk_areas: patch.setup.fraud_risk_areas !== undefined ? patch.setup.fraud_risk_areas : (cur.setup?.fraud_risk_areas ?? null),
          prior_year_issues: patch.setup.prior_year_issues !== undefined ? patch.setup.prior_year_issues : (cur.setup?.prior_year_issues ?? null),
          data_source_type: patch.setup.data_source_type ?? cur.setup?.data_source_type ?? 'manual_upload',
          erp_connector_id: patch.setup.erp_connector_id !== undefined ? patch.setup.erp_connector_id : (cur.setup?.erp_connector_id ?? null),
          author: patch.setup.author ?? cur.setup?.author ?? '',
          archived: patch.archived ?? cur.archived ?? false,
          last_modified: new Date().toISOString(),
        }
      : cur.setup;

    this.db.engagement_meta[setId] = {
      ...cur,
      ...(patch.label !== undefined ? { label: patch.label } : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      ...(nextSetup ? { setup: nextSetup } : {}),
    };
    if (this.db.registered_sets?.[setId]) {
      if (patch.label) this.db.registered_sets[setId].label = patch.label;
      if (nextSetup) this.db.registered_sets[setId].setup = nextSetup;
      this.db.registered_sets[setId].last_updated_at = new Date().toISOString();
    }
    this.flushToDisk();
  }

  public deleteEngagementSet(setId: string): number {
    let removedRuns = 0;
    for (const [id, r] of Object.entries(this.db.runs)) {
      if (computeProjectKey(r) === setId) {
        delete this.db.runs[id];
        removedRuns += 1;
      }
    }
    if (this.db.registered_sets?.[setId]) {
      delete this.db.registered_sets[setId];
    }
    if (!this.db.engagement_meta) this.db.engagement_meta = {};
    this.db.engagement_meta[setId] = { ...(this.db.engagement_meta[setId] ?? {}), deleted: true };
    this.flushToDisk();
    return removedRuns;
  }

  public resetDemoRuns(): number {
    const count = Object.keys(this.db.runs).length;
    this.db.runs = {};
    this.db.batches = {};
    this.flushToDisk();
    return count;
  }

  public updateRunDecisionAction(
    runId: string,
    decisionId: string,
    action: {
      status: 'pending' | 'approved' | 'rejected' | 'escalated' | 'acknowledged';
      owner: string;
      notes: string;
    },
  ): RunState | null {
    const saved = this.db.runs[runId];
    if (!saved) return null;
    const dec = saved.decisions.find((d) => d.id === decisionId);
    if (!dec) return null;
    dec.human_action = {
      status: action.status,
      owner: action.owner,
      notes: action.notes,
      timestamp: new Date().toISOString(),
    };
    this.flushToDisk();
    return saved;
  }

  public getEngagementSetup(setId: string): EngagementSetup | undefined {
    return this.db.engagement_meta?.[setId]?.setup ?? this.db.registered_sets?.[setId]?.setup;
  }

  public decideFieldProposal(
    runId: string,
    fieldKey: string,
    input: {
      decision: 'approve_proposal' | 'keep_initial' | 'edit_value';
      edited_value?: string;
      owner: string;
      rationale: string;
    },
  ): RunState | null {
    const saved = this.db.runs[runId];
    if (!saved) return null;
    const proposals = saved.leader_field_proposals ?? [];
    const prop = proposals.find((p) => p.field === fieldKey);
    if (!prop) return null;
    const now = new Date().toISOString();
    const oldVal = prop.initial_value;
    let newVal = prop.proposed_value;
    let source: 'human' | 'human_approved_leader' = 'human_approved_leader';
    if (input.decision === 'keep_initial') {
      prop.status = 'kept_initial';
      newVal = prop.initial_value ?? 'Not set';
      source = 'human';
    } else if (input.decision === 'edit_value') {
      prop.status = 'human_edited';
      newVal = input.edited_value?.trim() || prop.proposed_value;
      source = 'human';
    } else {
      prop.status = 'approved';
      newVal = prop.proposed_value;
      source = 'human_approved_leader';
    }
    prop.final_value = newVal;
    prop.decided_by = input.owner;
    prop.decided_at = now;
    prop.human_rationale = input.rationale;
    if (!saved.field_change_log) saved.field_change_log = [];
    saved.field_change_log.push({
      field: prop.field,
      old_value: oldVal,
      new_value: newVal,
      source,
      actor: input.owner,
      timestamp: now,
      reason: input.rationale || prop.reason,
      evidence_refs: prop.evidence_refs,
    });
    if (prop.field === 'materiality_overall') {
      const parsedNum = Number(String(newVal).replace(/[^0-9.]/g, ''));
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        saved.brief.materiality = parsedNum;
      }
    }
    this.flushToDisk();
    return saved;
  }

  public overrideTypology(
    runId: string,
    input: {
      typology: string;
      owner: string;
      rationale: string;
    },
  ): RunState | null {
    const saved = this.db.runs[runId];
    if (!saved || !saved.typology_assessment) return null;
    const now = new Date().toISOString();
    const oldTyp = saved.typology_assessment.human_override?.typology ?? saved.typology_assessment.typology;
    saved.typology_assessment.human_override = {
      typology: input.typology,
      overridden_by: input.owner,
      rationale: input.rationale,
      timestamp: now,
    };
    if (!saved.field_change_log) saved.field_change_log = [];
    saved.field_change_log.push({
      field: 'typology',
      old_value: oldTyp,
      new_value: input.typology,
      source: 'human',
      actor: input.owner,
      timestamp: now,
      reason: input.rationale,
      evidence_refs: saved.typology_assessment.evidence_signals,
    });
    this.flushToDisk();
    return saved;
  }

  public listEngagementSessions(): EngagementSessionRow[] {
    const byProject = new Map<string, RunState[]>();
    for (const r of Object.values(this.db.runs)) {
      const k = computeProjectKey(r);
      if (this.db.engagement_meta?.[k]?.deleted) continue;
      const list = byProject.get(k) ?? [];
      list.push(r);
      byProject.set(k, list);
    }

    const allKeys = new Set<string>(byProject.keys());
    for (const reg of this.listRegisteredUploadedSets()) {
      allKeys.add(reg.id);
    }

    const rows: EngagementSessionRow[] = [];
    for (const key of allKeys) {
      const meta = this.db.engagement_meta?.[key];
      if (meta?.deleted) continue;
      const reg = this.db.registered_sets?.[key];
      const runs = (byProject.get(key) ?? []).sort((a, b) => a.started_at.localeCompare(b.started_at));
      const latest = runs.length > 0 ? runs[runs.length - 1] : null;
      const setup = meta?.setup ?? reg?.setup;

      const status: EngagementSessionRow['status'] = !latest
        ? 'draft'
        : latest.human_signoff?.signed
          ? 'signed_off'
          : latest.status === 'running' || latest.status === 'paused'
            ? 'running'
            : latest.status === 'failed'
              ? 'failed'
              : 'awaiting_signoff';

      const canonicalScore = computeCanonicalRunScore(latest);
      const signOffGate = computeSignOffGate(latest);
      const latestConfirmedIds = new Set(latest?.coordinator_report?.confirmed_finding_ids ?? []);
      const latestConfirmed = dedupeConfirmedFindings(
        (latest?.findings ?? []).filter((f) => latestConfirmedIds.has(f.id)),
      );
      const exposureBreakdown = computeCanonicalExposureBreakdown(latestConfirmed);
      const fraudExposureEur = exposureBreakdown.headline_eur;
      const canonicalFraudRating = deriveCanonicalFraudRating(latest);

      const versions = runs.map((r, idx) => {
        const vScore = computeCanonicalRunScore(r);
        const vConfIds = new Set(r.coordinator_report?.confirmed_finding_ids ?? []);
        const vConfirmed = dedupeConfirmedFindings(r.findings.filter((f) => vConfIds.has(f.id)));
        const prevSame = runs
          .slice(0, idx)
          .find(
            (pr) =>
              pr.mode === 'recorded_fallback' &&
              r.mode === 'recorded_fallback' &&
              pr.totals.totalTokens === r.totals.totalTokens &&
              pr.totals.totalTokens > 0,
          );
        const prevSameIdx = prevSame ? runs.indexOf(prevSame) : -1;
        return {
          version: r.project_version || idx + 1,
          run_id: r.id,
          started_at: r.started_at,
          status: r.human_signoff?.signed ? 'signed_off' : r.status,
          verdict: r.control_assessment?.overall_verdict ?? r.status.toUpperCase(),
          findings_count: vConfirmed.length,
          blocked_count: r.reviews.filter((rv) => rv.verdict === 'reject' && rv.auto_rejected).length,
          fraud_rating: deriveCanonicalFraudRating(r),
          fs_errors: r.fs_health_report?.fs_errors_count ?? 0,
          tokens: r.totals.totalTokens,
          cost_eur: r.totals.estimatedCostEur,
          score_label: vScore.label,
          replay_of_version: prevSameIdx >= 0 ? (prevSame!.project_version || prevSameIdx + 1) : null,
          ideal_system_version: r.ideal_system_version ?? 'v1',
          instruction_set_version: r.instruction_set_version ?? 'v1.0',
          signed: Boolean(r.human_signoff?.signed),
        };
      });

      const kind = reg?.kind ?? (key.startsWith('eng-') ? 'uploaded_engagement' : 'builtin_testset');
      rows.push({
        set_id: key,
        name: meta?.label ?? reg?.label ?? latest?.engagement?.name ?? latest?.brief?.engagement ?? key,
        client: setup?.entity_name ?? setup?.company_name ?? latest?.brief?.client_synthetic ?? reg?.label ?? key,
        period: setup?.fiscal_period || latest?.brief?.period || '—',
        kind,
        source: kind === 'builtin_testset' ? 'recorded_test_run' : 'client_engagement',
        last_version: versions.length > 0 ? versions[versions.length - 1].version : 0,
        versions_count: versions.length,
        latest_run_id: latest?.id ?? null,
        status,
        status_label: signOffGate.isLegacySignedWithPending
          ? signOffGate.badgeLabel
          : status.replace(/_/g, ' '),
        is_legacy_signed_with_pending: signOffGate.isLegacySignedWithPending,
        verdict: latest?.control_assessment?.overall_verdict ?? (latest ? latest.status.toUpperCase() : '—'),
        findings_count: latestConfirmed.length,
        blocked_count: latest?.reviews.filter((rv) => rv.verdict === 'reject' && rv.auto_rejected).length ?? 0,
        fraud_rating: canonicalFraudRating,
        fs_errors: latest?.fs_health_report?.fs_errors_count ?? 0,
        tokens: latest?.totals.totalTokens ?? 0,
        cost_eur: latest?.totals.estimatedCostEur ?? 0,
        score_label: canonicalScore.label,
        score_num: canonicalScore.score_pct,
        score_tooltip: canonicalScore.tooltip,
        canonical_score: canonicalScore,
        signoff_badge: signOffGate.badgeLabel,
        fraud_exposure_eur: fraudExposureEur,
        exposure_breakdown: exposureBreakdown.breakdown_label,
        signed: Boolean(latest?.human_signoff?.signed),
        archived: Boolean(meta?.archived),
        author: setup?.author || latest?.human_signoff?.auditor_name || '—',
        last_modified: latest?.finished_at ?? latest?.started_at ?? reg?.last_updated_at ?? new Date().toISOString(),
        setup,
        versions: versions.reverse(),
      });
    }

    return rows.sort((a, b) => b.last_modified.localeCompare(a.last_modified));
  }
}
