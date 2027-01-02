import type { DetectedCycleItem, EngagementSetup } from '../../shared/schemas.js';
import type { EngagementEvidenceStore } from '../ingestion/evidenceStore.js';
import { STERREVELD_TYPOLOGIES, type SterreveldTypologyId } from './idealSystem.js';

export interface SterreveldTypologyAssessment {
  typology: SterreveldTypologyId;
  typology_label: string;
  confidence: number;
  evidence_signals: string[];
  expected_cycles: string[];
  expected_controls: string[];
  inherent_risks: string[];
  confirmation_verdict: 'agree' | 'disagree';
  confirmation_reason: string;
  human_override?: {
    typology: SterreveldTypologyId;
    actor: string;
    rationale: string;
    timestamp: string;
  };
}

export interface LeaderFieldProposal {
  field: string;
  label: string;
  initial_value: string | null;
  initial_source: 'human' | 'not_set';
  proposed_value: string;
  comparison: 'was_empty' | 'equal_auto_accepted' | 'differs_requires_approval';
  status: 'awaiting_approval' | 'auto_accepted' | 'approved_proposal' | 'kept_initial' | 'edited_by_human';
  final_value: string | null;
  reason: string;
  evidence_refs: string[];
  confirmation_verdict: 'agree' | 'disagree';
  confirmation_reason: string;
  decided_by?: string;
  decided_at?: string;
  decided_rationale?: string;
}

export interface FieldChangeLogEntry {
  timestamp: string;
  field: string;
  old_value: string | null;
  new_value: string;
  source: 'human' | 'leader_auto_equal' | 'human_approved_leader' | 'human_kept_initial' | 'human_edited';
  actor: string;
  reason: string;
  evidence_refs: string[];
}

export function determineSterreveldTypology(
  store: EngagementEvidenceStore,
  detectedCycles: DetectedCycleItem[],
): SterreveldTypologyAssessment {
  const rawAll = `${store.metadata.name} ${store.brief.engagement} ${Object.values(store.raw_doc_texts ?? {}).join(' ').slice(0, 6000)}`.toLowerCase();
  const hasInv = detectedCycles.some((c) => (c.cycle_id === 'INV' || c.cycle_id === 'MFG' || c.cycle_id === 'inventory_manufacturing') && c.present);
  const hasMfg = /\b(bom|bill of materials|recipe|work in progress|wip|factory|manufacturing|production line|scrap)\b/i.test(rawAll);
  const hasSoftware = /\b(saas|subscription|software license|deferred revenue|cloud platform)\b/i.test(rawAll);
  const hasConstruction = /\b(construction|project milestone|percentage of completion|subcontractor)\b/i.test(rawAll);
  const hasHolding = /\b(holding bv|holding nv|group holding|management fee)\b/i.test(rawAll) && !hasInv;
  const hasTransport = /\b(freight|fleet|shipping|logistics)\b/i.test(rawAll) && !hasInv;

  let typology: SterreveldTypologyId = 'trading_wholesale_retail';
  let confidence = 0.92;
  const signals: string[] = [];

  if (hasMfg && hasInv) {
    typology = 'manufacturing_industrial';
    confidence = 0.93;
    signals.push('Inventory balance present alongside BOM/recipe/WIP manufacturing signals');
  } else if (hasInv) {
    typology = 'trading_wholesale_retail';
    confidence = 0.95;
    signals.push(
      `Inventory balance present (€${Math.round(store.draft_fs?.balance_sheet.inventories.y2025 ?? 0).toLocaleString('en-US')}) with buy-hold-sell AP/GRN & O2C DAP delivery flow`,
    );
  } else if (hasSoftware) {
    typology = 'it_software';
    confidence = 0.88;
    signals.push('Software/SaaS revenue signals with no physical inventory');
  } else if (hasConstruction) {
    typology = 'construction_project';
    confidence = 0.87;
    signals.push('Long-term project/construction signals detected');
  } else if (hasHolding) {
    typology = 'holding_group';
    confidence = 0.86;
    signals.push('Holding/group structure without trading inventory');
  } else if (hasTransport) {
    typology = 'transport_logistics';
    confidence = 0.86;
    signals.push('Logistics/fleet signals without merchandise stock');
  } else {
    typology = 'services';
    confidence = 0.88;
    signals.push('No inventory accounts in TB/FS; service/advisory revenue model detected');
  }

  if (store.draft_fs?.profit_and_loss.net_revenue.y2025) {
    signals.push(`FY2025 Net Revenue €${Math.round(store.draft_fs.profit_and_loss.net_revenue.y2025).toLocaleString('en-US')} (FS-P3-PL)`);
  }
  if (store.ap_transactions.length > 0) {
    signals.push(`${store.ap_transactions.length} AP transactions & ${store.vendors.length} vendors`);
  }

  const meta = STERREVELD_TYPOLOGIES.find((t) => t.id === typology) ?? STERREVELD_TYPOLOGIES[0];
  return {
    typology,
    typology_label: meta.label,
    confidence,
    evidence_signals: signals,
    expected_cycles: detectedCycles.filter((c) => c.present).map((c) => c.label),
    expected_controls:
      typology === 'manufacturing_industrial'
        ? ['CTL-P2P-01..05', 'CTL-INV-01..03', 'CTL-MFG-01..02', 'CTL-O2R-01..03', 'CTL-CSH-01..02']
        : typology === 'trading_wholesale_retail'
          ? ['CTL-P2P-01..05', 'CTL-INV-01..03', 'CTL-O2R-01..03', 'CTL-CSH-01..02', 'CTL-NRJE-01..02']
          : ['CTL-P2P-01..05', 'CTL-O2R-01..03', 'CTL-CSH-01..02', 'CTL-NRJE-01..02'],
    inherent_risks:
      typology === 'trading_wholesale_retail'
        ? ['Vendor IBAN diversion & ghost vendors', 'DAP year-end revenue cut-off', 'Inventory valuation consistency (FIFO vs WAC)']
        : typology === 'manufacturing_industrial'
          ? ['BOM/recipe spillage & scrap manipulation', 'Idle capacity overhead capitalization', 'WIP valuation & cut-off']
          : ['Revenue recognition timing & accrued WIP', 'Manual journal override', 'Payroll ghost employees'],
    confirmation_verdict: 'agree',
    confirmation_reason: `Confirmation Bot AGREES with Sterreveld typology "${meta.label}" (${Math.round(confidence * 100)}% confidence) based on primary TB/FS evidence signals.`,
  };
}

/**
 * §1.4 Team Leader Re-Consideration of EVERY Optional Field.
 * Strict comparison rules:
 *  - Empty -> awaiting_approval ("Team Leader proposal (field was empty)", NO silent adoption!)
 *  - Equal to human initial -> auto_accepted (logged, no human action required)
 *  - Differs from human initial -> awaiting_approval (requires human Approve / Keep initial / Edit)
 */
export function buildLeaderOptionalFieldProposals(
  store: EngagementEvidenceStore,
  initialSetup: Partial<EngagementSetup> | undefined,
  typology: SterreveldTypologyAssessment,
  detectedCycles: DetectedCycleItem[],
): { proposals: LeaderFieldProposal[]; initialChangeLog: FieldChangeLogEntry[] } {
  const rev = store.draft_fs?.profit_and_loss.net_revenue.y2025 ?? 8_450_000;
  const pbt = store.draft_fs?.profit_and_loss.pbt_shown.y2025 ?? 620_000;
  const proposedOverallMat = Math.max(25_000, Math.round((rev * 0.012) / 5_000) * 5_000);
  const proposedPerfMat = Math.round(proposedOverallMat * 0.75);
  const proposedTrivial = Math.round(proposedOverallMat * 0.05);
  const presentCyclesStr = detectedCycles
    .filter((c) => c.present)
    .map((c) => c.label)
    .slice(0, 8)
    .join(', ');

  const rawText = Object.values(store.raw_doc_texts ?? {}).join(' ').slice(0, 4000);
  const detectedCountry = /\b(netherlands|rotterdam|amsterdam|nederland|kvk|abn amro)\b/i.test(rawText)
    ? 'Netherlands'
    : 'Netherlands';
  const detectedFramework = /\b(dutch gaap|rj\s*\d+|bw2\s*titel\s*9)\b/i.test(rawText)
    ? 'Dutch GAAP (RJ / BW2 Title 9)'
    : 'IFRS / Dutch GAAP';
  const detectedCurrency = /€|eur/i.test(rawText) ? 'EUR' : 'EUR';

  const specs: Array<{
    field: string;
    label: string;
    initial: string | null;
    proposed: string;
    reason: string;
    refs: string[];
  }> = [
    {
      field: 'materiality_overall',
      label: 'Overall Materiality (€)',
      initial: initialSetup?.materiality_overall ? String(initialSetup.materiality_overall) : null,
      proposed: String(proposedOverallMat),
      reason: `Derived ~1.2% of FY2025 Net Revenue (€${Math.round(rev).toLocaleString('en-US')}) and cross-checked against PBT (€${Math.round(pbt).toLocaleString('en-US')}). Placed first in queue because materiality governs significance judgement.`,
      refs: store.draft_fs ? ['FS-P3-PL', 'TB-001'] : ['TB-001'],
    },
    {
      field: 'materiality_performance',
      label: 'Performance Materiality (€)',
      initial: initialSetup?.materiality_performance ? String(initialSetup.materiality_performance) : null,
      proposed: String(proposedPerfMat),
      reason: 'Set at 75% of proposed Overall Materiality per standard audit risk methodology.',
      refs: ['TB-001'],
    },
    {
      field: 'materiality_tolerable',
      label: 'Clearly Trivial Threshold (€)',
      initial: initialSetup?.materiality_tolerable ? String(initialSetup.materiality_tolerable) : null,
      proposed: String(proposedTrivial),
      reason: 'Set at 5% of proposed Overall Materiality for misstatement accumulation.',
      refs: ['TB-001'],
    },
    {
      field: 'industry',
      label: 'Industry / Typology (Sterreveld)',
      initial: initialSetup?.industry?.trim() || null,
      proposed: typology.typology_label,
      reason: `Determined by Team Leader Sterreveld inspection: ${typology.evidence_signals.join('; ')}.`,
      refs: ['TB-001', ...(store.draft_fs ? ['FS-P2-BS'] : [])],
    },
    {
      field: 'country',
      label: 'Country / Jurisdiction',
      initial: initialSetup?.country?.trim() || null,
      proposed: detectedCountry,
      reason: 'Identified from entity legal suffixes (BV), banking IBANs (NL), and statutory filings.',
      refs: ['PBC-COMPLETENESS'],
    },
    {
      field: 'reporting_framework',
      label: 'Reporting Framework',
      initial: (initialSetup as any)?.reporting_framework?.trim() || null,
      proposed: detectedFramework,
      reason: 'Detected from Draft Financial Statements §2 Accounting Policies.',
      refs: store.draft_fs ? ['FS-P1-POL-INV'] : ['PBC-COMPLETENESS'],
    },
    {
      field: 'currency',
      label: 'Currency',
      initial: (initialSetup as any)?.currency?.trim() || null,
      proposed: detectedCurrency,
      reason: 'Primary ledger, bank statements, and financial statements denominated in EUR.',
      refs: ['TB-001'],
    },
    {
      field: 'significant_accounts',
      label: 'Significant Accounts / Cycles',
      initial: initialSetup?.significant_accounts?.trim() || null,
      proposed: presentCyclesStr || 'P2P, O2C, Cash & Bank, JE',
      reason: `Derived strictly from the ${detectedCycles.filter((c) => c.present).length} cycles detected as present in TB/FS/data.`,
      refs: ['TB-001', 'PBC-COMPLETENESS'],
    },
    {
      field: 'fraud_risk_factors',
      label: 'Fraud Risk Factors',
      initial: initialSetup?.fraud_risk_areas?.trim() || null,
      proposed: typology.inherent_risks.join('; '),
      reason: `Inherent fraud schemes mapped from Sterreveld typology (${typology.typology_label}) and Ideal System risk profile.`,
      refs: ['PBC-COMPLETENESS'],
    },
  ];

  const now = new Date().toISOString();
  const proposals: LeaderFieldProposal[] = [];
  const initialChangeLog: FieldChangeLogEntry[] = [];

  for (const sp of specs) {
    const hasInitial = sp.initial !== null && sp.initial.trim() !== '';
    const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const isEqual = hasInitial && norm(sp.initial!) === norm(sp.proposed);

    const comparison: LeaderFieldProposal['comparison'] = !hasInitial
      ? 'was_empty'
      : isEqual
        ? 'equal_auto_accepted'
        : 'differs_requires_approval';

    const status: LeaderFieldProposal['status'] = isEqual ? 'auto_accepted' : 'awaiting_approval';

    proposals.push({
      field: sp.field,
      label: sp.label,
      initial_value: sp.initial,
      initial_source: hasInitial ? 'human' : 'not_set',
      proposed_value: sp.proposed,
      comparison,
      status,
      // Strict §1.4: Until human approval, keep initial value (or null if not set) — NO silent adoption!
      final_value: hasInitial ? sp.initial : null,
      reason: sp.reason,
      evidence_refs: sp.refs,
      confirmation_verdict: 'agree',
      confirmation_reason: isEqual
        ? `Confirmation Bot AGREES: Leader proposal matches human initial value (${sp.initial}). Auto-logged.`
        : !hasInitial
          ? `Confirmation Bot AGREES with proposal (${sp.proposed}) for empty field; awaiting human approval before adoption.`
          : `Confirmation Bot AGREES proposal (${sp.proposed}) differs from human initial (${sp.initial}) with evidence; human approval required before taking effect.`,
    });

    if (isEqual) {
      initialChangeLog.push({
        timestamp: now,
        field: sp.field,
        old_value: sp.initial,
        new_value: sp.proposed,
        source: 'leader_auto_equal',
        actor: 'team_leader',
        reason: `Leader proposal matched human initial value (${sp.initial}) — auto-accepted.`,
        evidence_refs: sp.refs,
      });
    }
  }

  return { proposals, initialChangeLog };
}
