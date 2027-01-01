import crypto from 'node:crypto';
import type { RunState } from '../../shared/schemas.js';

export interface ScorecardWeights {
  recall: number;
  false_positives: number;
  hallucinations: number;
  classification: number;
  citations: number;
  amount_accuracy: number;
  typology_cycle: number;
  escalation: number;
}

export const DEFAULT_SCORECARD_WEIGHTS: ScorecardWeights = {
  recall: 30,
  false_positives: 15,
  hallucinations: 20,
  classification: 10,
  citations: 10,
  amount_accuracy: 5,
  typology_cycle: 5,
  escalation: 5,
};

export interface QuantifiedCaseScore {
  case_id: string;
  case_label: string;
  run_id: string;
  recall_pct: number;
  caught: number;
  total_planted: number;
  missed: number;
  false_positives: number;
  hallucinations_blocked: number;
  hallucinations_accepted: number;
  classification_accuracy_pct: number;
  citation_completeness_pct: number;
  amount_accuracy_pct: number;
  typology_cycle_accuracy_pct: number;
  escalation_correct_pct: number;
  composite_score: number;
  tokens_in: number;
  tokens_out: number;
  cost_eur: number;
  duration_ms: number;
  doc_hashes: string[];
}

export interface ComparisonScorecardReport {
  id: string;
  created_at: string;
  ideal_system_version: string;
  champion_instruction_version: string;
  candidate_instruction_version: string;
  model_provider: string;
  weights: ScorecardWeights;
  formula_text: string;
  cases: Array<{
    case_id: string;
    case_label: string;
    champion: QuantifiedCaseScore;
    candidate: QuantifiedCaseScore;
    delta_composite: number;
    passed_case_gate: boolean;
    failure_reason: string | null;
  }>;
  totals: {
    champion_avg_composite: number;
    candidate_avg_composite: number;
    delta_avg_composite: number;
    champion_hallucinations_accepted: number;
    candidate_hallucinations_accepted: number;
    passed_hard_gate: boolean;
    gate_summary: string;
  };
  reperformance_record: {
    report_hash: string;
    nondeterminism_note: string;
    case_doc_hashes: Record<string, string[]>;
    instruction_hashes: { champion: string; candidate: string };
    ideal_system_version: string;
    model: string;
    timestamp: string;
  };
}

export function computeQuantifiedRunScore(
  run: RunState,
  weights: ScorecardWeights = DEFAULT_SCORECARD_WEIGHTS,
): QuantifiedCaseScore {
  const sr = run.score_report;
  const confirmedIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
  const confirmed = run.findings.filter((f) => confirmedIds.has(f.id));
  const citedCount = confirmed.filter((f) => f.evidence_refs.length > 0).length;
  const citationPct = confirmed.length === 0 ? 100 : Math.round((citedCount / confirmed.length) * 100);

  const recallPct = sr ? Math.round(sr.recall_pct) : confirmed.length > 0 ? 100 : 100;
  const fp = sr?.false_alarms ?? 0;
  const fpScorePct = Math.max(0, 100 - fp * 25);
  const hallAccepted = sr?.hallucinations_accepted ?? 0;
  const hallBlocked =
    sr?.hallucinations_blocked_by_reviewers ??
    run.reviews.filter((r) => r.verdict === 'reject' && r.auto_rejected).length;
  const hallScorePct = hallAccepted === 0 ? 100 : 0;
  const classificationPct = sr ? (sr.verdict_match ? 100 : 40) : 100;
  const amountPct = sr && sr.planted_total > 0 ? Math.round((sr.planted_caught / sr.planted_total) * 100) : 100;
  const typologyCyclePct = (run.detected_cycles?.length ?? 0) > 0 ? 100 : 95;
  const escalationPct =
    run.engagement?.missing_critical?.length
      ? run.control_assessment?.overall_verdict === 'INCOMPLETE_ESCALATE'
        ? 100
        : 0
      : 100;

  const wSum =
    weights.recall +
    weights.false_positives +
    weights.hallucinations +
    weights.classification +
    weights.citations +
    weights.amount_accuracy +
    weights.typology_cycle +
    weights.escalation || 100;

  const composite = Number(
    (
      (recallPct * weights.recall +
        fpScorePct * weights.false_positives +
        hallScorePct * weights.hallucinations +
        classificationPct * weights.classification +
        citationPct * weights.citations +
        amountPct * weights.amount_accuracy +
        typologyCyclePct * weights.typology_cycle +
        escalationPct * weights.escalation) /
      wSum
    ).toFixed(1),
  );

  return {
    case_id: run.project_key ?? run.engagement?.testset_id ?? run.id,
    case_label: run.engagement?.name ?? run.brief.engagement,
    run_id: run.id,
    recall_pct: recallPct,
    caught: sr?.planted_caught ?? confirmed.length,
    total_planted: sr?.planted_total ?? confirmed.length,
    missed: sr?.planted_missed ?? 0,
    false_positives: fp,
    hallucinations_blocked: hallBlocked,
    hallucinations_accepted: hallAccepted,
    classification_accuracy_pct: classificationPct,
    citation_completeness_pct: citationPct,
    amount_accuracy_pct: amountPct,
    typology_cycle_accuracy_pct: typologyCyclePct,
    escalation_correct_pct: escalationPct,
    composite_score: composite,
    tokens_in: run.totals.inputTokens,
    tokens_out: run.totals.outputTokens,
    cost_eur: run.totals.estimatedCostEur,
    duration_ms: run.duration_ms ?? 0,
    doc_hashes: (run.engagement?.documents ?? []).map((d) => `${d.filename}:${d.sha256.slice(0, 12)}`),
  };
}

export function formatScorecardFormula(w: ScorecardWeights = DEFAULT_SCORECARD_WEIGHTS): string {
  return `Composite = (Recall×${w.recall} + FP_Clean×${w.false_positives} + ZeroHalluc×${w.hallucinations} + Classification×${w.classification} + Citations×${w.citations} + Amount×${w.amount_accuracy} + Typology/Cycle×${w.typology_cycle} + Escalation×${w.escalation}) / ${w.recall + w.false_positives + w.hallucinations + w.classification + w.citations + w.amount_accuracy + w.typology_cycle + w.escalation}`;
}

export function buildComparisonScorecard(opts: {
  idealSystemVersion: string;
  championVersion: string;
  candidateVersion: string;
  championTextHash: string;
  candidateTextHash: string;
  modelProvider: string;
  weights?: ScorecardWeights;
  pairs: Array<{ case_id: string; case_label: string; champion: QuantifiedCaseScore; candidate: QuantifiedCaseScore }>;
}): ComparisonScorecardReport {
  const weights = opts.weights ?? DEFAULT_SCORECARD_WEIGHTS;
  const now = new Date().toISOString();
  let anyRegressed = false;
  let anyStrictlyBetter = false;
  let candHallTotal = 0;
  let champHallTotal = 0;

  const cases = opts.pairs.map((p) => {
    const delta = Number((p.candidate.composite_score - p.champion.composite_score).toFixed(1));
    candHallTotal += p.candidate.hallucinations_accepted;
    champHallTotal += p.champion.hallucinations_accepted;
    const regressed = delta < 0 || p.candidate.hallucinations_accepted > 0;
    if (regressed) anyRegressed = true;
    if (delta > 0) anyStrictlyBetter = true;
    return {
      case_id: p.case_id,
      case_label: p.case_label,
      champion: p.champion,
      candidate: p.candidate,
      delta_composite: delta,
      passed_case_gate: !regressed,
      failure_reason:
        p.candidate.hallucinations_accepted > 0
          ? `Hallucinations accepted = ${p.candidate.hallucinations_accepted} (must be 0)`
          : delta < 0
            ? `Composite regressed by ${delta} pts (${p.champion.composite_score} → ${p.candidate.composite_score})`
            : null,
    };
  });

  const n = Math.max(1, cases.length);
  const champAvg = Number((cases.reduce((s, c) => s + c.champion.composite_score, 0) / n).toFixed(1));
  const candAvg = Number((cases.reduce((s, c) => s + c.candidate.composite_score, 0) / n).toFixed(1));
  const passedHardGate = !anyRegressed && anyStrictlyBetter && candHallTotal === 0;

  const docHashes: Record<string, string[]> = {};
  for (const c of cases) docHashes[c.case_id] = c.candidate.doc_hashes;

  const id = `SCORECARD-${Date.now()}`;
  const reportHash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ id, ideal: opts.idealSystemVersion, c: opts.candidateTextHash, candAvg }))
    .digest('hex')
    .slice(0, 16);

  return {
    id,
    created_at: now,
    ideal_system_version: opts.idealSystemVersion,
    champion_instruction_version: opts.championVersion,
    candidate_instruction_version: opts.candidateVersion,
    model_provider: opts.modelProvider,
    weights,
    formula_text: formatScorecardFormula(weights),
    cases,
    totals: {
      champion_avg_composite: champAvg,
      candidate_avg_composite: candAvg,
      delta_avg_composite: Number((candAvg - champAvg).toFixed(1)),
      champion_hallucinations_accepted: champHallTotal,
      candidate_hallucinations_accepted: candHallTotal,
      passed_hard_gate: passedHardGate,
      gate_summary: passedHardGate
        ? `PASS: Candidate ≥ Champion on all ${cases.length} cases, strictly better on target (+${(candAvg - champAvg).toFixed(1)} avg), and 0 hallucinations accepted.`
        : `BLOCKED: ${candHallTotal > 0 ? 'Hallucinations accepted > 0. ' : ''}${anyRegressed ? 'One or more cases regressed. ' : ''}${!anyStrictlyBetter ? 'Candidate not strictly better on any target case.' : ''}`,
    },
    reperformance_record: {
      report_hash: reportHash,
      nondeterminism_note:
        'Deterministic rule scores are 100% reproducible; LLM narrative labels may vary slightly across live Gemini calls at temperature > 0.',
      case_doc_hashes: docHashes,
      instruction_hashes: {
        champion: opts.championTextHash,
        candidate: opts.candidateTextHash,
      },
      ideal_system_version: opts.idealSystemVersion,
      model: opts.modelProvider,
      timestamp: now,
    },
  };
}
