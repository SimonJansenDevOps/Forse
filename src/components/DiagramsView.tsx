import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  GitMerge,
  Layers,
  Maximize2,
  Package,
  ShieldAlert,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Finding, RunState } from '@shared/schemas';

interface Props {
  run: RunState | null;
  dataset?: any | null;
  onOpenEvidence: (ref: string) => void;
  onOpenReport?: () => void;
}

interface SwimNode {
  id: string;
  cycle: 'P2P' | 'O2C' | 'INVENTORY' | 'JE_CASH' | 'FS_CLOSE' | 'REPORT';
  lane: 'Actors' | 'Systems' | 'Controls' | 'Report';
  title: string;
  actorOrSystem: string;
  controlLabel?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  sodBreak?: boolean;
  sodReason?: string;
  volumeLabel: string;
  evidenceRefs: string[];
  reportTargetId?: string;
  pinnedFindings: Finding[];
}

interface SwimEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  kind: 'tx' | 'bypass' | 'fraud' | 'report_flow';
  amountEur?: number;
}

export const DiagramsView: React.FC<Props> = ({ run, dataset, onOpenEvidence, onOpenReport }) => {
  const [zoom, setZoom] = useState(0.88);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const [showVolumes, setShowVolumes] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [showReportFlow, setShowReportFlow] = useState(true);
  const [cycleFilter, setCycleFilter] = useState<'ALL' | 'P2P' | 'O2C' | 'INVENTORY' | 'JE_CASH' | 'FS_CLOSE'>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [goodsMovementDrilldown, setGoodsMovementDrilldown] = useState<boolean>(false);

  const graph = useMemo(() => {
    const confirmedIds = new Set(run?.coordinator_report?.confirmed_finding_ids ?? []);
    const confirmedFindings = (run?.findings ?? []).filter((f) => confirmedIds.has(f.id));
    const apCount = dataset?.ap_transactions?.length ?? 80;
    const apTotal = (dataset?.ap_transactions ?? []).reduce(
      (s: number, t: any) => s + Number(t.amount || 0),
      0,
    );
    const jeCount = dataset?.journal_entries?.length ?? 200;
    const bankCount = dataset?.bank_statement?.length ?? 0;
    const chgCount = dataset?.vendor_change_log?.length ?? 0;
    const fsRev = dataset?.draft_fs?.profit_and_loss?.net_revenue?.y2025 ?? 8_450_000;
    const fsErrs = run?.fs_health_report?.fs_errors_count ?? 0;
    const hasVendorSodBreak =
      confirmedFindings.some((f) =>
        ['RULE-SOD-DESIGN-VENDOR', 'RULE-P2P-GHOST-VENDOR'].includes(f.rule_id),
      ) ||
      (run?.rights_analysis?.user_rights_matrix.some((u) =>
        u.sod_conflicts.some((c) => /vendor/i.test(c)),
      ) ??
        false);
    const hasIbanBreak = confirmedFindings.some((f) =>
      ['RULE-P2P-HIDDEN-IBAN-DIVERSION', 'RULE-P2P-GHOST-VENDOR', 'RULE-INCOMPLETE-EVIDENCE'].includes(
        f.rule_id,
      ),
    );
    const hasApprovalBreak = confirmedFindings.some((f) =>
      ['RULE-P2P-APPROVAL-BYPASS', 'RULE-P2P-DUP-PAY', 'RULE-SOD-DESIGN-PAY-JE'].includes(f.rule_id),
    );
    const hasJeSodBreak = confirmedFindings.some((f) =>
      ['RULE-SOD-DESIGN-PAY-JE', 'RULE-JE-ROUNDSUM-WEEKEND'].includes(f.rule_id),
    );

    const invRep = run?.inventory_audit_report ?? null;
    const invOpen = invRep?.opening_inventory_eur ?? dataset?.draft_fs?.balance_sheet?.inventories?.y2024 ?? 1_285_000;
    const invClose = invRep?.closing_inventory_bs_eur ?? dataset?.draft_fs?.balance_sheet?.inventories?.y2025 ?? 1_420_000;
    const invMoveRows = invRep?.goods_movement_rows.length ?? 1;
    const invMfgActive = invRep?.entity_profile === 'manufacturing_production';
    const invValBreak =
      (invRep ? !invRep.valuation_consistent : false) ||
      confirmedFindings.some((f) =>
        ['RULE-FS-POLICY-CONFLICT', 'RULE-INV-VALUATION-MISMATCH'].includes(f.rule_id),
      );
    const invMoveBreak = confirmedFindings.some((f) =>
      ['RULE-INV-MOVEMENT-GAP', 'RULE-INV-NEGATIVE-STOCK'].includes(f.rule_id),
    );
    const invMfgBreak = confirmedFindings.some((f) => f.rule_id === 'RULE-INV-MFG-VARIANCE');
    const dioRatio = invRep?.ratios.find((r) => r.id === 'IR-DIO')?.value_2025;
    const gmRatio = invRep?.ratios.find((r) => r.id === 'IR-GM')?.value_2025;

    const byRules = (rules: string[]) => confirmedFindings.filter((f) => rules.includes(f.rule_id));

    const nodes: SwimNode[] = [
      // ================= SWIMLANE 1: P2P (PROCURE-TO-PAY) =================
      {
        id: 'p2p-vendor',
        cycle: 'P2P',
        lane: 'Actors',
        title: 'Vendor Master Onboarding',
        actorOrSystem: 'AP Clerk / ERP Vendor Master (08)',
        controlLabel: 'CTL-P2P-01: Creator != Approver',
        x: 90,
        y: 80,
        w: 225,
        h: 98,
        sodBreak: hasVendorSodBreak,
        sodReason: hasVendorSodBreak
          ? 'SoD Break: Same user creates & approves vendor master (design or j.vermeer V-1099 bypass).'
          : undefined,
        volumeLabel: `${dataset?.vendors?.length ?? 12} active vendors`,
        evidenceRefs: ['V-1099', 'EMAIL-12', '05_Process_Descriptions_P2P_O2C.pdf'],
        reportTargetId: 'rep-fraud',
        pinnedFindings: byRules(['RULE-SOD-DESIGN-VENDOR', 'RULE-P2P-GHOST-VENDOR']),
      },
      {
        id: 'p2p-3way',
        cycle: 'P2P',
        lane: 'Controls',
        title: '3-Way Match & Approval Gate',
        actorOrSystem: 'ERP AP Module (04) · >€25k Dual Sign-Off',
        controlLabel: 'CTL-P2P-02/03: PO + GRN + Dual Approval',
        x: 375,
        y: 80,
        w: 235,
        h: 98,
        sodBreak: hasApprovalBreak,
        sodReason: hasApprovalBreak
          ? 'Control Bypass: Missing PO/GRN, duplicate invoice payment, or self-approval above €25,000.'
          : undefined,
        volumeLabel: `${apCount} AP tx · €${Math.round(apTotal || 1_240_000).toLocaleString('en-US')}`,
        evidenceRefs: ['AP-034', 'AP-035', 'AP-053', 'AP-067'],
        reportTargetId: 'rep-details',
        pinnedFindings: byRules([
          'RULE-P2P-DUP-PAY',
          'RULE-P2P-APPROVAL-BYPASS',
          'RULE-LOWCPI-PURCHASES-SUMMARY',
        ]),
      },
      {
        id: 'p2p-iban',
        cycle: 'P2P',
        lane: 'Systems',
        title: 'Bank / IBAN Change Log (09)',
        actorOrSystem: 'ERP Masterfile Log + 7-Day Hold + Callback',
        controlLabel: 'CTL-P2P-04: Independent Callback & Hold',
        x: 675,
        y: 80,
        w: 230,
        h: 98,
        sodBreak: hasIbanBreak,
        sodReason: hasIbanBreak
          ? 'IBAN Risk: Temporary swap-and-revert to insider IBAN, 3-day offshore payment, or missing File 09.'
          : undefined,
        volumeLabel: chgCount > 0 ? `${chgCount} logged IBAN/master changes` : 'MISSING LOG (09)',
        evidenceRefs: ['CHG-2025-083', 'CHG-2025-091', 'CHG-2025-118', 'EXP-2025-091'],
        reportTargetId: 'rep-fraud',
        pinnedFindings: byRules(['RULE-P2P-HIDDEN-IBAN-DIVERSION', 'RULE-INCOMPLETE-EVIDENCE']),
      },
      {
        id: 'p2p-bank',
        cycle: 'P2P',
        lane: 'Systems',
        title: 'Bank Portal Wire Release (07)',
        actorOrSystem: 'ABN AMRO Portal · Treasurer Release',
        controlLabel: 'CTL-CASH-01: Approver != Payment Releaser',
        x: 965,
        y: 80,
        w: 225,
        h: 98,
        sodBreak: hasIbanBreak || hasApprovalBreak,
        sodReason:
          hasIbanBreak
            ? 'Direct cash wire left company bank to personal or offshore IBAN.'
            : undefined,
        volumeLabel: bankCount > 0 ? `${bankCount} bank stmt lines` : 'MISSING BANK STMT (07)',
        evidenceRefs: ['BANK-001', 'AP-058', 'AP-067', 'FS-P5-N7.5'],
        reportTargetId: 'rep-fraud',
        pinnedFindings: byRules(['RULE-CASH-AUDIT-SUMMARY', 'RULE-P2P-HIDDEN-IBAN-DIVERSION']),
      },

      // ================= SWIMLANE 2: O2C (ORDER-TO-CASH) =================
      {
        id: 'o2c-order',
        cycle: 'O2C',
        lane: 'Actors',
        title: 'Sales Order & DAP Delivery (11)',
        actorOrSystem: 'Logistics / Warehouse Dispatch',
        controlLabel: 'CTL-O2C-01: Incoterms DAP Risk Transfer',
        x: 90,
        y: 235,
        w: 225,
        h: 94,
        volumeLabel: `${dataset?.delivery_notes?.length ?? 4} year-end DAP deliveries`,
        evidenceRefs: (dataset?.delivery_notes ?? []).slice(0, 3).map((d: any) => d.id),
        reportTargetId: 'rep-details',
        pinnedFindings: byRules(['RULE-JE-CUTOFF']),
      },
      {
        id: 'o2c-rev',
        cycle: 'O2C',
        lane: 'Systems',
        title: 'Revenue Posting & Low-CPI Sales',
        actorOrSystem: 'O2C Billing → GL Revenue (8xxx)',
        controlLabel: 'LCPI-S-01..04: Completeness & Cut-Off',
        x: 420,
        y: 235,
        w: 245,
        h: 94,
        volumeLabel: `FY2025 Net Rev €${Math.round(fsRev).toLocaleString('en-US')}`,
        evidenceRefs: ['FS-P3-PL', 'TB-001'],
        reportTargetId: 'rep-appendix',
        pinnedFindings: byRules(['RULE-LOWCPI-SALES-SUMMARY']),
      },
      {
        id: 'o2c-ar',
        cycle: 'O2C',
        lane: 'Controls',
        title: 'Trade Receivables & ECL (Note 7.3)',
        actorOrSystem: 'AR Subledger · DSO & Credit Control',
        controlLabel: 'CTL-O2C-02: Note 7.3 Tie to BS Face',
        x: 760,
        y: 235,
        w: 245,
        h: 94,
        sodBreak: confirmedFindings.some((f) => f.rule_id === 'RULE-FS-NOTE73-MISMATCH'),
        sodReason: confirmedFindings.some((f) => f.rule_id === 'RULE-FS-NOTE73-MISMATCH')
          ? 'FS Note 7.3 Receivables (€1,626,720) fails arithmetic & contradicts BS face (€1,645,220).'
          : undefined,
        volumeLabel: 'TR €1,645,220 · ECL €47,000',
        evidenceRefs: ['FS-P5-N7.3', 'FS-P2-BS'],
        reportTargetId: 'rep-appendix',
        pinnedFindings: byRules(['RULE-FS-NOTE73-MISMATCH']),
      },

      // ================= SWIMLANE 3: INVENTORY, GOODS MOVEMENT & MANUFACTURING =================
      {
        id: 'inv-grn',
        cycle: 'INVENTORY',
        lane: 'Systems',
        title: 'Goods Movement (Qty & Value)',
        actorOrSystem: 'WMS Stock Ledger · Open + Purch/Prod − Sales ± Adj',
        controlLabel: 'CTL-INV-01: TB/GL/AP/AR/GRN/Dispatch Tie',
        x: 90,
        y: 385,
        w: 235,
        h: 94,
        sodBreak: invMoveBreak,
        sodReason: invMoveBreak
          ? 'Goods Movement Gap or Negative Stock detected in SKU quantity/value rollforward.'
          : undefined,
        volumeLabel: `Open €${Math.round(invOpen / 1000)}k → Close €${Math.round(invClose / 1000)}k (${invMoveRows} row${invMoveRows === 1 ? '' : 's'})`,
        evidenceRefs: ['FS-P5-N7.2', 'TB-001'],
        reportTargetId: 'rep-details',
        pinnedFindings: byRules(['RULE-INV-MOVEMENT-GAP', 'RULE-INV-NEGATIVE-STOCK']),
      },
      {
        id: 'inv-mfg',
        cycle: 'INVENTORY',
        lane: 'Controls',
        title: 'Manufacturing 8-Pillar & WIP',
        actorOrSystem: 'BOM/Recipe · Std vs Act · Yield/Scrap · Overhead',
        controlLabel: 'CTL-INV-02: BOM, WIP Ageing & Subcontracting',
        x: 385,
        y: 385,
        w: 235,
        h: 94,
        sodBreak: invMfgBreak,
        sodReason: invMfgBreak
          ? 'Manufacturing BOM, excess scrap/yield, stale WIP, or idle overhead absorption variance flagged.'
          : undefined,
        volumeLabel: invMfgActive
          ? `Manufacturing: ${invRep?.manufacturing_checks.length ?? 8} pillars audited`
          : 'Trading Profile · 8 Mfg pillars scoped',
        evidenceRefs: ['FS-P5-N7.2', 'FS-P3-PL'],
        reportTargetId: 'rep-details',
        pinnedFindings: byRules(['RULE-INV-MFG-VARIANCE']),
      },
      {
        id: 'inv-val',
        cycle: 'INVENTORY',
        lane: 'Controls',
        title: 'Valuation (FIFO/WAC), Counts & NRV',
        actorOrSystem: 'Inventory Bot + Paired Reviewer · §2 vs Note 7.2',
        controlLabel: 'CTL-INV-03: FIFO/WAC Policy & Obsolescence',
        x: 675,
        y: 385,
        w: 235,
        h: 94,
        sodBreak: invValBreak,
        sodReason: invValBreak
          ? 'Inventory Valuation Policy Conflict: FS §2 states FIFO while Note 7.2 discloses Weighted-Average.'
          : undefined,
        volumeLabel: invValBreak
          ? 'CONFLICT: FIFO ≠ WAC · NRV Checked'
          : `Consistent · Obsol €${Math.round((invRep?.obsolescence_provision_eur ?? 45_000) / 1000)}k`,
        evidenceRefs: ['FS-P1-POL-INV', 'FS-P5-N7.2'],
        reportTargetId: 'rep-appendix',
        pinnedFindings: byRules([
          'RULE-FS-POLICY-CONFLICT',
          'RULE-INV-VALUATION-MISMATCH',
          'RULE-INV-OBSOLESCENCE',
        ]),
      },
      {
        id: 'inv-cogs',
        cycle: 'INVENTORY',
        lane: 'Systems',
        title: 'Dispatch, COGS & Stock Ratios',
        actorOrSystem: 'Warehouse Dispatch → COGS (7xxx) → BS Note 7.2',
        controlLabel: 'CTL-INV-04: Cut-Off · DIO · Turnover · GM%',
        x: 965,
        y: 385,
        w: 225,
        h: 94,
        volumeLabel:
          dioRatio != null && gmRatio != null
            ? `DIO ${dioRatio.toFixed(0)}d · GM ${gmRatio.toFixed(1)}% · Close €${Math.round(invClose / 1000)}k`
            : `BS & Note 7.2 €${Math.round(invClose).toLocaleString('en-US')}`,
        evidenceRefs: ['FS-P2-BS', 'FS-P5-N7.2', 'FS-P3-PL'],
        reportTargetId: 'rep-appendix',
        pinnedFindings: byRules(['RULE-INV-SUMMARY', 'RULE-INV-CUTOFF']),
      },

      // ================= SWIMLANE 4: JE & CASH CLOSE =================
      {
        id: 'je-manual',
        cycle: 'JE_CASH',
        lane: 'Actors',
        title: 'Manual Journal Entries (03)',
        actorOrSystem: 'Finance Manager / Accounting Team',
        controlLabel: 'CTL-JE-01: Poster != Approver (SoD)',
        x: 90,
        y: 535,
        w: 235,
        h: 94,
        sodBreak: hasJeSodBreak,
        sodReason: hasJeSodBreak
          ? 'SoD Break: Finance Manager posts & approves own manual journals (or weekend round-sum JE detected).'
          : undefined,
        volumeLabel: `${jeCount} GL journal lines scanned`,
        evidenceRefs: ['EMAIL-13', 'TB-001'],
        reportTargetId: 'rep-details',
        pinnedFindings: byRules(['RULE-SOD-DESIGN-PAY-JE', 'RULE-JE-ROUNDSUM-WEEKEND']),
      },
      {
        id: 'je-cash-rec',
        cycle: 'JE_CASH',
        lane: 'Controls',
        title: 'Dedicated Cash & Bank Reconciliation',
        actorOrSystem: 'Cash Audit Bot + Independent Reviewer',
        controlLabel: 'CTL-CASH-02: Bank 07 ↔ TB ↔ FS Note 7.5',
        x: 420,
        y: 535,
        w: 245,
        h: 94,
        sodBreak: run?.cash_audit_report?.tie_out_status === 'missing_bank_statement',
        sodReason:
          run?.cash_audit_report?.tie_out_status === 'missing_bank_statement'
            ? 'Bank Statement (07) missing — cash tie-out & payee IBAN verification blocked.'
            : undefined,
        volumeLabel: run?.cash_audit_report
          ? `${run.cash_audit_report.ap_matched_count} AP wires traced · ${run.cash_audit_report.unmatched_or_suspicious.length} flagged`
          : 'Cash tie-out ready',
        evidenceRefs: ['FS-P5-N7.5', 'PBC-COMPLETENESS'],
        reportTargetId: 'rep-appendix',
        pinnedFindings: byRules(['RULE-CASH-AUDIT-SUMMARY']),
      },
      {
        id: 'je-tb',
        cycle: 'JE_CASH',
        lane: 'Systems',
        title: 'Trial Balance & PBC Completeness',
        actorOrSystem: 'GL Close (02) · Completeness Bot',
        controlLabel: 'Debits = Credits · All 15+ PBC Docs',
        x: 760,
        y: 535,
        w: 245,
        h: 94,
        volumeLabel: `${dataset?.trial_balance?.length ?? 12} TB groups · €${run?.brief.materiality.toLocaleString('en-US') ?? '100,000'} mat.`,
        evidenceRefs: ['TB-001', 'PBC-COMPLETENESS'],
        reportTargetId: 'rep-summary',
        pinnedFindings: byRules(['RULE-COMP-RECONCILED', 'RULE-PLAN-MATERIALITY']),
      },

      // ================= SWIMLANE 5: CONSOLIDATION & FS CLOSE =================
      {
        id: 'fs-ic',
        cycle: 'FS_CLOSE',
        lane: 'Systems',
        title: 'Consolidation & Intercompany (IC-001)',
        actorOrSystem: 'Noordwind BV ↔ Noordwind Logistics GmbH',
        controlLabel: 'CTL-CONS-01: Variance ≤ €5,000',
        x: 90,
        y: 685,
        w: 235,
        h: 94,
        volumeLabel: 'IC-001 €392,500 matched',
        evidenceRefs: ['IC-001', 'FS-P5-N7.4'],
        reportTargetId: 'rep-details',
        pinnedFindings: byRules(['RULE-CONS-IC-MISMATCH']),
      },
      {
        id: 'fs-math',
        cycle: 'FS_CLOSE',
        lane: 'Controls',
        title: 'Draft FS Math, Cast & Call (15)',
        actorOrSystem: '3 FS Health Workers + 3 Paired Reviewers',
        controlLabel: 'BS/P&L/CF/Equity Casts & §2 Policy Check',
        x: 420,
        y: 685,
        w: 245,
        h: 94,
        sodBreak: fsErrs > 0,
        sodReason:
          fsErrs > 0
            ? `${fsErrs} planted FS accuracy/policy/directors error(s) caught with exact page/note refs.`
            : undefined,
        volumeLabel: fsErrs > 0 ? `${fsErrs} FS ERRORS CAUGHT` : 'CLEAN FS · 16 ratios verified',
        evidenceRefs: ['FS-P2-CA', 'FS-P1-POL-INV', 'FS-P5-N7.2'],
        reportTargetId: 'rep-appendix',
        pinnedFindings: byRules(['RULE-FS-CAST-CA', 'RULE-FS-POLICY-CONFLICT']),
      },
      {
        id: 'fs-mgmt',
        cycle: 'FS_CLOSE',
        lane: 'Actors',
        title: "Directors' Report & 16-Ratio Outlook (16)",
        actorOrSystem: 'Board Narrative vs FS · Going Concern',
        controlLabel: 'Quoted Both Sides · No Invented Benchmarks',
        x: 760,
        y: 685,
        w: 245,
        h: 94,
        sodBreak: confirmedFindings.some((f) => f.rule_id === 'RULE-FS-DIRECTORS-MISMATCH'),
        sodReason: confirmedFindings.some((f) => f.rule_id === 'RULE-FS-DIRECTORS-MISMATCH')
          ? 'Directors Report Rev (€8.65M), NP (€612k) & CR (2.90) contradict Draft FS.'
          : undefined,
        volumeLabel: `${run?.fs_health_report?.ratios.length ?? 16} ratios · Going Concern checked`,
        evidenceRefs: ['MGMT-P1-REV', 'FS-P3-PL'],
        reportTargetId: 'rep-appendix',
        pinnedFindings: byRules(['RULE-FS-DIRECTORS-MISMATCH', 'RULE-FS-OUTLOOK-SUMMARY']),
      },

      // ================= RIGHT-HAND COLUMN: SIGN-OFF REPORT SECTIONS =================
      {
        id: 'rep-summary',
        cycle: 'REPORT',
        lane: 'Report',
        title: '§1 Report: Executive Summary',
        actorOrSystem: 'Verdict + Items Table (App. A-1..n)',
        x: 1290,
        y: 80,
        w: 235,
        h: 98,
        volumeLabel: `Verdict: ${run?.control_assessment?.overall_verdict ?? 'PENDING'}`,
        evidenceRefs: ['PBC-COMPLETENESS'],
        pinnedFindings: confirmedFindings.slice(0, 3),
      },
      {
        id: 'rep-fraud',
        cycle: 'REPORT',
        lane: 'Report',
        title: '§2 Report: Suspected Fraud Concerns',
        actorOrSystem: 'Susceptibility vs Deficiency vs Fraud + Impact',
        x: 1290,
        y: 235,
        w: 235,
        h: 94,
        sodBreak:
          run?.fraud_consideration_report?.susceptibility_rating === 'HIGH_CONFIRMED_EXPOSURE',
        volumeLabel: `Rating: ${run?.fraud_consideration_report?.susceptibility_rating ?? 'PENDING'}`,
        evidenceRefs: ['AP-067', 'AP-058', 'EXP-2025-091'],
        pinnedFindings: confirmedFindings.filter(
          (f) => f.severity === 'critical' || f.finding_type === 'fraud_or_misstatement',
        ),
      },
      {
        id: 'rep-details',
        cycle: 'REPORT',
        lane: 'Report',
        title: '§3 Report: Bot + Reviewer Pairs',
        actorOrSystem: `${run?.jobs.length ?? 18} Worker/Reviewer Pairs · Inv & Mfg Included`,
        x: 1290,
        y: 385,
        w: 235,
        h: 94,
        volumeLabel: `${confirmedFindings.length} confirmed · ${run?.reviews.filter((r) => r.verdict === 'reject').length ?? 0} blocked`,
        evidenceRefs: ['TB-001', 'FS-P5-N7.2'],
        pinnedFindings: confirmedFindings,
      },
      {
        id: 'rep-appendix',
        cycle: 'REPORT',
        lane: 'Report',
        title: '§4 Report: Appendices & Sign-Off Seal',
        actorOrSystem: 'Exact Refs · FS · Inventory · Low-CPI · Cash',
        x: 1290,
        y: 685,
        w: 235,
        h: 94,
        volumeLabel: run?.human_signoff?.signed ? 'SIGNED & SEALED ✓' : 'Awaiting Human Sign-Off',
        evidenceRefs: ['FS-P2-CA', 'FS-P5-N7.2', 'FS-P5-N7.3'],
        pinnedFindings: confirmedFindings.filter(
          (f) => f.finding_type === 'fs_error' || f.worker_role === 'inventory_audit',
        ),
      },
    ];

    const edges: SwimEdge[] = [
      // P2P transaction flow
      {
        id: 'e-p2p-1',
        from: 'p2p-vendor',
        to: 'p2p-3way',
        label: `${apCount} AP invoices`,
        kind: hasVendorSodBreak ? 'fraud' : 'tx',
      },
      {
        id: 'e-p2p-2',
        from: 'p2p-3way',
        to: 'p2p-iban',
        label: `€${Math.round(apTotal || 1_240_000).toLocaleString('en-US')}`,
        kind: hasApprovalBreak ? 'bypass' : 'tx',
      },
      {
        id: 'e-p2p-3',
        from: 'p2p-iban',
        to: 'p2p-bank',
        label: hasIbanBreak ? 'IBAN DIVERSION / GAP' : 'Verified IBAN wires',
        kind: hasIbanBreak ? 'fraud' : 'tx',
      },
      // O2C transaction flow
      {
        id: 'e-o2c-1',
        from: 'o2c-order',
        to: 'o2c-rev',
        label: 'DAP deliveries → Inv',
        kind: 'tx',
      },
      {
        id: 'e-o2c-2',
        from: 'o2c-rev',
        to: 'o2c-ar',
        label: `€${Math.round(fsRev).toLocaleString('en-US')} Rev`,
        kind: 'tx',
      },
      // JE & Cash Close flow
      {
        id: 'e-je-1',
        from: 'je-manual',
        to: 'je-cash-rec',
        label: `${jeCount} GL lines`,
        kind: hasJeSodBreak ? 'bypass' : 'tx',
      },
      {
        id: 'e-je-2',
        from: 'je-cash-rec',
        to: 'je-tb',
        label: 'Cash + GL → TB',
        kind: run?.cash_audit_report?.tie_out_status === 'missing_bank_statement' ? 'bypass' : 'tx',
      },
      {
        id: 'e-bank-cash',
        from: 'p2p-bank',
        to: 'je-cash-rec',
        label: 'Bank Stmt 07 trace',
        kind: hasIbanBreak ? 'fraud' : 'tx',
      },
      // Consolidation & FS Close flow
      {
        id: 'e-fs-1',
        from: 'fs-ic',
        to: 'fs-math',
        label: 'IC-001 + TB → FS',
        kind: 'tx',
      },
      {
        id: 'e-fs-2',
        from: 'fs-math',
        to: 'fs-mgmt',
        label: fsErrs > 0 ? `${fsErrs} FS errors` : 'Clean FS → Mgmt Rep',
        kind: fsErrs > 0 ? 'fraud' : 'tx',
      },
      // Inventory, Goods Movement & Manufacturing flow
      {
        id: 'e-inv-1',
        from: 'inv-grn',
        to: 'inv-mfg',
        label: invMoveBreak ? 'QTY / VAL GAP' : 'GRN → Warehouse / WIP',
        kind: invMoveBreak ? 'bypass' : 'tx',
      },
      {
        id: 'e-inv-2',
        from: 'inv-mfg',
        to: 'inv-val',
        label: invMfgBreak ? 'BOM / SCRAP VARIANCE' : 'BOM · Std/Act · Overhead',
        kind: invMfgBreak ? 'bypass' : 'tx',
      },
      {
        id: 'e-inv-3',
        from: 'inv-val',
        to: 'inv-cogs',
        label: invValBreak ? 'FIFO ≠ WAC CONFLICT' : 'FIFO/WAC + NRV Verified',
        kind: invValBreak ? 'fraud' : 'tx',
      },
      {
        id: 'e-p2p-inv',
        from: 'p2p-3way',
        to: 'inv-grn',
        label: 'PO/GRN Stock Receipts',
        kind: 'tx',
      },
      {
        id: 'e-inv-fs',
        from: 'inv-val',
        to: 'fs-math',
        label: invValBreak ? 'Note 7.2 Policy Conflict' : 'Tie to FS Note 7.2',
        kind: invValBreak ? 'fraud' : 'tx',
      },
      {
        id: 'rf-inv',
        from: 'inv-cogs',
        to: 'rep-details',
        label: 'Inventory & Mfg → §3',
        kind: 'report_flow',
      },
      // Findings Flow into Report Sections!
      {
        id: 'rf-1',
        from: 'p2p-bank',
        to: 'rep-fraud',
        label: hasIbanBreak || hasVendorSodBreak ? 'Fraud / Op Failure → §2' : 'Clean P2P → §2',
        kind: 'report_flow',
      },
      {
        id: 'rf-2',
        from: 'o2c-ar',
        to: 'rep-details',
        label: 'O2C & Low-CPI → §3',
        kind: 'report_flow',
      },
      {
        id: 'rf-3',
        from: 'je-tb',
        to: 'rep-summary',
        label: 'Verdict & PBC → §1',
        kind: 'report_flow',
      },
      {
        id: 'rf-4',
        from: 'fs-mgmt',
        to: 'rep-appendix',
        label: 'FS Refs & Ratios → §4',
        kind: 'report_flow',
      },
    ];

    return { nodes, edges, confirmedFindings };
  }, [run, dataset]);

  const visibleNodes = graph.nodes.filter(
    (n) => cycleFilter === 'ALL' || n.cycle === cycleFilter || n.cycle === 'REPORT',
  );
  const visibleNodeMap = new Map(visibleNodes.map((n) => [n.id, n]));
  const visibleEdges = graph.edges.filter((e) => {
    if (!showReportFlow && e.kind === 'report_flow') return false;
    return visibleNodeMap.has(e.from) && visibleNodeMap.has(e.to);
  });

  const selectedNode = selectedNodeId ? visibleNodeMap.get(selectedNodeId) ?? null : null;

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-node-clickable="true"]')) return;
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };
  const handleMouseUp = () => setDragging(false);

  const SWIMLANES = [
    { id: 'P2P', label: 'SWIMLANE 1 · PROCURE-TO-PAY (P2P)', y: 45, h: 150, fill: 'rgba(14, 28, 58, 0.55)', accent: '#38bdf8' },
    { id: 'O2C', label: 'SWIMLANE 2 · ORDER-TO-CASH (O2C & LOW-CPI SALES)', y: 205, h: 140, fill: 'rgba(12, 34, 52, 0.45)', accent: '#2dd4bf' },
    { id: 'INVENTORY', label: 'SWIMLANE 3 · INVENTORY, GOODS MOVEMENT & MANUFACTURING PILLAR', y: 355, h: 140, fill: 'rgba(11, 38, 36, 0.52)', accent: '#10b981' },
    { id: 'JE_CASH', label: 'SWIMLANE 4 · JOURNAL ENTRIES, CASH AUDIT & GL CLOSE', y: 505, h: 140, fill: 'rgba(20, 24, 54, 0.50)', accent: '#a855f7' },
    { id: 'FS_CLOSE', label: 'SWIMLANE 5 · CONSOLIDATION, FS HEALTH & DIRECTORS REPORT', y: 655, h: 140, fill: 'rgba(15, 29, 52, 0.55)', accent: '#f5c542' },
  ];

  if (goodsMovementDrilldown) {
    const invRep = run?.inventory_audit_report ?? null;
    const bridge = invRep?.goods_movement_bridge ?? null;
    const pillars = bridge?.pillars ?? [];
    const flags = bridge?.unreconciled_flags ?? [];
    const recipeRec = bridge?.recipe_mix_reconciliation ?? null;

    return (
      <div className="space-y-4">
        {/* DRILL-DOWN HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/45 bg-slate-900/85 p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setGoodsMovementDrilldown(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 hover:border-amber-400 px-3 py-1.5 text-xs font-bold text-slate-200"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Total 5-Cycle Diagram
            </button>
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-emerald-300 flex items-center gap-2">
                <Package className="w-4 h-4" /> Goods Movement Pillar Bridge — Level-2 Detail Diagram
              </h2>
              <p className="text-xs text-slate-400">
                Opening → Purchases → Manufacturing / Recipe Mixes (incl. Acceptable Spillage) → Journals → Cost of Sales → Closing · Mandatory Stock-List &amp; Purchase Spec Tie-Outs
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
            <span
              className={`px-2.5 py-1 rounded-full border font-bold ${
                bridge?.mandatory_specs_all_agreed
                  ? 'border-emerald-400/50 bg-emerald-950/50 text-emerald-300'
                  : 'border-rose-500/60 bg-rose-950/50 text-rose-200'
              }`}
            >
              {bridge?.mandatory_specs_all_agreed
                ? '3 MANDATORY SPECS AGREED ✓'
                : `${flags.length} UNRECONCILED FLAG(S) ⚠`}
            </span>
            {recipeRec && (
              <span
                className={`px-2.5 py-1 rounded-full border font-bold ${
                  !recipeRec.applicable
                    ? 'border-slate-700 bg-slate-950 text-slate-400'
                    : recipeRec.agreed_at_total_level
                      ? 'border-emerald-400/50 bg-emerald-950/50 text-emerald-300'
                      : 'border-rose-500/60 bg-rose-950/50 text-rose-200'
                }`}
              >
                {!recipeRec.applicable
                  ? 'RECIPE MIX: TRADING (N/A)'
                  : recipeRec.agreed_at_total_level
                    ? `RECIPE MIX + ${recipeRec.acceptable_spillage_pct}% SPILLAGE AGREED ✓`
                    : 'RECIPE MIX SPILLAGE FLAG ⚠'}
              </span>
            )}
          </div>
        </div>

        {/* SVG PILLAR WATERFALL BRIDGE DIAGRAM */}
        <div className="rounded-2xl border border-slate-800 bg-[#040a18] p-4 overflow-x-auto">
          {pillars.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No inventory goods movement cycle is active on this dataset (absent cycles are skipped with zero findings invented).
            </div>
          ) : (
            <svg viewBox="0 0 1440 310" className="w-full min-w-[1050px] h-[290px] select-none">
              <defs>
                <marker id="gm-arr-ok" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
                </marker>
                <marker id="gm-arr-flag" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#f43f5e" />
                </marker>
              </defs>

              {pillars.map((p, idx) => {
                const x = 18 + idx * 236;
                const y = 34;
                const w = 212;
                const h = 228;
                const isFlag = p.status === 'unreconciled_flag';
                const isRec = p.status === 'reconciled';
                const stroke = isFlag ? '#f43f5e' : isRec ? '#10b981' : '#64748b';
                const fill = isFlag ? '#280a16' : isRec ? '#082026' : '#0b152c';
                const signBadge =
                  p.sign === 'start'
                    ? 'OPEN'
                    : p.sign === 'add'
                      ? '+ ADD'
                      : p.sign === 'sub'
                        ? '− DEDUCT'
                        : p.sign === 'end'
                          ? '= CLOSE'
                          : '± MOVE';

                return (
                  <g key={p.id}>
                    {idx < pillars.length - 1 && (
                      <line
                        x1={x + w}
                        y1={y + h / 2}
                        x2={x + 236}
                        y2={y + h / 2}
                        stroke={isFlag ? '#f43f5e' : '#10b981'}
                        strokeWidth={isFlag ? 2.5 : 2}
                        markerEnd={isFlag ? 'url(#gm-arr-flag)' : 'url(#gm-arr-ok)'}
                      />
                    )}
                    <rect x={x} y={y} width={w} height={h} rx="14" fill={fill} stroke={stroke} strokeWidth={isFlag ? 2.4 : 1.5} />

                    {/* Top Sign & Mandatory Spec Badge */}
                    <rect x={x + 10} y={y + 10} width="64" height="17" rx="5" fill="rgba(15,23,42,0.85)" stroke={stroke} strokeWidth="0.8" />
                    <text x={x + 42} y={y + 21.5} textAnchor="middle" fill={stroke} fontSize="8.5" fontWeight="900" fontFamily="monospace">
                      {signBadge}
                    </text>

                    {p.spec_required && (
                      <g>
                        <rect
                          x={x + w - 98}
                          y={y + 10}
                          width="88"
                          height="17"
                          rx="5"
                          fill={isFlag ? '#e11d48' : 'rgba(16,185,129,0.22)'}
                        />
                        <text
                          x={x + w - 54}
                          y={y + 21.5}
                          textAnchor="middle"
                          fill={isFlag ? '#ffffff' : '#6ee7b7'}
                          fontSize="7.8"
                          fontWeight="900"
                          fontFamily="monospace"
                        >
                          {isFlag ? 'SPEC FLAG ⚠' : 'SPEC AGREED ✓'}
                        </text>
                      </g>
                    )}

                    {/* Pillar Title */}
                    <text x={x + 12} y={y + 52} fill="#ffffff" fontSize="12" fontWeight="800">
                      {p.label.length > 24 ? `${p.label.slice(0, 23)}…` : p.label}
                    </text>

                    {/* Value & Qty */}
                    <text x={x + 12} y={y + 84} fill="#fde68a" fontSize="16" fontWeight="900" fontFamily="monospace">
                      €{Math.round(p.value_eur).toLocaleString('en-US')}
                    </text>
                    <text x={x + 12} y={y + 104} fill="#7dd3fc" fontSize="10" fontWeight="700" fontFamily="monospace">
                      Qty: {p.qty !== null ? `${p.qty.toLocaleString('en-US')} units` : 'Value-only (no SKU CSV)'}
                    </text>

                    {/* Spec Line */}
                    <line x1={x + 12} y1={y + 118} x2={x + w - 12} y2={y + 118} stroke="#1e293b" strokeWidth="1" />
                    <text x={x + 12} y={y + 135} fill="#94a3b8" fontSize="8.5" fontFamily="monospace">
                      {p.spec_required ? 'MANDATORY SPEC TIE:' : 'SPECIFICATION NOTE:'}
                    </text>
                    <text x={x + 12} y={y + 150} fill="#cbd5e1" fontSize="8.5">
                      {p.spec_source_label.length > 28
                        ? `${p.spec_source_label.slice(0, 27)}…`
                        : p.spec_source_label}
                    </text>
                    <text x={x + 12} y={y + 170} fill={isFlag ? '#fda4af' : '#6ee7b7'} fontSize="9.5" fontWeight="800" fontFamily="monospace">
                      {p.spec_value_eur !== null
                        ? `Spec: €${Math.round(p.spec_value_eur).toLocaleString('en-US')}`
                        : p.spec_qty !== null
                          ? `Expected: ${p.spec_qty} units`
                          : 'No singular spec'}
                    </text>
                    <text x={x + 12} y={y + 188} fill={isFlag ? '#fb7185' : '#94a3b8'} fontSize="9" fontWeight="700" fontFamily="monospace">
                      {isFlag
                        ? `Diff: ${p.spec_value_diff_eur ? `€${Math.round(p.spec_value_diff_eur).toLocaleString('en-US')}` : ''} ${p.spec_qty_diff ? `${p.spec_qty_diff} u` : ''}`
                        : p.spec_required
                          ? 'Variance: €0 / 0 u'
                          : 'Reviewed analytically'}
                    </text>

                    {/* Primary Ref Pill */}
                    <rect x={x + 12} y={y + 200} width={w - 24} height="18" rx="5" fill="rgba(15,23,42,0.85)" />
                    <text x={x + 18} y={y + 212} fill="#38bdf8" fontSize="8.5" fontFamily="monospace">
                      Refs: {p.source_refs.slice(0, 3).join(', ')}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* BOTTOM GRID: MANDATORY SPEC FLAGS + RECIPE MIX & ACCEPTABLE SPILLAGE */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
            <h3 className="text-xs font-mono font-bold uppercase text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> Mandatory Specification Tie-Outs (Opening · Purchases · Closing) &amp; Unreconciled Flags
            </h3>
            {flags.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                Opening Balance, Purchases, and Closing Balance all agree cleanly to their specifications with zero unreconciled flags.
              </div>
            ) : (
              <div className="space-y-2">
                {flags.map((fl) => (
                  <div key={fl.rule_id} className="rounded-xl border border-rose-500/50 bg-rose-950/25 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="text-rose-300 font-bold">
                        {fl.rule_id} · {fl.pillar_id.toUpperCase()}
                      </span>
                      <span className="text-amber-300 font-bold">
                        {fl.value_diff_eur !== 0 ? `€${Math.round(Math.abs(fl.value_diff_eur)).toLocaleString('en-US')}` : ''}
                        {fl.qty_diff !== null ? ` (${fl.qty_diff} units)` : ''}
                      </span>
                    </div>
                    <div className="font-bold text-white">{fl.title}</div>
                    <p className="text-slate-300 text-[11px]">{fl.details}</p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {fl.source_refs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onOpenEvidence(ref)}
                          className="inline-flex items-center gap-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200"
                        >
                          {ref} <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
            <h3 className="text-xs font-mono font-bold uppercase text-cyan-300">
              Production &amp; Recipe Mix Total Agreement (incl. Acceptable Spillage per Recipe)
            </h3>
            {!recipeRec || !recipeRec.applicable ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
                Trading / distribution profile active — no production recipe mixes detected. Upload a BOM/recipe CSV or enable the Manufacturing Pillar in Upload &amp; ERP to reconcile input vs output + acceptable spillage per recipe.
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-4 gap-2 font-mono text-center">
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                    <div className="text-[9.5px] text-slate-400">Total Input</div>
                    <div className="text-sm font-bold text-white">{recipeRec.total_input_qty ?? '—'}</div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                    <div className="text-[9.5px] text-slate-400">Allow. Spillage</div>
                    <div className="text-sm font-bold text-amber-300">
                      {recipeRec.acceptable_spillage_pct}% ({recipeRec.acceptable_spillage_qty ?? 0})
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                    <div className="text-[9.5px] text-slate-400">Expected Output</div>
                    <div className="text-sm font-bold text-cyan-300">{recipeRec.expected_output_qty ?? '—'}</div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                    <div className="text-[9.5px] text-slate-400">Actual Output</div>
                    <div className={`text-sm font-bold ${recipeRec.agreed_at_total_level ? 'text-emerald-300' : 'text-rose-400'}`}>
                      {recipeRec.actual_output_qty ?? '—'}
                    </div>
                  </div>
                </div>
                {recipeRec.flag_reason && (
                  <div className="rounded-lg border border-rose-500/50 bg-rose-950/30 p-2.5 text-rose-200 text-[11px]">
                    <strong>Recipe Mix Variance Flag:</strong> {recipeRec.flag_reason}
                  </div>
                )}
                {recipeRec.recipes.length > 0 && (
                  <table className="w-full text-left font-mono text-[10.5px] border border-slate-800 rounded-lg overflow-hidden">
                    <thead className="bg-slate-950 text-slate-400">
                      <tr>
                        <th className="p-2">Recipe</th>
                        <th className="p-2 text-right">Input</th>
                        <th className="p-2 text-right">Spillage %</th>
                        <th className="p-2 text-right">Exp Out</th>
                        <th className="p-2 text-right">Act Out</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {recipeRec.recipes.map((r) => (
                        <tr key={r.recipe_id}>
                          <td className="p-2 text-white">{r.recipe_id} ({r.product})</td>
                          <td className="p-2 text-right">{r.input_qty}</td>
                          <td className="p-2 text-right">{r.acceptable_spillage_pct}%</td>
                          <td className="p-2 text-right">{r.expected_output_qty}</td>
                          <td className="p-2 text-right">{r.actual_output_qty}</td>
                          <td className="p-2">
                            <span className={r.status === 'agreed' ? 'text-emerald-300 font-bold' : 'text-rose-400 font-bold'}>
                              {r.status.toUpperCase()}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* TOP CONTROL BAR: Cycle Filter + Layer Toggles + Zoom/Pan Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-300 mr-1">
            <GitMerge className="w-4 h-4" /> Layered Swimlane Audit Flow → Report
          </span>
          {(['ALL', 'P2P', 'O2C', 'INVENTORY', 'JE_CASH', 'FS_CLOSE'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCycleFilter(c)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                cycleFilter === c
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              {c === 'ALL'
                ? 'All 5 Cycles'
                : c === 'INVENTORY'
                  ? 'Inventory & Mfg'
                  : c.replace('_', ' & ')}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setShowVolumes((v) => !v)}
            className={`px-2 py-1 rounded-lg border font-mono ${
              showVolumes ? 'border-sky-400/60 bg-sky-500/15 text-sky-200' : 'border-slate-700 text-slate-500'
            }`}
          >
            <Layers className="w-3 h-3 inline mr-1" /> Volumes/€
          </button>
          <button
            type="button"
            onClick={() => setShowControls((v) => !v)}
            className={`px-2 py-1 rounded-lg border font-mono ${
              showControls ? 'border-rose-400/60 bg-rose-500/15 text-rose-200' : 'border-slate-700 text-slate-500'
            }`}
          >
            Controls &amp; SoD Breaks
          </button>
          <button
            type="button"
            onClick={() => setShowReportFlow((v) => !v)}
            className={`px-2 py-1 rounded-lg border font-mono ${
              showReportFlow ? 'border-amber-400/60 bg-amber-500/15 text-amber-200' : 'border-slate-700 text-slate-500'
            }`}
          >
            Findings → Report Flow
          </button>
          <button
            type="button"
            onClick={() => setGoodsMovementDrilldown(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-400/60 bg-emerald-950/40 hover:bg-emerald-900/50 font-mono font-bold text-emerald-200"
          >
            <Package className="w-3 h-3" /> Goods Movement Drill-Down →
          </button>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-0.5 ml-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.12).toFixed(2))))}
              className="p-1.5 text-slate-300 hover:text-white"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[10px] text-amber-300 px-1.5">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.12).toFixed(2))))}
              className="p-1.5 text-slate-300 hover:text-white"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(0.88);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1.5 text-slate-300 hover:text-white border-l border-slate-800"
              title="Reset View"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* INTERACTIVE ZOOMABLE / PANNABLE SWIMLANE CANVAS + NODE INSPECTOR */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
              e.preventDefault();
              setZoom((z) =>
                Math.min(1.8, Math.max(0.5, Number((z - e.deltaY * 0.0008).toFixed(2)))),
              );
            }
          }}
          className={`${selectedNode ? 'xl:col-span-8' : 'xl:col-span-12'} relative h-[690px] overflow-hidden rounded-2xl border border-slate-800 bg-[#040a18] ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {/* Floating Legend */}
          <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-slate-700/70 bg-[#071024]/92 px-3 py-1.5 text-[10px] font-mono text-slate-300 backdrop-blur-md">
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-emerald-400 inline-block" /> Normal Tx Flow
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-amber-400 inline-block" /> Bypass / Control Gap
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-rose-500 inline-block" /> SoD Break / Fraud Path
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-cyan-400 inline-block" /> Findings → Report Section
            </span>
            <span className="text-slate-500">Drag to pan · Scroll to zoom · Click any node</span>
          </div>

          <svg
            width="100%"
            height="100%"
            viewBox="0 0 1580 830"
            className="select-none"
          >
            <defs>
              <marker id="arr-tx" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
              </marker>
              <marker id="arr-bypass" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" />
              </marker>
              <marker id="arr-fraud" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#f43f5e" />
              </marker>
              <marker id="arr-report" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#22d3ee" />
              </marker>
              <pattern id="swim-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1e293b" strokeWidth="0.6" strokeOpacity="0.4" />
              </pattern>
            </defs>

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              <rect x="0" y="0" width="1580" height="830" fill="url(#swim-grid)" />

              {/* SWIMLANE BANDS */}
              {SWIMLANES.filter((s) => cycleFilter === 'ALL' || s.id === cycleFilter).map((lane) => (
                <g key={lane.id}>
                  <rect
                    x="22"
                    y={lane.y}
                    width="1205"
                    height={lane.h}
                    rx="14"
                    fill={lane.fill}
                    stroke="rgba(148,163,184,0.18)"
                    strokeWidth="1"
                  />
                  <rect x="22" y={lane.y} width="5" height={lane.h} rx="2" fill={lane.accent} />
                  <text
                    x="38"
                    y={lane.y + 19}
                    fill={lane.accent}
                    fontSize="10"
                    fontWeight="800"
                    fontFamily="monospace"
                    letterSpacing="1.2"
                  >
                    {lane.label}
                  </text>
                </g>
              ))}

              {/* RIGHT-HAND REPORT DESTINATION LANE */}
              <rect
                x="1260"
                y="45"
                width="295"
                height="750"
                rx="16"
                fill="rgba(245, 197, 66, 0.06)"
                stroke="rgba(245, 197, 66, 0.35)"
                strokeWidth="1.3"
                strokeDasharray="6 4"
              />
              <text
                x="1278"
                y="65"
                fill="#f5c542"
                fontSize="10.5"
                fontWeight="800"
                fontFamily="monospace"
                letterSpacing="1.2"
              >
                SIGN-OFF REPORT SECTIONS
              </text>

              {/* EDGES (TRANSACTION FLOW + FINDINGS FLOW TO REPORT) */}
              {visibleEdges.map((edge) => {
                const a = visibleNodeMap.get(edge.from)!;
                const b = visibleNodeMap.get(edge.to)!;
                const isCrossVertical = Math.abs(a.y - b.y) > 80 && a.x >= b.x;
                const x1 = isCrossVertical ? a.x + a.w * 0.5 : a.x + a.w;
                const y1 = isCrossVertical ? a.y + a.h : a.y + a.h * 0.5;
                const x2 = isCrossVertical ? b.x + b.w * 0.5 : b.x;
                const y2 = isCrossVertical ? b.y : b.y + b.h * 0.5;
                const dx = Math.max(45, Math.abs(x2 - x1) * 0.42);
                const dPath = isCrossVertical
                  ? `M ${x1} ${y1} C ${x1} ${y1 + 65}, ${x2} ${y2 - 65}, ${x2} ${y2}`
                  : `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

                const stroke =
                  edge.kind === 'fraud'
                    ? '#f43f5e'
                    : edge.kind === 'bypass'
                      ? '#f59e0b'
                      : edge.kind === 'report_flow'
                        ? '#22d3ee'
                        : '#10b981';
                const marker =
                  edge.kind === 'fraud'
                    ? 'url(#arr-fraud)'
                    : edge.kind === 'bypass'
                      ? 'url(#arr-bypass)'
                      : edge.kind === 'report_flow'
                        ? 'url(#arr-report)'
                        : 'url(#arr-tx)';
                const midX = (x1 + x2) / 2;
                const midY = (y1 + y2) / 2 - 8;

                return (
                  <g key={edge.id}>
                    <path
                      d={dPath}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={edge.kind === 'fraud' ? 3 : edge.kind === 'report_flow' ? 2.2 : 2.1}
                      strokeDasharray={
                        edge.kind === 'report_flow'
                          ? '6 4'
                          : edge.kind === 'fraud' || edge.kind === 'bypass'
                            ? '8 4'
                            : undefined
                      }
                      markerEnd={marker}
                      opacity={0.9}
                    />
                    {showVolumes && (
                      <g transform={`translate(${midX}, ${midY})`}>
                        <rect
                          x={-edge.label.length * 3.2 - 6}
                          y="-9"
                          width={edge.label.length * 6.4 + 12}
                          height="16"
                          rx="5"
                          fill="#050b19"
                          stroke={stroke}
                          strokeWidth="0.7"
                        />
                        <text
                          textAnchor="middle"
                          y="2"
                          fill={stroke}
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {edge.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* PROCESS, CONTROL & REPORT NODES WITH PINNED FINDING BADGES */}
              {visibleNodes.map((n) => {
                const isSelected = selectedNodeId === n.id;
                const isReport = n.cycle === 'REPORT';
                const isHot = showControls && Boolean(n.sodBreak);
                const stroke = isSelected
                  ? '#ffffff'
                  : isHot
                    ? '#f43f5e'
                    : isReport
                      ? '#f5c542'
                      : n.pinnedFindings.length > 0
                        ? '#38bdf8'
                        : '#334155';
                const fill = isHot
                  ? '#2a0b16'
                  : isReport
                    ? '#161b2e'
                    : '#0b1630';

                return (
                  <g
                    key={n.id}
                    data-node-clickable="true"
                    onClick={() => {
                      if (n.id === 'inv-grn') {
                        setGoodsMovementDrilldown(true);
                      } else {
                        setSelectedNodeId(n.id);
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={n.h}
                      rx="12"
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2.6 : isHot ? 2.2 : 1.3}
                    />

                    {/* Top Lane Pill */}
                    <rect
                      x={n.x + 10}
                      y={n.y + 8}
                      width="62"
                      height="15"
                      rx="4"
                      fill={isHot ? 'rgba(244,63,94,0.28)' : isReport ? 'rgba(245,197,66,0.22)' : 'rgba(56,189,248,0.18)'}
                    />
                    <text
                      x={n.x + 15}
                      y={n.y + 18.5}
                      fill={isHot ? '#fda4af' : isReport ? '#fde68a' : '#7dd3fc'}
                      fontSize="8"
                      fontWeight="800"
                      fontFamily="monospace"
                    >
                      {n.lane.toUpperCase()}
                    </text>

                    {/* Red SoD Break Badge */}
                    {isHot && (
                      <g>
                        <rect
                          x={n.x + n.w - 86}
                          y={n.y - 9}
                          width="78"
                          height="17"
                          rx="5"
                          fill="#e11d48"
                        />
                        <text
                          x={n.x + n.w - 47}
                          y={n.y + 2.5}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="8"
                          fontWeight="900"
                          fontFamily="monospace"
                        >
                          SoD / BREAK
                        </text>
                      </g>
                    )}

                    {/* Pinned Findings Count Badge */}
                    {n.pinnedFindings.length > 0 && (
                      <g>
                        <circle
                          cx={n.x + n.w - 14}
                          cy={n.y + n.h - 14}
                          r="11"
                          fill={isHot ? '#f43f5e' : '#0284c7'}
                          stroke="#ffffff"
                          strokeWidth="1.2"
                        />
                        <text
                          x={n.x + n.w - 14}
                          y={n.y + n.h - 10.5}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="9.5"
                          fontWeight="900"
                          fontFamily="monospace"
                        >
                          {n.pinnedFindings.length}
                        </text>
                      </g>
                    )}

                    <text
                      x={n.x + 10}
                      y={n.y + 39}
                      fill="#ffffff"
                      fontSize="11.5"
                      fontWeight="800"
                    >
                      {n.title.length > 30 ? `${n.title.slice(0, 29)}…` : n.title}
                    </text>
                    <text
                      x={n.x + 10}
                      y={n.y + 54}
                      fill="#94a3b8"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {n.actorOrSystem.length > 36
                        ? `${n.actorOrSystem.slice(0, 35)}…`
                        : n.actorOrSystem}
                    </text>

                    {showControls && n.controlLabel && (
                      <text
                        x={n.x + 10}
                        y={n.y + 70}
                        fill={isHot ? '#fda4af' : '#34d399'}
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        {n.controlLabel.length > 36
                          ? `${n.controlLabel.slice(0, 35)}…`
                          : n.controlLabel}
                      </text>
                    )}

                    {showVolumes && (
                      <text
                        x={n.x + 10}
                        y={n.y + 87}
                        fill="#fde68a"
                        fontSize="9"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        {n.volumeLabel.length > 32
                          ? `${n.volumeLabel.slice(0, 31)}…`
                          : n.volumeLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {/* CLICKED NODE INSPECTOR PANEL (Findings, SoD Reason, Clickable Refs & Report Link) */}
        {selectedNode && (
          <div className="xl:col-span-4 rounded-2xl border border-amber-400/40 bg-slate-900/85 p-4 space-y-3.5 max-h-[630px] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 font-bold">
                  {selectedNode.cycle} · {selectedNode.lane}
                </span>
                <h3 className="text-sm font-extrabold text-white mt-1">{selectedNode.title}</h3>
                <p className="text-xs font-mono text-slate-400">{selectedNode.actorOrSystem}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded border border-slate-700"
              >
                Close
              </button>
            </div>

            {selectedNode.sodBreak && selectedNode.sodReason && (
              <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 p-3 text-xs text-rose-100 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold uppercase text-rose-300 text-[10px] font-mono">
                    Red SoD / Control Break Flagged
                  </div>
                  <p className="mt-0.5">{selectedNode.sodReason}</p>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs space-y-1">
              <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">
                Transaction Volume &amp; Control
              </div>
              <div className="text-white font-semibold">{selectedNode.volumeLabel}</div>
              {selectedNode.controlLabel && (
                <div className="text-emerald-300 font-mono text-[11px]">{selectedNode.controlLabel}</div>
              )}
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase text-amber-300 font-bold mb-1.5">
                Pinned Findings ({selectedNode.pinnedFindings.length})
              </div>
              {selectedNode.pinnedFindings.length === 0 ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  No material exceptions pinned to this node.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedNode.pinnedFindings.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-xl border border-slate-700 bg-slate-950/85 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="text-rose-300 font-bold">
                          {f.id} · {f.severity.toUpperCase()}
                        </span>
                        {f.amount > 0 && (
                          <span className="text-amber-300 font-bold">
                            €{f.amount.toLocaleString('en-US')}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-white">{f.title}</div>
                      <p className="text-slate-300 text-[11px] leading-snug">{f.source_excerpt}</p>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {f.evidence_refs.map((ref) => (
                          <button
                            key={ref}
                            type="button"
                            onClick={() => onOpenEvidence(ref)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 font-mono text-[10px] text-cyan-200"
                          >
                            {ref} <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedNode.evidenceRefs.length > 0 && (
              <div>
                <div className="font-mono text-[10px] uppercase text-slate-400 font-bold mb-1.5">
                  Primary Source Citations for Node
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedNode.evidenceRefs.map((ref) => (
                    <button
                      key={ref}
                      type="button"
                      onClick={() => onOpenEvidence(ref)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 hover:border-cyan-400 border border-slate-700 font-mono text-[10.5px] text-cyan-300"
                    >
                      {ref} <ExternalLink className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {onOpenReport && (
              <button
                type="button"
                onClick={onOpenReport}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 py-2 text-xs font-extrabold text-slate-950"
              >
                <FileText className="w-3.5 h-3.5" /> Jump to Sign-Off Report &amp; PDF Export →
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
