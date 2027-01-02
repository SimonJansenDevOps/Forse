import fs from 'node:fs';
import path from 'node:path';
import type { BotRoleId } from '../../shared/schemas.js';

/**
 * Maps every Forse bot & reviewer role to its dedicated versioned instruction file
 * inside `bot-instructions/` (24 files) + `FORSE-BOT-INSTRUCTIONS-FULL.md`.
 */
export const BOT_INSTRUCTION_FILE_MAP: Record<BotRoleId, string> = {
  team_leader: 'leader.md',
  confirmation_bot: 'confirmation.md',
  planning_risk: 'risk.md',
  completeness: 'completeness.md',
  business_process_understanding: 'p2p-controls.md',
  process_audit: 'process-audit.md',
  o2c_worker: 'o2c.md',
  je_anomaly: 'je.md',
  consolidation: 'consolidation.md',
  cash_flow: 'cash-flow.md',
  cash_audit: 'cash.md',
  low_cpi_sales: 'low-cpi.md',
  low_cpi_purchases: 'low-cpi.md',
  inventory_audit: 'inventory-manufacturing.md',
  personnel_payroll: 'payroll.md',
  extra_doc_evaluator: 'completeness.md',
  ma_contract: 'contract.md',
  internal_control: 'p2p-controls.md',
  diagram_builder: 'diagram.md',
  fs_math_checker: 'fs-cast.md',
  fs_cast_call_checker: 'fs-notes.md',
  fs_outlook_analyst: 'ratios.md',
  fraud_consideration: 'fraud.md',
  reviewer_planning_risk: 'reviewer.md',
  reviewer_completeness: 'reviewer.md',
  reviewer_business_process_understanding: 'reviewer.md',
  reviewer_process_audit: 'reviewer.md',
  o2c_reviewer: 'reviewer.md',
  reviewer_je_anomaly: 'reviewer.md',
  reviewer_consolidation: 'reviewer.md',
  reviewer_cash_flow: 'reviewer.md',
  reviewer_cash_audit: 'reviewer.md',
  reviewer_low_cpi_sales: 'reviewer.md',
  reviewer_low_cpi_purchases: 'reviewer.md',
  reviewer_inventory_audit: 'reviewer.md',
  reviewer_personnel_payroll: 'reviewer.md',
  reviewer_extra_doc_evaluator: 'reviewer.md',
  reviewer_ma_contract: 'reviewer.md',
  reviewer_internal_control: 'reviewer.md',
  reviewer_diagram_builder: 'reviewer.md',
  reviewer_fs_math_checker: 'reviewer.md',
  reviewer_fs_cast_call_checker: 'reviewer.md',
  reviewer_fs_outlook_analyst: 'reviewer.md',
  reviewer_fraud_consideration: 'reviewer.md',
  // Canonical v4 Tier 1 + Tier 2 workers & paired blind reviewers (22 verbatim files)
  fixed_assets_audit: 'fixed-assets.md',
  reviewer_fixed_assets_audit: 'fixed-assets-reviewer.md',
  loans_audit: 'loans.md',
  reviewer_loans_audit: 'loans-reviewer.md',
  tax_audit: 'tax.md',
  reviewer_tax_audit: 'tax-reviewer.md',
  equity_audit: 'equity.md',
  reviewer_equity_audit: 'equity-reviewer.md',
  provisions_audit: 'provisions.md',
  reviewer_provisions_audit: 'provisions-reviewer.md',
  leases_audit: 'leases.md',
  reviewer_leases_audit: 'leases-reviewer.md',
  related_parties_audit: 'related-parties.md',
  reviewer_related_parties_audit: 'related-parties-reviewer.md',
  investment_audit: 'investment.md',
  reviewer_investment_audit: 'investment-reviewer.md',
  intangible_assets_audit: 'intangible-assets.md',
  reviewer_intangible_assets_audit: 'intangible-assets-reviewer.md',
  other_expenses_audit: 'other-expenses.md',
  reviewer_other_expenses_audit: 'other-expenses-reviewer.md',
  close_reporting_audit: 'close-reporting.md',
  reviewer_close_reporting_audit: 'close-reporting-reviewer.md',
  coordinator: 'coordinator.md',
  risk_identifier: 'risk.md',
  double_checker: 'risk.md',
  final_reviewer: 'final-reviewer.md',
  improver_bot: 'self-improver.md',
};

export interface LoadedBotInstructionFile {
  role: BotRoleId;
  filename: string;
  relative_path: string;
  version: string;
  content: string;
  full_doc_excerpt: string;
}

export function getBotInstructionDir(rootDir = process.cwd()): string {
  return path.resolve(rootDir, 'bot-instructions');
}

export function listBotInstructionFiles(rootDir = process.cwd()): string[] {
  const dir = getBotInstructionDir(rootDir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort();
}

export function readFullInstructionsDoc(rootDir = process.cwd()): string {
  const fullPath = path.resolve(rootDir, 'FORSE-BOT-INSTRUCTIONS-FULL.md');
  if (!fs.existsSync(fullPath)) return '';
  return fs.readFileSync(fullPath, 'utf-8');
}

function parseVersionFromMarkdown(content: string): string {
  const header = content.split(/\r?\n/).slice(0, 5).join(' ');
  const v2 = header.match(/Version:\*\*\s*(\d+(?:\.\d+)*)/i);
  if (v2) {
    return v2[1].includes('.') ? `v${v2[1]}` : `v${v2[1]}.0`;
  }
  const m = header.match(/\bv(\d+(?:\.\d+)*)\b/i);
  if (m) {
    const v = m[1].includes('.') ? `v${m[1]}` : `v${m[1]}.0`;
    return v;
  }
  return 'v1.0';
}

export function loadInstructionFileForRole(
  role: BotRoleId,
  rootDir = process.cwd(),
): LoadedBotInstructionFile {
  const filename = BOT_INSTRUCTION_FILE_MAP[role] ?? 'reviewer.md';
  const dir = getBotInstructionDir(rootDir);
  const fullPath = path.join(dir, filename);
  const fullDoc = readFullInstructionsDoc(rootDir);

  let content = '';
  if (fs.existsSync(fullPath)) {
    content = fs.readFileSync(fullPath, 'utf-8').trim();
  } else {
    content = `# ${role} v1\nCommon guardrails: refs document/page/row, deterministic first, missing escalate, design vs operating, reviewer independent, human sign-off, ground truth hidden.`;
  }

  const version = parseVersionFromMarkdown(content);
  const sectionKey = filename.replace(/\.md$/i, '').replace(/-/g, ' ');
  const fullLines = fullDoc.split(/\r?\n/);
  const matchedLine =
    fullLines.find((l) => l.toLowerCase().startsWith(sectionKey.split(' ')[0])) ??
    fullLines[1] ??
    '';

  return {
    role,
    filename,
    relative_path: `bot-instructions/${filename}`,
    version,
    content,
    full_doc_excerpt: matchedLine.trim(),
  };
}

/**
 * Safely writes an updated versioned instruction to ONE single file in `bot-instructions/`
 * ONLY after human activation (never called during proposal generation!).
 * Saves the previous file into `bot-instructions/.versions/` for 1-click rollback.
 */
export function writeVersionedInstructionFile(opts: {
  role: BotRoleId;
  version: string;
  instructionText: string;
  activatedBy: string;
  rootDir?: string;
}): { relativePath: string; backupPath: string | null } {
  const rootDir = opts.rootDir ?? process.cwd();
  const filename = BOT_INSTRUCTION_FILE_MAP[opts.role] ?? 'reviewer.md';
  const dir = getBotInstructionDir(rootDir);
  fs.mkdirSync(dir, { recursive: true });
  const targetPath = path.join(dir, filename);
  let backupPath: string | null = null;

  if (fs.existsSync(targetPath)) {
    const versionsDir = path.join(dir, '.versions');
    fs.mkdirSync(versionsDir, { recursive: true });
    const prevContent = fs.readFileSync(targetPath, 'utf-8');
    const prevVer = parseVersionFromMarkdown(prevContent);
    backupPath = path.join(versionsDir, `${filename.replace(/\.md$/, '')}.${prevVer}.md`);
    fs.writeFileSync(backupPath, prevContent, 'utf-8');
  }

  const slug = filename.replace(/\.md$/, '');
  const formatted = [
    `# ${slug} ${opts.version}`,
    `<!-- Activated by ${opts.activatedBy} at ${new Date().toISOString()} -->`,
    opts.instructionText.trim(),
    '',
  ].join('\n');
  fs.writeFileSync(targetPath, formatted, 'utf-8');

  return {
    relativePath: `bot-instructions/${filename}`,
    backupPath,
  };
}
