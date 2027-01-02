import type { ExposureType, Finding, RunState } from './schemas.js';
import { buildSingleHumanGateState, type SingleGateItem } from './singleHumanGate.js';

// ============================================================================
// P1.1 — SINGLE SCORE SOURCE OF TRUTH
// ============================================================================
export interface CanonicalRunScore {
  score_pct: number | null;
  caught: number | null;
  total_expected: number | null;
  scored_at: string | null;
  scoring_source: 'ground-truth' | 'pairs-verified' | 'unscored';
  unscored_reason: string | null;
  is_failed: boolean;
  label: string;
  tooltip: string;
}

export function computeCanonicalRunScore(run: RunState | null | undefined): CanonicalRunScore {
  if (!run) {
    return {
      score_pct: null,
      caught: null,
      total_expected: null,
      scored_at: null,
      scoring_source: 'unscored',
      unscored_reason: 'no run executed yet',
      is_failed: false,
      label: 'UNSCORED — no run executed yet',
      tooltip: 'UNSCORED — no run executed yet',
    };
  }

  if (run.status === 'failed') {
    const sr = run.score_report;
    if (sr && sr.planted_total > 0) {
      const pct = Math.round((sr.planted_caught / sr.planted_total) * 100);
      return {
        score_pct: pct,
        caught: sr.planted_caught,
        total_expected: sr.planted_total,
        scored_at: run.finished_at ?? run.started_at,
        scoring_source: 'ground-truth',
        unscored_reason: 'run failed before completion (partial score only)',
        is_failed: true,
        label: `FAILED (partial ${pct}% · ${sr.planted_caught}/${sr.planted_total})`,
        tooltip: `Run failed before completion — partial ground-truth score ${sr.planted_caught}/${sr.planted_total}`,
      };
    }
    return {
      score_pct: null,
      caught: null,
      total_expected: null,
      scored_at: null,
      scoring_source: 'unscored',
      unscored_reason: 'run failed before scoring',
      is_failed: true,
      label: 'FAILED — run failed before scoring',
      tooltip: 'FAILED — run failed before scoring',
    };
  }

  const KNOWN_GT_SETS = new Set([
    'set-1',
    'set-2',
    'set-3',
    'set-4',
    'set-5',
    'set-6-hidden-iban-fraud',
  ]);
  const keyForGt = String(run.project_key ?? run.engagement?.testset_id ?? '').trim();
  const isBlindEngagement = keyForGt.length > 0 && !KNOWN_GT_SETS.has(keyForGt);

  const sr = run.score_report;
  if (!sr || isBlindEngagement) {
    const reason = run.batch_id
      ? 'blind batch run awaiting post-batch scoring'
      : 'expected sheet not imported (blind case)';
    return {
      score_pct: null,
      caught: null,
      total_expected: null,
      scored_at: null,
      scoring_source: 'unscored',
      unscored_reason: reason,
      is_failed: false,
      label: `UNSCORED — ${reason}`,
      tooltip: `UNSCORED — ${reason} (ground truth never enters app; score externally or via Benchmark Scorecards)`,
    };
  }

  if (sr.planted_total === 0) {
    const pct = sr.false_alarms === 0 && sr.verdict_match ? 100 : Math.max(0, 100 - sr.false_alarms * 20);
    return {
      score_pct: pct,
      caught: 0,
      total_expected: 0,
      scored_at: run.finished_at ?? run.started_at,
      scoring_source: 'ground-truth',
      unscored_reason: null,
      is_failed: false,
      label: sr.false_alarms === 0 && sr.verdict_match ? '100% (CLEAN · 0 FP)' : `${pct}% (FP:${sr.false_alarms})`,
      tooltip: `Ground-truth benchmark score: expected 0 planted errors, verdict match=${sr.verdict_match}, false alarms=${sr.false_alarms}`,
    };
  }

  const pct = Math.round((sr.planted_caught / sr.planted_total) * 100);
  return {
    score_pct: pct,
    caught: sr.planted_caught,
    total_expected: sr.planted_total,
    scored_at: run.finished_at ?? run.started_at,
    scoring_source: 'ground-truth',
    unscored_reason: null,
    is_failed: false,
    label: `${pct}% (${sr.planted_caught}/${sr.planted_total} expected)`,
    tooltip: `Ground-truth benchmark score: ${sr.planted_caught}/${sr.planted_total} expected items caught, ${sr.false_alarms} false alarms`,
  };
}

// ============================================================================
// P1.2 — SIGN-OFF INTEGRITY GATE
// ============================================================================
export interface SignOffGateStatus {
  pendingProposals: number;
  pendingDecisions: number;
  totalPending: number;
  canSignOff: boolean;
  isSigned: boolean;
  isLegacySignedWithPending: boolean;
  badgeLabel: string;
  blockReason: string | null;
  pendingItemsSummary: string[];
}

export function computeSignOffGate(run: RunState | null | undefined): SignOffGateStatus {
  if (!run) {
    return {
      pendingProposals: 0,
      pendingDecisions: 0,
      totalPending: 0,
      canSignOff: false,
      isSigned: false,
      isLegacySignedWithPending: false,
      badgeLabel: 'SIGN-OFF: NO RUN',
      blockReason: 'Run an engagement before signing off.',
      pendingItemsSummary: [],
    };
  }

  // Single source of truth: derive ALL gate items from single_human_gate (or canonical builder for historical runs)
  const gateItems: SingleGateItem[] =
    Array.isArray(run.single_human_gate?.items) && run.single_human_gate.items.length > 0
      ? run.single_human_gate.items
      : buildSingleHumanGateState(run).items;

  const pendingAll = gateItems.filter((i) => i.decision === 'pending');
  const pendingNonSignOff = pendingAll.filter((i) => i.category !== 'signoff');
  const pendingProposals = pendingAll.filter((i) => i.category === 'proposal').length;
  const pendingDecisions = pendingAll.length - pendingProposals;
  const totalPending = pendingAll.length;
  const pendingItemsSummary = pendingAll.map((i) => `[${i.category.toUpperCase()}] ${i.title}`);

  const signed = Boolean(run.human_signoff?.signed);
  if (signed && pendingNonSignOff.length > 0) {
    return {
      pendingProposals,
      pendingDecisions,
      totalPending: pendingNonSignOff.length,
      canSignOff: false,
      isSigned: true,
      isLegacySignedWithPending: true,
      badgeLabel: `SIGNED (LEGACY) — ${pendingNonSignOff.length} pending`,
      blockReason: `Legacy sign-off recorded before gate enforcement: ${pendingNonSignOff.length} single-gate item(s) still pending.`,
      pendingItemsSummary: pendingNonSignOff.map((i) => `[${i.category.toUpperCase()}] ${i.title}`),
    };
  }

  if (signed) {
    const dt = run.human_signoff?.timestamp ? run.human_signoff.timestamp.slice(0, 10) : '';
    const by = run.human_signoff?.auditor_name || 'Reviewer';
    return {
      pendingProposals: 0,
      pendingDecisions: 0,
      totalPending: 0,
      canSignOff: false,
      isSigned: true,
      isLegacySignedWithPending: false,
      badgeLabel: `SIGNED ${dt} by ${by}`,
      blockReason: null,
      pendingItemsSummary: [],
    };
  }

  if (pendingNonSignOff.length > 0) {
    const reason = `Sign-off blocked: ${totalPending} gate item(s) pending (${pendingProposals} proposals + ${pendingDecisions} other gate items)`;
    return {
      pendingProposals,
      pendingDecisions,
      totalPending,
      canSignOff: false,
      isSigned: false,
      isLegacySignedWithPending: false,
      badgeLabel: `SIGN-OFF: BLOCKED (${totalPending} pending)`,
      blockReason: reason,
      pendingItemsSummary,
    };
  }

  return {
    pendingProposals: 0,
    pendingDecisions: 0,
    totalPending: 0,
    canSignOff: run.status === 'awaiting_human_signoff' || run.status === 'completed',
    isSigned: false,
    isLegacySignedWithPending: false,
    badgeLabel: 'SIGN-OFF: READY',
    blockReason: null,
    pendingItemsSummary: [],
  };
}

// ============================================================================
// P1.5 — FRAUD AMOUNT SINGLE-COUNT (DEDUPLICATED BY FRAUD GROUP / PRIMARY REF)
// ============================================================================
export function deriveFraudGroupId(f: Finding): string {
  const primaryTxRef = (f.evidence_refs ?? []).find((r) => /^(?:AP|JE|INV|EXP|BANK|CHG|E|SHP|PR|IC)-\d+/i.test(r));
  if (primaryTxRef) return `GRP-${primaryTxRef.toUpperCase()}-${Math.round(f.amount)}`;
  return `GRP-${f.rule_id}-${Math.round(f.amount)}`;
}

/**
 * Deduplicate confirmed findings by (rule_id + primary source ref + rounded amount).
 * Merges duplicate entries (e.g. duplicate IC-001 rows) without losing evidence citations.
 */
export function dedupeConfirmedFindings(findings: Finding[]): Finding[] {
  const map = new Map<string, Finding>();
  for (const f of findings) {
    const primaryRef = (f.evidence_refs?.[0] ?? '').trim().toUpperCase();
    const key = `${f.rule_id}|${primaryRef}|${Math.round(f.amount || 0)}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...f, evidence_refs: Array.from(new Set(f.evidence_refs ?? [])) });
    } else {
      existing.evidence_refs = Array.from(new Set([...(existing.evidence_refs ?? []), ...(f.evidence_refs ?? [])]));
    }
  }
  return Array.from(map.values());
}

/**
 * v1.11.0 Single-Source Verdict & Fraud Rating (Procedural Fix — ROOT-CAUSE-AJ-2027-01-02):
 * - FS errors => NEVER CLEAN (returns FS_MISSTATEMENT_EXCEPTION / ELEVATED_FS_MISSTATEMENT).
 * - TRUE_FRAUD ONLY for proven diversion (ghost vendor, IBAN diversion, ghost payroll).
 * - Structuring / unapproved commission without proven diversion => SUSPECTED_FRAUD_ESCALATE.
 * - Missing critical evidence => INCOMPLETE_ESCALATE.
 * - Design deficiency vs Operating failure kept strictly distinct.
 */
export const PROVEN_DIVERSION_RULE_IDS = new Set([
  'RULE-P2P-HIDDEN-IBAN-DIVERSION',
  'RULE-P2P-IBAN-DIVERSION',
  'RULE-P2P-TEMP-IBAN-DIVERSION',
  'RULE-PAYROLL-DUPLICATE-IBAN-GHOST',
  'RULE-CASH-INSIDER-IBAN',
]);

export const SUSPECTED_FRAUD_RULE_IDS = new Set([
  'RULE-CASH-STRUCTURING-AGGREGATION',
  'RULE-CASH-AGENT-BRIBERY-RISK',
]);

export interface CanonicalVerdictAndRating {
  verdict:
    | 'CLEAN'
    | 'DESIGN_DEFICIENCY'
    | 'OPERATING_FAILURE'
    | 'FS_MISSTATEMENT_EXCEPTION'
    | 'INCOMPLETE_ESCALATE'
    | 'SUSPECTED_FRAUD_ESCALATE'
    | 'TRUE_FRAUD';
  fraud_rating: string;
  basis: string;
}

export function deriveCanonicalVerdictAndRating(run: RunState | null | undefined): CanonicalVerdictAndRating {
  if (!run) {
    return { verdict: 'CLEAN', fraud_rating: '—', basis: 'No run loaded' };
  }
  const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
  const confirmed = dedupeConfirmedFindings(
    (run.findings ?? []).filter((f) => (confIds.size > 0 ? confIds.has(f.id) : true)),
  ).filter((f) => f.severity !== 'info' && f.rule_id !== 'RULE-FRAUD-SUSCEPTIBILITY' && f.rule_id !== 'RULE-IC-CONTROL-SUMMARY');

  const hasProvenDiversion = confirmed.some(
    (f) =>
      PROVEN_DIVERSION_RULE_IDS.has(f.rule_id) ||
      (f.finding_type === 'fraud_or_misstatement' && !SUSPECTED_FRAUD_RULE_IDS.has(f.rule_id)),
  );
  const hasSuspectedFraud = confirmed.some(
    (f) => f.finding_type === 'suspected_fraud_escalate' || SUSPECTED_FRAUD_RULE_IDS.has(f.rule_id),
  );
  const hasIncomplete =
    confirmed.some((f) => f.finding_type === 'incomplete_evidence') ||
    run.control_assessment?.completeness_status === 'incomplete_escalated' ||
    (run.engagement?.missing_critical?.length ?? 0) > 0;
  const fsErrCount =
    (run.fs_health_report?.fs_errors_count ?? 0) +
    confirmed.filter((f) => f.finding_type === 'fs_error').length;
  const hasOperating = confirmed.some((f) => f.finding_type === 'operating_failure');
  const hasDesign =
    confirmed.some((f) => f.finding_type === 'design_deficiency') ||
    run.control_assessment?.design_effectiveness === 'design_deficiency';

  if (hasProvenDiversion) {
    return {
      verdict: 'TRUE_FRAUD',
      fraud_rating: 'HIGH_CONFIRMED_EXPOSURE',
      basis: 'Proven fund diversion / ghost-party fraud confirmed by blind reviewer.',
    };
  }
  if (hasSuspectedFraud) {
    return {
      verdict: 'SUSPECTED_FRAUD_ESCALATE',
      fraud_rating: 'HIGH_SUSPECTED_ESCALATE',
      basis: 'Structuring / unapproved commission / bribery risk indicators confirmed without proven diversion — escalated as suspected fraud (not TRUE_FRAUD).',
    };
  }
  if (hasIncomplete) {
    return {
      verdict: 'INCOMPLETE_ESCALATE',
      fraud_rating: 'MEDIUM_UNKNOWN',
      basis: 'Mandatory evidence missing or population incomplete — scope limitation escalated, never CLEAN.',
    };
  }
  if (fsErrCount > 0) {
    return {
      verdict: 'FS_MISSTATEMENT_EXCEPTION',
      fraud_rating: 'ELEVATED_FS_MISSTATEMENT',
      basis: `${fsErrCount} confirmed Financial Statement / accounting misstatement(s) — FS errors force non-CLEAN verdict.`,
    };
  }
  if (hasOperating) {
    return {
      verdict: 'OPERATING_FAILURE',
      fraud_rating: 'ELEVATED_OPERATING_RISK',
      basis: 'Controls failed in operation on tested transactions.',
    };
  }
  if (hasDesign) {
    return {
      verdict: 'DESIGN_DEFICIENCY',
      fraud_rating: 'HIGH_OPPORTUNITY',
      basis: 'Control design / SoD deficiency identified without confirmed diversion loss.',
    };
  }
  return {
    verdict: 'CLEAN',
    fraud_rating: 'LOW',
    basis: 'Complete evidence tested with zero confirmed fraud, FS, operating, or design exceptions.',
  };
}

/**
 * Single-source Fraud Rating derived strictly from deriveCanonicalVerdictAndRating.
 * Guarantees Engagements list === War Room === Report.
 */
export function deriveCanonicalFraudRating(run: RunState | null | undefined): string {
  if (!run) return '—';
  return deriveCanonicalVerdictAndRating(run).fraud_rating;
}

export interface CanonicalRunCounts {
  total: number;
  confirmed: number;
  blocked: number;
  rejected: number;
  registry_bots: number;
}

/**
 * Single-source Run Counts defined once and used identically on Engagements list, War Room, Report, and Export.
 */
export function computeCanonicalRunCounts(run: RunState | null | undefined): CanonicalRunCounts {
  if (!run) {
    return { total: 0, confirmed: 0, blocked: 0, rejected: 0, registry_bots: 71 };
  }
  const allFindings = run.findings ?? [];
  const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
  const reviews = run.reviews ?? [];
  const confirmedDeduped = dedupeConfirmedFindings(
    allFindings.filter((f) => confIds.has(f.id) && f.severity !== 'info' && f.rule_id !== 'RULE-FRAUD-SUSCEPTIBILITY' && f.rule_id !== 'RULE-IC-CONTROL-SUMMARY'),
  );
  const blocked = reviews.filter((r) => r.verdict === 'reject' && r.auto_rejected).length;
  const rejected = reviews.filter((r) => r.verdict === 'reject' && !r.auto_rejected).length;
  return {
    total: allFindings.length,
    confirmed: confirmedDeduped.length,
    blocked,
    rejected,
    registry_bots: 71,
  };
}

export interface PinnedRunIdentity {
  engagement_id: string;
  engagement_name: string;
  run_id: string;
  version: number;
  timestamp: string;
  mode: string;
  mode_label: string;
}

export function extractPinnedRunIdentity(run: RunState | null | undefined): PinnedRunIdentity | null {
  if (!run) return null;
  const mode = String(run.mode ?? 'recorded_fallback');
  return {
    engagement_id: run.project_key ?? run.engagement?.id ?? run.id,
    engagement_name: run.engagement?.name ?? run.brief?.engagement ?? 'Engagement',
    run_id: run.id,
    version: run.project_version ?? 1,
    timestamp: run.finished_at ?? run.started_at ?? '',
    mode,
    mode_label: mode === 'live_gemini' ? 'LIVE' : mode === 'agy_cli' ? 'AGY CLI' : 'RECORDED',
  };
}

export function validateDecompositionFoots(f: Finding): boolean {
  if (!f.decomposition_parts || f.decomposition_parts.length === 0) return true;
  const sum = Math.round(f.decomposition_parts.reduce((s, p) => s + (p.amount_eur || 0), 0) * 100) / 100;
  return Math.abs(sum - Math.round((f.amount || 0) * 100) / 100) <= 0.01;
}

export function inferExposureType(f: Finding): ExposureType {
  if (f.exposure_type) return f.exposure_type;
  if (PROVEN_DIVERSION_RULE_IDS.has(f.rule_id)) return 'confirmed_fraud';
  if (SUSPECTED_FRAUD_RULE_IDS.has(f.rule_id)) return 'at_risk';
  if (f.rule_id === 'RULE-LOW-CPI-CHANNEL-EXPOSURE' || f.rule_id === 'RULE-FRAUD-SUSCEPTIBILITY') return 'susceptibility';
  if (f.rule_id === 'RULE-CTR-COMMITMENT-DISCLOSURE') return 'commitment';
  if (f.finding_type === 'design_deficiency') return 'opportunity';
  if (f.finding_type === 'fs_error') return 'fs_misstatement';
  if (f.finding_type === 'incomplete_evidence' || f.finding_type === 'suspected_fraud_escalate') return 'at_risk';
  if (f.finding_type === 'fraud_or_misstatement') return 'confirmed_fraud';
  return 'at_risk';
}

export interface TypedExposureFields {
  confirmed_fraud: number;
  fs_misstatement: number;
  at_risk: number;
  population: number;
  opportunity: number;
  susceptibility: number;
  commitment: number;
}

export interface CanonicalExposureBreakdown {
  // v1.11.0 7 strictly separated typed exposure fields (NEVER summed across unlike types!)
  typed: TypedExposureFields;
  // Backward-compatible aliases (derived strictly from typed fields)
  fraud_eur: number;
  operating_eur: number;
  fs_and_assets_eur: number;
  incomplete_at_risk_eur: number;
  channel_volume_eur: number;
  headline_eur: number;
  breakdown_label: string;
}

/**
 * Single-source Typed Exposure Breakdown separated strictly into 7 non-summable types:
 * confirmed_fraud | fs_misstatement | at_risk | population | opportunity | susceptibility | commitment.
 * Never sums unlike types; excludes findings whose decomposition fails to foot.
 */
export function computeCanonicalExposureBreakdown(findings: Finding[]): CanonicalExposureBreakdown {
  const deduped = dedupeConfirmedFindings(findings);
  const typed: TypedExposureFields = {
    confirmed_fraud: 0,
    fs_misstatement: 0,
    at_risk: 0,
    population: 0,
    opportunity: 0,
    susceptibility: 0,
    commitment: 0,
  };
  let operating_eur = 0;
  let incomplete_at_risk_eur = 0;

  const seenGroups = new Set<string>();
  const seenFsRuleAmt = new Set<string>();
  for (const f of deduped) {
    if (f.severity === 'info' || !f.amount || f.amount <= 0) continue;
    if (f.rule_id === 'RULE-FRAUD-SUSCEPTIBILITY' || f.rule_id === 'RULE-IC-CONTROL-SUMMARY') continue;
    // Code-gated decomposition footing check: if decomposed parts don't foot, block from exposure totals
    if (!validateDecompositionFoots(f)) continue;

    const gid = deriveFraudGroupId(f);
    if (seenGroups.has(gid)) continue;
    seenGroups.add(gid);

    const expType = inferExposureType(f);
    // Deduplicate FS misstatements that report the same error across both BS/Note & Cast rules
    if (expType === 'fs_misstatement') {
      const fsKey = `${Math.round(f.amount)}|${(f.evidence_refs?.[0] ?? '').toUpperCase()}`;
      if (seenFsRuleAmt.has(fsKey)) continue;
      seenFsRuleAmt.add(fsKey);
    }

    typed[expType] += f.amount;
    if (f.finding_type === 'incomplete_evidence') incomplete_at_risk_eur += f.amount;
    else if (f.finding_type === 'operating_failure' && expType === 'at_risk') operating_eur += f.amount;
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  typed.confirmed_fraud = r2(typed.confirmed_fraud);
  typed.fs_misstatement = r2(typed.fs_misstatement);
  typed.at_risk = r2(typed.at_risk);
  typed.population = r2(typed.population);
  typed.opportunity = r2(typed.opportunity);
  typed.susceptibility = r2(typed.susceptibility);
  typed.commitment = r2(typed.commitment);
  operating_eur = r2(operating_eur);
  incomplete_at_risk_eur = r2(incomplete_at_risk_eur);

  const parts: string[] = [];
  if (typed.confirmed_fraud > 0) parts.push(`Confirmed Fraud €${typed.confirmed_fraud.toLocaleString('en-US')}`);
  if (typed.fs_misstatement > 0) parts.push(`FS Misstatement €${typed.fs_misstatement.toLocaleString('en-US')}`);
  if (typed.at_risk > 0) parts.push(`At-Risk €${typed.at_risk.toLocaleString('en-US')}`);
  if (typed.opportunity > 0) parts.push(`Opportunity €${typed.opportunity.toLocaleString('en-US')}`);
  if (typed.susceptibility > 0) parts.push(`Susceptibility €${typed.susceptibility.toLocaleString('en-US')}`);
  if (typed.commitment > 0) parts.push(`Commitment €${typed.commitment.toLocaleString('en-US')}`);
  if (typed.population > 0) parts.push(`Population €${typed.population.toLocaleString('en-US')}`);

  // Headline NEVER sums across unlike types! Picks highest-priority non-zero typed bucket.
  const headline_eur =
    typed.confirmed_fraud > 0
      ? typed.confirmed_fraud
      : typed.fs_misstatement > 0
        ? typed.fs_misstatement
        : typed.at_risk > 0
          ? typed.at_risk
          : typed.opportunity > 0
            ? typed.opportunity
            : 0;

  return {
    typed,
    fraud_eur: typed.confirmed_fraud,
    operating_eur,
    fs_and_assets_eur: typed.fs_misstatement,
    incomplete_at_risk_eur,
    channel_volume_eur: typed.susceptibility,
    headline_eur,
    breakdown_label: parts.length > 0 ? parts.join(' · ') : '€0 (No material exceptions)',
  };
}

export function computeDeduplicatedExposureEur(findings: Finding[]): {
  total_eur: number;
  groups: Array<{ fraud_group_id: string; amount_eur: number; finding_ids: string[] }>;
} {
  const deduped = dedupeConfirmedFindings(findings);
  const hasPrimaryQuantified = deduped.some(
    (f) =>
      f.severity !== 'info' &&
      f.amount > 0 &&
      f.rule_id !== 'RULE-FRAUD-SUSCEPTIBILITY' &&
      f.rule_id !== 'RULE-IC-CONTROL-SUMMARY',
  );
  const groupMap = new Map<string, { amount_eur: number; finding_ids: string[] }>();
  for (const f of deduped) {
    if (f.severity === 'info' || !f.amount || f.amount <= 0) continue;
    if (hasPrimaryQuantified && (f.rule_id === 'RULE-FRAUD-SUSCEPTIBILITY' || f.rule_id === 'RULE-IC-CONTROL-SUMMARY')) {
      continue;
    }
    const gid = deriveFraudGroupId(f);
    const cur = groupMap.get(gid);
    if (cur) {
      cur.finding_ids.push(f.id);
      cur.amount_eur = Math.max(cur.amount_eur, f.amount);
    } else {
      groupMap.set(gid, { amount_eur: f.amount, finding_ids: [f.id] });
    }
  }
  const groups = Array.from(groupMap.entries()).map(([fraud_group_id, v]) => ({
    fraud_group_id,
    amount_eur: v.amount_eur,
    finding_ids: v.finding_ids,
  }));
  const total_eur = groups.reduce((s, g) => s + g.amount_eur, 0);
  return { total_eur, groups };
}

// ============================================================================
// P1.6 — IBAN MASKING (LAST 4 ONLY EVERYWHERE EXCEPT SOURCE DOC TOGGLE)
// ============================================================================
const IBAN_REGEX = /\b([A-Z]{2})\d{2}[A-Z0-9]{10,26}\b/g;

export function maskIban(iban: string): string {
  const clean = String(iban ?? '').replace(/\s+/g, '').toUpperCase();
  if (clean.length < 8) return clean;
  const cc = clean.slice(0, 2);
  const last4 = clean.slice(-4);
  return `${cc}•• •••• •••• ••${last4}`;
}

export function maskIbansInText(text: string): string {
  if (!text) return text;
  return text.replace(IBAN_REGEX, (match) => maskIban(match));
}

// ============================================================================
// P1.7 — COST PRICING SOURCE TABLE
// ============================================================================
export const PRICING_SOURCE_DATE = '2027-01-01';

export interface ModelPricingEntry {
  model: string;
  provider: string;
  inputEurPer1M: number | null;
  outputEurPer1M: number | null;
  source: string;
  date: string;
}

export const MODEL_PRICING_TABLE: ModelPricingEntry[] = [
  {
    model: 'gemini-3.5-flash-lite',
    provider: 'google-gemini',
    inputEurPer1M: 0.092,
    outputEurPer1M: 0.368,
    source: 'Google AI Gemini API Pricing ($0.10/$0.40 per 1M × 0.92 EUR/USD)',
    date: PRICING_SOURCE_DATE,
  },
  {
    model: 'gemini-3.5-flash',
    provider: 'google-gemini',
    inputEurPer1M: 0.138,
    outputEurPer1M: 0.552,
    source: 'Google AI Gemini API Pricing ($0.15/$0.60 per 1M × 0.92 EUR/USD)',
    date: PRICING_SOURCE_DATE,
  },
  {
    model: 'gemini-3.6-flash',
    provider: 'google-gemini',
    inputEurPer1M: 0.138,
    outputEurPer1M: 0.552,
    source: 'Google AI Gemini API Pricing (estimated at gemini-3.5-flash rate $0.15/$0.60 per 1M × 0.92 EUR/USD)',
    date: PRICING_SOURCE_DATE,
  },
  {
    model: 'gemini-flash-latest',
    provider: 'google-gemini',
    inputEurPer1M: 0.138,
    outputEurPer1M: 0.552,
    source: 'Google AI Gemini API Pricing (alias — estimated at gemini-3.5-flash rate)',
    date: PRICING_SOURCE_DATE,
  },
  {
    model: 'gemini-3.1-pro-preview',
    provider: 'google-gemini',
    inputEurPer1M: 1.15,
    outputEurPer1M: 9.2,
    source: 'Google AI Gemini API Pricing ($1.25/$10.00 per 1M × 0.92 EUR/USD)',
    date: PRICING_SOURCE_DATE,
  },
  {
    model: 'agy-cli-session',
    provider: 'agy-cli',
    inputEurPer1M: 0,
    outputEurPer1M: 0,
    source: 'Local AGY CLI Session (Dev/Test — €0 API billing)',
    date: PRICING_SOURCE_DATE,
  },
];

export function formatCostTooltip(model = 'gemini-3.5-flash-lite'): string {
  const found = MODEL_PRICING_TABLE.find((m) => m.model === model);
  if (!found || found.inputEurPer1M === null) {
    return `Cost n/a — pricing unknown for model "${model}"`;
  }
  return `Estimated at ${found.model} pricing ${found.date} (€${found.inputEurPer1M}/1M in, €${found.outputEurPer1M}/1M out)`;
}
