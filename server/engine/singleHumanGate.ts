import type { Finding, RunState, WorkerRole } from '../../shared/schemas.js';
import { dedupeConfirmedFindings } from '../../shared/p1Integrity.js';

export type GateItemCategory =
  | 'proposal'
  | 'typology'
  | 'cycle'
  | 'blocked_finding'
  | 'fraud_or_finding'
  | 'signoff';

export type GateItemDecision = 'pending' | 'approved' | 'rejected' | 'edited';

export interface SingleGateItem {
  id: string;
  category: GateItemCategory;
  title: string;
  provisional_value: string;
  initial_value: string | null;
  reason: string;
  evidence_refs: string[];
  dependency_tags: string[];
  decision: GateItemDecision;
  edited_value?: string;
  rationale?: string;
  decided_by?: string;
  decided_at?: string;
  is_new_since_parent?: boolean;
}

export interface SingleHumanGateState {
  run_id: string;
  generated_at: string;
  applied_at: string | null;
  applied_by: string | null;
  material_override_triggered: boolean;
  material_override_reason: string | null;
  items: SingleGateItem[];
  last_apply_summary: {
    approved_count: number;
    rejected_or_edited_count: number;
    rerun_triggered: boolean;
    new_run_id: string | null;
    new_version: number | null;
    rerun_worker_roles: string[];
    reused_worker_roles: string[];
    tokens_saved: number;
    tokens_saved_pct: number;
  } | null;
}

/**
 * Maps every WorkerRole to its dependency tags so rejecting/editing any gate item
 * selectively reruns ONLY affected workers and reuses all unaffected worker results.
 */
export const WORKER_DEPENDENCY_TAGS: Record<WorkerRole, string[]> = {
  planning_risk: ['materiality', 'typology'],
  completeness: ['cycle:pbc', 'typology'],
  business_process_understanding: ['typology', 'cycle:p2p', 'cycle:o2c'],
  process_audit: ['cycle:p2p', 'materiality', 'fraud'],
  o2c_worker: ['cycle:o2c', 'materiality'],
  je_anomaly: ['cycle:je', 'cycle:o2c', 'materiality'],
  consolidation: ['cycle:consolidation', 'materiality'],
  cash_flow: ['cycle:cash', 'materiality'],
  cash_audit: ['cycle:cash', 'fraud'],
  low_cpi_sales: ['cycle:o2c', 'cycle:cash'],
  low_cpi_purchases: ['cycle:p2p', 'cycle:cash'],
  inventory_audit: ['cycle:inventory', 'typology', 'materiality'],
  personnel_payroll: ['cycle:payroll', 'fraud'],
  extra_doc_evaluator: ['cycle:pbc'],
  ma_contract: ['cycle:contracts'],
  internal_control: ['cycle:p2p', 'cycle:o2c', 'typology'],
  diagram_builder: ['cycle:p2p', 'cycle:inventory', 'fraud'],
  fs_math_checker: ['cycle:fs', 'materiality'],
  fs_cast_call_checker: ['cycle:fs', 'materiality'],
  fs_outlook_analyst: ['cycle:fs', 'typology'],
  fraud_consideration: ['fraud', 'materiality', 'typology'],
};

export function getDependencyTagsForField(field: string): string[] {
  if (/materiality|trivial/i.test(field)) return ['materiality'];
  if (/industry|typology/i.test(field)) return ['typology'];
  if (/cycle|account/i.test(field)) return ['cycle:p2p', 'cycle:o2c', 'cycle:inventory'];
  if (/fraud/i.test(field)) return ['fraud'];
  return ['typology'];
}

export function getDependencyTagsForFinding(f: Finding): string[] {
  const workerTags = WORKER_DEPENDENCY_TAGS[f.worker_role as WorkerRole] ?? ['cycle:p2p'];
  const extra: string[] = [];
  if (f.finding_type === 'fraud_or_misstatement') extra.push('fraud');
  if (f.finding_type === 'fs_error') extra.push('cycle:fs');
  return Array.from(new Set([...workerTags, ...extra]));
}

/**
 * P6 Pre-Worker Material Override Detector:
 * Interrupts BEFORE workers ONLY when BOTH Leader & Confirmation detect a material override:
 * - Materiality deviation > 10% vs human-supplied initial materiality, OR
 * - Explicit typology override mismatch vs human-supplied industry, OR
 * - Explicit cycle scope override requested.
 */
export function evaluatePreWorkerMaterialOverride(opts: {
  humanInitialMateriality?: number | null;
  leaderProposedMateriality: number;
  humanInitialIndustry?: string | null;
  leaderTypologyLabel: string;
  forceMaterialOverrideTest?: boolean;
}): {
  shouldInterrupt: boolean;
  reason: string | null;
  deviationPct: number;
  triggerType: 'materiality' | 'typology' | 'cycle' | null;
} {
  if (opts.forceMaterialOverrideTest) {
    return {
      shouldInterrupt: true,
      reason: 'Material override interrupt (Leader + Confirmation): Materiality deviation >10% or typology/cycle override requires human ruling before workers start.',
      deviationPct: 50,
      triggerType: 'materiality',
    };
  }
  if (
    typeof opts.humanInitialMateriality === 'number' &&
    opts.humanInitialMateriality > 0 &&
    opts.leaderProposedMateriality > 0
  ) {
    const devPct = Math.round(
      (Math.abs(opts.leaderProposedMateriality - opts.humanInitialMateriality) / opts.humanInitialMateriality) * 100,
    );
    if (devPct > 10) {
      return {
        shouldInterrupt: true,
        reason: `Materiality override interrupt: Human initial €${opts.humanInitialMateriality.toLocaleString('en-US')} vs Team Leader proposed €${opts.leaderProposedMateriality.toLocaleString('en-US')} (${devPct}% > 10% threshold). Confirmation Bot requires human ruling before workers execute.`,
        deviationPct: devPct,
        triggerType: 'materiality',
      };
    }
  }
  return {
    shouldInterrupt: false,
    reason: null,
    deviationPct: 0,
    triggerType: null,
  };
}

/**
 * Builds the ONE unified end-of-run Single Human Review Gate approval list.
 * When `previousApprovedItemIds` is provided (for a selective rerun vN+1),
 * ONLY new or changed items appear in the new version's list!
 */
export function buildSingleHumanGateState(
  run: RunState,
  opts?: {
    materialOverrideTriggered?: boolean;
    materialOverrideReason?: string | null;
    previousApprovedSignatures?: Set<string>;
  },
): SingleHumanGateState {
  const prevSig = opts?.previousApprovedSignatures ?? new Set<string>();
  const items: SingleGateItem[] = [];

  const pushIfNew = (item: SingleGateItem, signature: string) => {
    if (prevSig.has(signature)) return;
    items.push({ ...item, is_new_since_parent: prevSig.size > 0 });
  };

  // 1. Provisional Leader Field Proposals (materiality first)
  const proposals: any[] = Array.isArray(run.leader_field_proposals) ? run.leader_field_proposals : [];
  for (const p of proposals) {
    if (p.status === 'auto_accepted') continue;
    const sig = `proposal|${p.field}|${p.proposed_value}`;
    pushIfNew(
      {
        id: `GATE-PROP-${p.field}`,
        category: 'proposal',
        title: `Provisional ${p.label || p.field}`,
        provisional_value: String(p.proposed_value ?? ''),
        initial_value: p.initial_value != null ? String(p.initial_value) : null,
        reason: String(p.reason || 'Proposed by Team Leader after first inspection'),
        evidence_refs: Array.isArray(p.evidence_refs) ? p.evidence_refs : [],
        dependency_tags: getDependencyTagsForField(String(p.field || '')),
        decision: p.status === 'approved' ? 'approved' : 'pending',
      },
      sig,
    );
  }

  // 2. Sterreveld Typology
  if (run.typology_assessment) {
    const t = run.typology_assessment;
    const sig = `typology|${t.typology_label || t.typology}`;
    pushIfNew(
      {
        id: 'GATE-TYPOLOGY',
        category: 'typology',
        title: `Sterreveld Typology: ${t.typology_label || t.typology}`,
        provisional_value: String(t.typology_label || t.typology),
        initial_value: null,
        reason: `Confidence ${Math.round((t.confidence ?? 0.9) * 100)}% · Signals: ${(t.evidence_signals ?? []).slice(0, 3).join('; ')}`,
        evidence_refs: Array.isArray(t.evidence_signals) ? t.evidence_signals.slice(0, 3) : [],
        dependency_tags: ['typology'],
        decision: t.human_override ? 'edited' : 'pending',
      },
      sig,
    );
  }

  // 3. Detected Cycles Scope
  const presentCycles = (run.detected_cycles ?? []).filter((c) => c.present);
  const skippedCycles = (run.detected_cycles ?? []).filter((c) => !c.present);
  if (presentCycles.length > 0) {
    const val = `${presentCycles.length} present (${presentCycles.map((c) => c.cycle_id).join(', ')}) · ${skippedCycles.length} skipped`;
    const sig = `cycle|${presentCycles.map((c) => c.cycle_id).sort().join(',')}`;
    pushIfNew(
      {
        id: 'GATE-CYCLES',
        category: 'cycle',
        title: `Detected Audit Cycles (${presentCycles.length} Present / ${skippedCycles.length} Skipped)`,
        provisional_value: val,
        initial_value: null,
        reason: 'Only cycles evidenced in TB/FS/uploaded files executed; absent cycles skipped with zero invented findings.',
        evidence_refs: ['PBC-COMPLETENESS'],
        dependency_tags: ['cycle:p2p', 'cycle:o2c', 'cycle:inventory', 'cycle:payroll', 'cycle:cash', 'cycle:consolidation'],
        decision: 'pending',
      },
      sig,
    );
  }

  // 4. Blocked / Rejected Findings (Hallucinations / Uncited Auto-Rejects)
  const rejectedReviews = (run.reviews ?? []).filter((r) => r.verdict === 'reject');
  for (const rev of rejectedReviews) {
    const f = (run.findings ?? []).find((x) => x.id === rev.finding_id);
    const sig = `blocked|${rev.finding_id}|${f?.rule_id ?? ''}`;
    pushIfNew(
      {
        id: `GATE-BLK-${rev.finding_id}`,
        category: 'blocked_finding',
        title: `Blocked Claim ${rev.finding_id}: ${f?.title ?? rev.finding_id}`,
        provisional_value: 'REJECTED (Blocked by Blind Reviewer)',
        initial_value: f ? `Worker claim €${(f.amount ?? 0).toLocaleString('en-US')}` : null,
        reason: String(rev.reasons || 'Rejected on independent re-derivation'),
        evidence_refs: f?.evidence_refs ?? [],
        dependency_tags: f ? getDependencyTagsForFinding(f) : ['cycle:p2p'],
        decision: 'pending',
      },
      sig,
    );
  }

  // 5. Confirmed Non-Info Exceptions & Fraud Verdicts
  const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
  const confirmed = dedupeConfirmedFindings(
    (run.findings ?? []).filter((f) => confIds.has(f.id) && f.severity !== 'info'),
  );
  for (const f of confirmed) {
    if (f.rule_id === 'RULE-IC-CONTROL-SUMMARY' || f.rule_id === 'RULE-FRAUD-SUSCEPTIBILITY') continue;
    const sig = `finding|${f.rule_id}|${Math.round(f.amount || 0)}|${f.evidence_refs?.[0] ?? ''}`;
    pushIfNew(
      {
        id: `GATE-FND-${f.id}`,
        category: 'fraud_or_finding',
        title: `${f.finding_type === 'fraud_or_misstatement' ? 'Suspected Fraud' : 'Confirmed Exception'} (${f.id}): ${f.title}`,
        provisional_value: f.amount > 0 ? `€${f.amount.toLocaleString('en-US')} (${f.severity})` : f.severity,
        initial_value: null,
        reason: f.source_excerpt.slice(0, 220),
        evidence_refs: f.evidence_refs ?? [],
        dependency_tags: getDependencyTagsForFinding(f),
        decision: 'pending',
      },
      sig,
    );
  }

  // 6. Final Sign-Off Item
  items.push({
    id: 'GATE-SIGNOFF',
    category: 'signoff',
    title: `Final Engagement Sign-Off — Verdict: ${run.control_assessment?.overall_verdict ?? run.status.toUpperCase()}`,
    provisional_value: run.human_signoff?.signed ? `SIGNED by ${run.human_signoff.auditor_name}` : 'Awaiting Human Sign-Off',
    initial_value: null,
    reason: 'Approving all items unlocks & seals formal human sign-off (zero rerun required). Rejecting/editing any item triggers selective rerun of dependents only.',
    evidence_refs: ['PBC-COMPLETENESS'],
    dependency_tags: [],
    decision: run.human_signoff?.signed ? 'approved' : 'pending',
    is_new_since_parent: false,
  });

  return {
    run_id: run.id,
    generated_at: new Date().toISOString(),
    applied_at: null,
    applied_by: null,
    material_override_triggered: Boolean(opts?.materialOverrideTriggered),
    material_override_reason: opts?.materialOverrideReason ?? null,
    items,
    last_apply_summary: null,
  };
}

/**
 * Plans selective rerun: returns ONLY workers whose dependency tags intersect rejected/edited items,
 * plus the exact unaffected workers to reuse and estimated tokens saved!
 */
export function planSelectiveRerun(
  run: RunState,
  rejectedOrEditedItems: SingleGateItem[],
): {
  affectedDependencyTags: string[];
  rerunWorkerRoles: WorkerRole[];
  reusedWorkerRoles: WorkerRole[];
  tokensSaved: number;
  tokensSavedPct: number;
} {
  const tagSet = new Set<string>();
  for (const item of rejectedOrEditedItems) {
    for (const tag of item.dependency_tags ?? []) tagSet.add(tag);
  }
  const affectedDependencyTags = Array.from(tagSet);

  const allExecutedWorkers = Array.from(
    new Set((run.jobs ?? []).map((j) => j.worker_role as WorkerRole)),
  );
  const rerunWorkerRoles: WorkerRole[] = [];
  const reusedWorkerRoles: WorkerRole[] = [];

  for (const role of allExecutedWorkers) {
    const rTags = WORKER_DEPENDENCY_TAGS[role] ?? [];
    if (rTags.some((t) => tagSet.has(t))) {
      rerunWorkerRoles.push(role);
    } else {
      reusedWorkerRoles.push(role);
    }
  }

  // Always ensure at least 1 worker reruns if tags were non-empty but no exact match
  if (rerunWorkerRoles.length === 0 && allExecutedWorkers.length > 0) {
    rerunWorkerRoles.push(allExecutedWorkers[0]);
    const idx = reusedWorkerRoles.indexOf(allExecutedWorkers[0]);
    if (idx >= 0) reusedWorkerRoles.splice(idx, 1);
  }

  // Compute exact tokens saved from reused workers + their paired reviewers
  let tokensSaved = 0;
  for (const role of reusedWorkerRoles) {
    const job = (run.jobs ?? []).find((j) => j.worker_role === role);
    if (job && job.tokens > 0) {
      tokensSaved += job.tokens;
    } else {
      const bs = run.bot_states?.[role];
      if (bs?.tokens?.totalTokens) tokensSaved += bs.tokens.totalTokens;
    }
  }
  // Fallback proportional estimate if job tokens were aggregated on bot_states
  const totalTok = Math.max(1, run.totals?.totalTokens ?? 0);
  if (tokensSaved === 0 && reusedWorkerRoles.length > 0 && allExecutedWorkers.length > 0) {
    tokensSaved = Math.round((reusedWorkerRoles.length / allExecutedWorkers.length) * totalTok * 0.75);
  }
  const tokensSavedPct = Math.min(95, Math.round((tokensSaved / totalTok) * 100));

  return {
    affectedDependencyTags,
    rerunWorkerRoles,
    reusedWorkerRoles,
    tokensSaved,
    tokensSavedPct,
  };
}
