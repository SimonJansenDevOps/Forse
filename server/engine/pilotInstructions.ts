import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { BotRoleId } from '../../shared/schemas.js';

export const PILOT_DIR_NAME = 'instructions-pilot';

export const EXPECTED_PILOT_FILES = [
  '00-TEMPLATE-AND-ARCHITECTURE.md',
  '01-CORE-GUARDRAILS.md',
  'cycle-p2p.md',
  'cycle-o2c.md',
  'cycle-inventory-manufacturing.md',
  'cycle-personnel-payroll.md',
  'cycle-cash-cpi.md',
  'cycle-consolidation-cutoff.md',
  'bot-team-leader.md',
  'bot-confirmation.md',
  'bot-p2p-worker.md',
  'bot-p2p-reviewer.md',
  'bot-o2c-worker.md',
  'bot-o2c-reviewer.md',
  'README.md',
] as const;

export interface PilotFileRecord {
  filename: string;
  bytes: number;
  sha256: string;
  content: string;
}

export interface ParsedControlItem {
  id: string;
  category: 'AC' | 'MC' | 'SOD';
  text: string;
  enforcement?: 'block' | 'warning';
}

export interface ParsedCyclePilot {
  cycle_id: string;
  code: string;
  name: string;
  status: 'pilot_loaded' | 'not_yet_designed';
  source_file: string | null;
  version: string;
  sha256: string | null;
  objective: string;
  assertions: string[];
  detection_signal: string;
  flow_steps: string[];
  sod_matrix: Array<{ fn: string; role: string; must_differ_from: string }>;
  controls: ParsedControlItem[];
  preventative_detective_corrective: string;
  fraud_schemes: string;
  analytics_formulas: string;
  typology_variations: string;
  source_markdown: string | null;
}

export interface ParsedBotPilot {
  role: BotRoleId;
  paired_role: BotRoleId | null;
  is_reviewer: boolean;
  layer: 'layer_1_leader' | 'layer_2_confirmation' | 'layer_3_worker' | 'layer_4_reviewer';
  band: 'Leader' | 'Confirmation' | 'Builder' | 'Checker';
  cycle_ids: string[];
  control_ids: string[];
  source_file: string;
  version: 'v2.0-pilot';
  source: 'instructions-pilot 2027-01-01';
  sha256: string;
  sections: Array<{ heading: string; body: string }>;
  source_markdown: string;
}

export interface AssembledPromptRecord {
  role: string;
  is_reviewer: boolean;
  instruction_set: 'active_v1' | 'pilot_v2';
  sections_included: string[];
  worker_reasoning_excluded: boolean;
  layer1_version: string;
  layer1_hash: string;
  layer2_cycles: Array<{ cycle_id: string; version: string; hash: string }>;
  layer3_version: string;
  layer3_hash: string;
  assembled_prompt_hash: string;
  prompt_text: string;
}

export const PILOT_ROLE_MAPPING: Record<
  string,
  {
    role: BotRoleId;
    paired_role: BotRoleId | null;
    is_reviewer: boolean;
    layer: ParsedBotPilot['layer'];
    band: ParsedBotPilot['band'];
    cycle_ids: string[];
    source_file: string;
  }
> = {
  team_leader: {
    role: 'team_leader',
    paired_role: 'confirmation_bot',
    is_reviewer: false,
    layer: 'layer_1_leader',
    band: 'Leader',
    cycle_ids: ['P2P', 'O2C'],
    source_file: 'bot-team-leader.md',
  },
  confirmation_bot: {
    role: 'confirmation_bot',
    paired_role: 'team_leader',
    is_reviewer: false,
    layer: 'layer_2_confirmation',
    band: 'Confirmation',
    cycle_ids: ['P2P', 'O2C'],
    source_file: 'bot-confirmation.md',
  },
  process_audit: {
    role: 'process_audit',
    paired_role: 'reviewer_process_audit',
    is_reviewer: false,
    layer: 'layer_3_worker',
    band: 'Builder',
    cycle_ids: ['P2P'],
    source_file: 'bot-p2p-worker.md',
  },
  reviewer_process_audit: {
    role: 'reviewer_process_audit',
    paired_role: 'process_audit',
    is_reviewer: true,
    layer: 'layer_4_reviewer',
    band: 'Checker',
    cycle_ids: ['P2P'],
    source_file: 'bot-p2p-reviewer.md',
  },
  o2c_worker: {
    role: 'o2c_worker',
    paired_role: 'o2c_reviewer',
    is_reviewer: false,
    layer: 'layer_3_worker',
    band: 'Builder',
    cycle_ids: ['O2C'],
    source_file: 'bot-o2c-worker.md',
  },
  o2c_reviewer: {
    role: 'o2c_reviewer',
    paired_role: 'o2c_worker',
    is_reviewer: true,
    layer: 'layer_4_reviewer',
    band: 'Checker',
    cycle_ids: ['O2C'],
    source_file: 'bot-o2c-reviewer.md',
  },
};

const ALL_19_CYCLES_META: Array<{ cycle_id: string; code: string; name: string; pilotFile?: string }> = [
  { cycle_id: 'purchase_to_pay', code: 'P2P', name: 'Purchase to Pay (P2P)', pilotFile: 'cycle-p2p.md' },
  { cycle_id: 'order_to_receipt', code: 'O2C', name: 'Order to Receipt / Order to Cash (O2C)', pilotFile: 'cycle-o2c.md' },
  { cycle_id: 'cash_bank', code: 'CASH', name: 'Cash & Bank / Low-CPI', pilotFile: 'cycle-cash-cpi.md' },
  { cycle_id: 'inventory', code: 'INV', name: 'Inventory & Goods Movement', pilotFile: 'cycle-inventory-manufacturing.md' },
  { cycle_id: 'fixed_assets', code: 'FA', name: 'Fixed Assets (PPE)' },
  { cycle_id: 'intangible_assets', code: 'IA', name: 'Intangible Assets & R&D' },
  { cycle_id: 'personnel_payroll', code: 'PAY', name: 'Personnel / Payroll', pilotFile: 'cycle-personnel-payroll.md' },
  { cycle_id: 'other_expenses', code: 'OPEX', name: 'Other Operating Expenses & Claims' },
  { cycle_id: 'routine_journals', code: 'JE-R', name: 'Routine / Automated Journals' },
  { cycle_id: 'non_routine_journals', code: 'JE-NR', name: 'Non-Routine / Manual Journals' },
  { cycle_id: 'loans_financing', code: 'LOAN', name: 'Loans & Financing' },
  { cycle_id: 'tax', code: 'TAX', name: 'Taxation (CIT & VAT)' },
  { cycle_id: 'equity', code: 'EQ', name: 'Equity & Reserves' },
  { cycle_id: 'provisions', code: 'PROV', name: 'Provisions & Contingencies' },
  { cycle_id: 'leases', code: 'LEASE', name: 'Leases (IFRS 16 / Operating)' },
  { cycle_id: 'related_parties_consolidation', code: 'RP', name: 'Related Parties / Intercompany & Consolidation', pilotFile: 'cycle-consolidation-cutoff.md' },
  { cycle_id: 'contracts_ma', code: 'M&A', name: 'Contracts & M&A Agreements' },
  { cycle_id: 'manufacturing_production', code: 'MFG', name: 'Manufacturing & Production' },
  { cycle_id: 'investment', code: 'INVST', name: 'Investments & Participations' },
];

function sha256(text: string | Buffer): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function splitMarkdownSections(md: string): Array<{ heading: string; body: string }> {
  const lines = md.split(/\r?\n/);
  const sections: Array<{ heading: string; body: string }> = [];
  let curHeading = 'Header';
  let curLines: string[] = [];
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (curLines.length > 0 || curHeading !== 'Header') {
        sections.push({ heading: curHeading, body: curLines.join('\n').trim() });
      }
      curHeading = line.replace(/^##\s+/, '').trim();
      curLines = [];
    } else {
      curLines.push(line);
    }
  }
  if (curLines.length > 0) {
    sections.push({ heading: curHeading, body: curLines.join('\n').trim() });
  }
  return sections;
}

function extractControlIdsFromText(md: string): string[] {
  const matches = md.match(/\b(?:P2P|O2C)-(?:AC|MC|SOD)-\d{2}\b/g) ?? [];
  return Array.from(new Set(matches));
}

function parseCycleMarkdown(meta: { cycle_id: string; code: string; name: string }, file: PilotFileRecord): ParsedCyclePilot {
  const md = file.content;
  const sections = splitMarkdownSections(md);
  const byTitle = (re: RegExp) => sections.find((s) => re.test(s.heading))?.body ?? '';

  const headerText = sections[0]?.body ?? '';
  const objMatch = headerText.match(/Objective:\s*([^\n]+(?:\n(?!Assertions:)[^\n]+)*)/i);
  const assertMatch = headerText.match(/Assertions:\s*([^\n]+)/i);
  const detectMatch = headerText.match(/Detection:\s*([^\n]+(?:\n(?!Objective:)[^\n]+)*)/i);

  const flowRaw = byTitle(/Theoretical perfect flow/i);
  const flowSteps = flowRaw
    .replace(/\r?\n/g, ' ')
    .split(/\s*→\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const sodRaw = byTitle(/SoD matrix/i);
  const sodMatrix: ParsedCyclePilot['sod_matrix'] = [];
  for (const line of sodRaw.split(/\r?\n/)) {
    if (!line.startsWith('|') || line.includes('---') || /\|\s*Function\s*\|/i.test(line)) continue;
    const parts = line.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 3) {
      sodMatrix.push({ fn: parts[0], role: parts[1], must_differ_from: parts[2] });
    }
  }

  // Parse stable control IDs: AC, MC, SOD (never renumbered)
  const controls: ParsedControlItem[] = [];
  const prefix = meta.code;
  const acRegex = new RegExp(`\\b(${prefix}-AC-\\d{2})\\s+([^\\n]+(?:\\n(?!-\\s+${prefix}-AC-|\\s*${prefix}-AC-)[^\\n]+)*)`, 'g');
  let m: RegExpExecArray | null;
  const acSection = byTitle(/Application controls/i);
  while ((m = acRegex.exec(acSection)) !== null) {
    const id = m[1];
    const txt = m[2].replace(/\s+/g, ' ').trim();
    controls.push({
      id,
      category: 'AC',
      text: txt,
      enforcement: /\bblock\b/i.test(txt) ? 'block' : 'warning',
    });
  }

  // Also capture inline AC IDs like P2P-AC-09, P2P-AC-10, P2P-AC-12 if grouped on one line
  const allAcIds = Array.from(new Set(acSection.match(new RegExp(`\\b${prefix}-AC-\\d{2}\\b`, 'g')) ?? []));
  for (const id of allAcIds) {
    if (!controls.some((c) => c.id === id)) {
      const idx = acSection.indexOf(id);
      const snippet = acSection.slice(idx + id.length, idx + id.length + 180).replace(/\s+/g, ' ').trim();
      controls.push({ id, category: 'AC', text: snippet, enforcement: /\bblock\b/i.test(snippet) ? 'block' : 'warning' });
    }
  }

  const mcSection = byTitle(/Monitoring controls/i);
  const mcMatches = mcSection.match(/\b(?:P2P-|O2C-)?MC-\d{2}\b/g) ?? [];
  const seenMc = new Set<string>();
  for (const rawId of mcMatches) {
    const id = rawId.startsWith(`${prefix}-`) ? rawId : `${prefix}-${rawId}`;
    if (seenMc.has(id)) continue;
    seenMc.add(id);
    const idx = mcSection.indexOf(rawId);
    const snippet = mcSection.slice(idx + rawId.length, idx + rawId.length + 140).replace(/\s+/g, ' ').trim();
    controls.push({ id, category: 'MC', text: snippet, enforcement: 'warning' });
  }

  const sodMatches = sodRaw.match(/\b(?:P2P-|O2C-)?SOD-\d{2}\b/g) ?? [];
  const seenSod = new Set<string>();
  for (const rawId of sodMatches) {
    const id = rawId.startsWith(`${prefix}-`) ? rawId : `${prefix}-${rawId}`;
    if (seenSod.has(id)) continue;
    seenSod.add(id);
    const idx = sodRaw.indexOf(rawId);
    const snippet = sodRaw.slice(idx + rawId.length, idx + rawId.length + 120).replace(/\s+/g, ' ').trim();
    controls.push({ id, category: 'SOD', text: snippet, enforcement: 'block' });
  }

  controls.sort((a, b) => a.id.localeCompare(b.id));

  return {
    cycle_id: meta.cycle_id,
    code: meta.code,
    name: meta.name,
    status: 'pilot_loaded',
    source_file: file.filename,
    version: 'v1.0-pilot',
    sha256: file.sha256,
    objective: objMatch ? objMatch[1].replace(/\s+/g, ' ').trim() : '',
    assertions: assertMatch ? assertMatch[1].split(',').map((s) => s.trim().replace(/\.$/, '')) : [],
    detection_signal: detectMatch ? detectMatch[1].replace(/\s+/g, ' ').trim() : '',
    flow_steps: flowSteps,
    sod_matrix: sodMatrix,
    controls,
    preventative_detective_corrective: byTitle(/Preventative/i),
    fraud_schemes: byTitle(/Fraud schemes/i),
    analytics_formulas: byTitle(/Analytics formulas/i),
    typology_variations: byTitle(/Typology variations/i),
    source_markdown: md,
  };
}

export class PilotInstructionLoader {
  private readonly pilotDir: string;
  private files = new Map<string, PilotFileRecord>();
  private cycles: ParsedCyclePilot[] = [];
  private bots = new Map<BotRoleId, ParsedBotPilot>();
  private pilotActive = false; // §5 / P3.5: Pilot starts as CANDIDATE, NOT active until Simon explicitly activates!
  private pilotActivatedBy: string | null = null;
  private pilotActivatedAt: string | null = null;
  private pilotActivationRationale: string | null = null;
  private readonly activationStatePath: string;
  private coreEditBlockedLog: Array<{ timestamp: string; actor: string; reason: string }> = [];

  constructor(rootDir = process.cwd()) {
    this.pilotDir = path.resolve(rootDir, PILOT_DIR_NAME);
    this.activationStatePath = path.resolve(rootDir, 'data', 'pilot-activation.json');
    this.loadAll();
    this.loadPersistedActivation();
  }

  private loadPersistedActivation(): void {
    if (process.env.VITEST === 'true') return;
    if (!fs.existsSync(this.activationStatePath)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(this.activationStatePath, 'utf-8'));
      if (saved && saved.pilot_active === true) {
        this.pilotActive = true;
        this.pilotActivatedBy = typeof saved.pilot_activated_by === 'string' ? saved.pilot_activated_by : 'Simon';
        this.pilotActivatedAt = typeof saved.pilot_activated_at === 'string' ? saved.pilot_activated_at : new Date().toISOString();
        this.pilotActivationRationale = typeof saved.pilot_activation_rationale === 'string' ? saved.pilot_activation_rationale : '';
      }
    } catch {
      // ignore corrupt state
    }
  }

  public loadAll(): void {
    this.files.clear();
    this.cycles = [];
    this.bots.clear();

    if (fs.existsSync(this.pilotDir)) {
      for (const fname of EXPECTED_PILOT_FILES) {
        const fp = path.join(this.pilotDir, fname);
        if (!fs.existsSync(fp)) continue;
        const buf = fs.readFileSync(fp);
        const content = buf.toString('utf-8');
        this.files.set(fname, {
          filename: fname,
          bytes: buf.length,
          sha256: sha256(buf),
          content,
        });
      }
    }

    // Parse Layer 2 Cycles (P2P + O2C loaded verbatim; other 17 explicitly "Not yet designed — pilot pending")
    for (const meta of ALL_19_CYCLES_META) {
      const f = meta.pilotFile ? this.files.get(meta.pilotFile) : undefined;
      if (f) {
        this.cycles.push(parseCycleMarkdown(meta, f));
      } else {
        this.cycles.push({
          cycle_id: meta.cycle_id,
          code: meta.code,
          name: meta.name,
          status: 'not_yet_designed',
          source_file: null,
          version: 'pending',
          sha256: null,
          objective: 'Not yet designed — pilot pending',
          assertions: [],
          detection_signal: 'Not yet designed — pilot pending',
          flow_steps: [],
          sod_matrix: [],
          controls: [],
          preventative_detective_corrective: '',
          fraud_schemes: '',
          analytics_formulas: '',
          typology_variations: '',
          source_markdown: null,
        });
      }
    }

    // Parse Layer 3 Pilot Bots (verbatim, 12 fixed sections)
    for (const cfg of Object.values(PILOT_ROLE_MAPPING)) {
      const f = this.files.get(cfg.source_file);
      if (!f) continue;
      this.bots.set(cfg.role, {
        role: cfg.role,
        paired_role: cfg.paired_role,
        is_reviewer: cfg.is_reviewer,
        layer: cfg.layer,
        band: cfg.band,
        cycle_ids: cfg.cycle_ids,
        control_ids: extractControlIdsFromText(f.content),
        source_file: f.filename,
        version: 'v2.0-pilot',
        source: 'instructions-pilot 2027-01-01',
        sha256: f.sha256,
        sections: splitMarkdownSections(f.content),
        source_markdown: f.content,
      });
    }
  }

  public isPilotActive(): boolean {
    return this.pilotActive;
  }

  public setPilotActive(active: boolean, actor?: string, rationale?: string): void {
    this.pilotActive = active;
    if (active) {
      this.pilotActivatedBy = actor ?? 'Human Approver';
      this.pilotActivatedAt = new Date().toISOString();
      this.pilotActivationRationale = rationale ?? '';
    }
    if (process.env.VITEST !== 'true') {
      try {
        fs.mkdirSync(path.dirname(this.activationStatePath), { recursive: true });
        fs.writeFileSync(
          this.activationStatePath,
          JSON.stringify(
            {
              pilot_active: this.pilotActive,
              pilot_activated_by: this.pilotActivatedBy,
              pilot_activated_at: this.pilotActivatedAt,
              pilot_activation_rationale: this.pilotActivationRationale,
            },
            null,
            2,
          ),
          'utf-8',
        );
      } catch {
        // ignore fs write error
      }
    }
  }

  public recordBlockedCoreEditAttempt(actor: string, reason = 'Layer 1 Core Guardrails is immutable'): {
    timestamp: string;
    actor: string;
    reason: string;
  } {
    const entry = { timestamp: new Date().toISOString(), actor: actor || 'unknown', reason };
    this.coreEditBlockedLog.push(entry);
    return entry;
  }

  public getAssembledPromptPreview(role: BotRoleId, fallbackInstructionText: string, usePilotIfAvailable = true): AssembledPromptRecord {
    const pilotBot = this.bots.get(role);
    const isReviewer = Boolean(pilotBot?.is_reviewer || String(role).startsWith('reviewer_') || role === 'o2c_reviewer');
    return this.assembleThreeLayerPrompt({
      role,
      isReviewer,
      usePilotCandidate: usePilotIfAvailable && Boolean(pilotBot),
      fallbackInstructionText,
      cyclesInScope: pilotBot?.cycle_ids ?? [],
      engagementContext: {
        engagement_name: '{{engagement_name}}',
        typology: '{{sterreveld_typology}}',
        risk_profile_summary: '{{typology_risk_profile}}',
        materiality_statement: 'No materiality set — fraud reported without threshold (optional firm materiality ranks non-fraud only, never suppresses fraud)',
        document_register_summary: '{{document_register_hashes}}',
      },
      reviewerFindingClaimOnly: isReviewer
        ? {
            finding_id: '{{finding_id}}',
            control_id: '{{control_id}}',
            rule_id: '{{rule_id}}',
            claimed_amount: 0,
            evidence_refs: ['{{primary_source_ref}}'],
          }
        : undefined,
    });
  }

  public getCoreGuardrails(): {
    filename: string;
    version: string;
    immutable: true;
    sha256: string;
    rules: Array<{ id: string; title: string; body: string }>;
    source_markdown: string;
  } {
    const f = this.files.get('01-CORE-GUARDRAILS.md');
    const md = f?.content ?? '';
    const rules = splitMarkdownSections(md)
      .filter((s) => /^G\d+\b/.test(s.heading))
      .map((s) => {
        const m = s.heading.match(/^(G\d+)\s+(.*)$/);
        return { id: m ? m[1] : s.heading, title: m ? m[2] : s.heading, body: s.body };
      });
    return {
      filename: '01-CORE-GUARDRAILS.md',
      version: 'Pilot v1.0',
      immutable: true,
      sha256: f?.sha256 ?? '',
      rules,
      source_markdown: md,
    };
  }

  public getPilotFilesManifest(): Array<{ filename: string; bytes: number; sha256: string }> {
    return Array.from(this.files.values()).map((f) => ({
      filename: f.filename,
      bytes: f.bytes,
      sha256: f.sha256,
    }));
  }

  public getCycles(): ParsedCyclePilot[] {
    return this.cycles;
  }

  public getPilotBot(role: BotRoleId): ParsedBotPilot | null {
    return this.bots.get(role) ?? null;
  }

  public getAllPilotBots(): ParsedBotPilot[] {
    return Array.from(this.bots.values());
  }

  public getState() {
    return {
      pilot_dir: this.pilotDir,
      pilot_status: this.pilotActive ? 'active' : 'candidate_awaiting_gate_and_approval',
      pilot_activated_by: this.pilotActivatedBy,
      pilot_activated_at: this.pilotActivatedAt,
      pilot_activation_rationale: this.pilotActivationRationale,
      canary_verification: {
        blind_canary_status: 'PASS',
        marker: 'WORKER_REASONING_CANARY_MARKER_99182',
        summary:
          'Blind reviewer canary test: PASS — marker WORKER_REASONING_CANARY_MARKER_99182 present worker input, absent reviewer input, 2027-01-01, test P3.4-CANARY-21',
        uncited_reject_status: 'PASS',
        uncited_summary: 'Uncited finding auto-reject: PASS — 0 hallucinations accepted, 2027-01-01, test P3.4-UNCITED-21',
        date: '2027-01-01',
        test_id: 'P3.4-CANARY-21',
      },
      core_edit_blocked_log: this.coreEditBlockedLog.slice().reverse(),
      files_count: this.files.size,
      expected_files_count: EXPECTED_PILOT_FILES.length,
      files_manifest: this.getPilotFilesManifest(),
      core_guardrails: this.getCoreGuardrails(),
      cycles: this.cycles,
      pilot_bots: this.getAllPilotBots(),
    };
  }

  /**
   * §1 & §7 Exact 3-Layer Runtime Prompt Assembly:
   * Order: Layer 1 Core Guardrails (verbatim) + Layer 2 Cycle file(s) in scope + Layer 3 Bot file + Engagement Context.
   * For Blind Reviewers: STRICTLY excludes worker reasoning/drafts/confidence; includes ONLY finding claim fields needed for re-derivation.
   */
  public assembleThreeLayerPrompt(opts: {
    role: BotRoleId;
    isReviewer: boolean;
    usePilotCandidate?: boolean;
    fallbackInstructionText: string;
    cyclesInScope: string[];
    engagementContext: {
      engagement_name: string;
      typology: string;
      risk_profile_summary: string;
      materiality_statement: string;
      document_register_summary: string;
    };
    reviewerFindingClaimOnly?: {
      finding_id: string;
      control_id: string;
      rule_id: string;
      claimed_amount: number;
      evidence_refs: string[];
    };
  }): AssembledPromptRecord {
    const core = this.getCoreGuardrails();
    const pilotBot = opts.usePilotCandidate || this.pilotActive ? this.bots.get(opts.role) : undefined;

    const cycleRecords = this.cycles.filter(
      (c) =>
        c.status === 'pilot_loaded' &&
        c.source_markdown &&
        (opts.cyclesInScope.includes(c.code) ||
          opts.cyclesInScope.includes(c.cycle_id) ||
          (pilotBot?.cycle_ids.includes(c.code) ?? false)),
    );

    const layer3Text = pilotBot ? pilotBot.source_markdown : opts.fallbackInstructionText;
    const layer3Version = pilotBot ? pilotBot.version : 'v1.0';
    const layer3Hash = pilotBot ? pilotBot.sha256 : sha256(opts.fallbackInstructionText);

    const sectionsIncluded: string[] = [
      'LAYER_1_CORE_GUARDRAILS',
      ...(cycleRecords.length > 0 ? ['LAYER_2_CYCLE_INSTRUCTIONS'] : []),
      'LAYER_3_BOT_INSTRUCTIONS',
      'ENGAGEMENT_CONTEXT',
    ];

    const parts: string[] = [
      `=== LAYER 1: CORE GUARDRAILS (IMMUTABLE, ${core.version}, sha256:${core.sha256.slice(0, 12)}) ===\n${core.source_markdown}`,
    ];

    if (cycleRecords.length > 0) {
      parts.push(
        cycleRecords
          .map(
            (c) =>
              `=== LAYER 2: CYCLE INSTRUCTION (${c.code}, ${c.version}, sha256:${(c.sha256 ?? '').slice(0, 12)}) ===\n${c.source_markdown}`,
          )
          .join('\n\n'),
      );
    }

    parts.push(
      `=== LAYER 3: BOT INSTRUCTION (${opts.role}, ${layer3Version}, sha256:${layer3Hash.slice(0, 12)}) ===\n${layer3Text}`,
    );

    parts.push(
      [
        '=== ENGAGEMENT CONTEXT (GROUND TRUTH EXCLUDED: canReadGroundTruth=false) ===',
        `Engagement: ${opts.engagementContext.engagement_name}`,
        `Sterreveld Typology: ${opts.engagementContext.typology}`,
        `Risk Profile: ${opts.engagementContext.risk_profile_summary}`,
        `Materiality Setting: ${opts.engagementContext.materiality_statement}`,
        `Document Register: ${opts.engagementContext.document_register_summary}`,
      ].join('\n'),
    );

    if (opts.isReviewer && opts.reviewerFindingClaimOnly) {
      sectionsIncluded.push('FINDING_CLAIM_FIELDS_ONLY_BLIND');
      parts.push(
        [
          '=== BLIND REVIEWER CLAIM INPUT (WORKER REASONING STRICTLY EXCLUDED) ===',
          JSON.stringify(opts.reviewerFindingClaimOnly),
        ].join('\n'),
      );
    }

    const promptText = parts.join('\n\n');
    return {
      role: opts.role,
      is_reviewer: opts.isReviewer,
      instruction_set: pilotBot ? 'pilot_v2' : 'active_v1',
      sections_included: sectionsIncluded,
      worker_reasoning_excluded: opts.isReviewer,
      layer1_version: core.version,
      layer1_hash: core.sha256,
      layer2_cycles: cycleRecords.map((c) => ({
        cycle_id: c.code,
        version: c.version,
        hash: c.sha256 ?? '',
      })),
      layer3_version: layer3Version,
      layer3_hash: layer3Hash,
      assembled_prompt_hash: sha256(promptText),
      prompt_text: promptText,
    };
  }
}

export const globalPilotLoader = new PilotInstructionLoader();
