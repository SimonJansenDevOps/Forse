import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IdealSystemVersionRecord } from './idealSystem.js';
import { checkImmutableGuardrails } from './selfImprover.js';

export const MAX_INSTRUCTION_BACKUPS = 5;

export interface InstructionBackupEntry {
  id: string;
  version_label: string;
  created_at: string;
  ideal_system_version: string;
  scorecard_id: string | null;
  activated_by: string;
  reason: string;
  files: Array<{ filename: string; sha256: string }>;
  dir_path: string;
}

export interface BackupManifest {
  active_instruction_version: string;
  backups: InstructionBackupEntry[];
  prune_log: Array<{ timestamp: string; pruned_id: string; reason: string }>;
}

export interface IdealConversionCandidate {
  id: string;
  created_at: string;
  ideal_system_version: string;
  candidate_version: string;
  files: Array<{
    filename: string;
    cycle_id: string;
    control_ids: string[];
    old_content: string;
    new_content: string;
  }>;
  guardrail_check: { passed: boolean; violations: string[] };
  confirmation_verdict: 'agree' | 'disagree';
  confirmation_reason: string;
  status: 'candidate_ready' | 'guardrail_blocked' | 'activated';
}

const CYCLE_TO_FILE: Record<string, string> = {
  purchase_to_pay: 'p2p-controls.md',
  order_to_receipt: 'o2c.md',
  cash_bank: 'cash.md',
  inventory: 'inventory-manufacturing.md',
  manufacturing_production: 'inventory-manufacturing.md',
  non_routine_journals: 'je.md',
  routine_journals: 'je.md',
  related_parties_consolidation: 'consolidation.md',
  contracts_ma: 'contract.md',
  loans_financing: 'cash-flow.md',
};

export class InstructionBackupManager {
  private readonly instrDir: string;
  private readonly backupsDir: string;
  private readonly manifestPath: string;
  private manifest: BackupManifest;
  private seq = 0;

  constructor(rootDir = process.cwd()) {
    this.instrDir = path.resolve(rootDir, 'bot-instructions');
    this.backupsDir = path.join(this.instrDir, '.backups');
    this.manifestPath = path.join(this.backupsDir, 'manifest.json');
    this.manifest = this.loadManifest();
    this.seq = this.manifest.backups.length;
  }

  private loadManifest(): BackupManifest {
    if (fs.existsSync(this.manifestPath)) {
      try {
        return JSON.parse(fs.readFileSync(this.manifestPath, 'utf-8')) as BackupManifest;
      } catch {
        // fall through
      }
    }
    return {
      active_instruction_version: 'v1.0',
      backups: [],
      prune_log: [],
    };
  }

  private flush(): void {
    fs.mkdirSync(this.backupsDir, { recursive: true });
    fs.writeFileSync(this.manifestPath, JSON.stringify(this.manifest, null, 2), 'utf-8');
  }

  public getState() {
    return {
      active_instruction_version: this.manifest.active_instruction_version,
      backup_location: this.backupsDir,
      max_retained: MAX_INSTRUCTION_BACKUPS,
      backups: this.manifest.backups.slice().reverse(),
      prune_log: this.manifest.prune_log.slice().reverse(),
    };
  }

  public snapshotCurrentActive(opts: {
    idealSystemVersion: string;
    scorecardId: string | null;
    activatedBy: string;
    reason: string;
  }): InstructionBackupEntry {
    this.seq += 1;
    const id = `BKP-${Date.now()}-${String(this.seq).padStart(2, '0')}`;
    const snapDir = path.join(this.backupsDir, id);
    fs.mkdirSync(snapDir, { recursive: true });

    const files: Array<{ filename: string; sha256: string }> = [];
    if (fs.existsSync(this.instrDir)) {
      for (const f of fs.readdirSync(this.instrDir).filter((n) => n.endsWith('.md')).sort()) {
        const content = fs.readFileSync(path.join(this.instrDir, f), 'utf-8');
        fs.writeFileSync(path.join(snapDir, f), content, 'utf-8');
        files.push({
          filename: f,
          sha256: crypto.createHash('sha256').update(content).digest('hex').slice(0, 16),
        });
      }
    }

    const entry: InstructionBackupEntry = {
      id,
      version_label: this.manifest.active_instruction_version,
      created_at: new Date().toISOString(),
      ideal_system_version: opts.idealSystemVersion,
      scorecard_id: opts.scorecardId,
      activated_by: opts.activatedBy,
      reason: opts.reason,
      files,
      dir_path: snapDir,
    };

    this.manifest.backups.push(entry);

    // Enforce strict max 5 backups retention — prune oldest with audit log!
    while (this.manifest.backups.length > MAX_INSTRUCTION_BACKUPS) {
      const oldest = this.manifest.backups.shift()!;
      try {
        if (fs.existsSync(oldest.dir_path)) {
          fs.rmSync(oldest.dir_path, { recursive: true, force: true });
        }
      } catch {
        // ignore fs cleanup error
      }
      this.manifest.prune_log.push({
        timestamp: new Date().toISOString(),
        pruned_id: oldest.id,
        reason: `Pruned oldest backup (${oldest.version_label}) to maintain max ${MAX_INSTRUCTION_BACKUPS} backups.`,
      });
    }

    this.flush();
    return entry;
  }

  public convertIdealSystemToCandidate(
    idealRecord: IdealSystemVersionRecord,
    customExtraText?: string,
  ): IdealConversionCandidate {
    const grouped = new Map<string, { cycleIds: string[]; controlIds: string[]; bullets: string[] }>();

    for (const cycle of idealRecord.cycles) {
      const fname = CYCLE_TO_FILE[cycle.id] ?? 'process-audit.md';
      const cur = grouped.get(fname) ?? { cycleIds: [], controlIds: [], bullets: [] };
      cur.cycleIds.push(cycle.id);
      for (const ctrl of cycle.application_controls.filter((c) => c.status === 'active')) {
        cur.controlIds.push(ctrl.id);
        cur.bullets.push(`- [${ctrl.id}] (${ctrl.assertion}, ${ctrl.enforcement}): ${ctrl.rule_tolerance}`);
      }
      grouped.set(fname, cur);
    }

    const curMinor = Number(this.manifest.active_instruction_version.replace(/^v\d+\./, '')) || 0;
    const candidateVersion = `v1.${curMinor + 1}`;
    const files: IdealConversionCandidate['files'] = [];
    const allViolations: string[] = [];

    for (const [filename, info] of grouped) {
      const fp = path.join(this.instrDir, filename);
      const oldContent = fs.existsSync(fp) ? fs.readFileSync(fp, 'utf-8').trim() : `# ${filename} v1`;
      const slug = filename.replace(/\.md$/, '');
      const newContent = [
        `# ${slug} ${candidateVersion} (Ideal System ${idealRecord.version})`,
        'Common guardrails: refs document/page/sheet/row/line, deterministic first, missing escalate, design vs operating separate, reviewer independent, human sign-off, ground truth hidden.',
        `Traceable Ideal System Control IDs: ${info.controlIds.join(', ')}`,
        ...info.bullets.slice(0, 8),
        ...(customExtraText ? [customExtraText] : []),
      ].join('\n');

      const gc = checkImmutableGuardrails(newContent);
      if (!gc.passed) allViolations.push(...gc.violations.map((v) => `${filename}: ${v}`));

      files.push({
        filename,
        cycle_id: info.cycleIds.join(', '),
        control_ids: info.controlIds,
        old_content: oldContent,
        new_content: newContent,
      });
    }

    const passed = allViolations.length === 0;
    return {
      id: `CONV-${Date.now()}`,
      created_at: new Date().toISOString(),
      ideal_system_version: idealRecord.version,
      candidate_version: candidateVersion,
      files,
      guardrail_check: { passed, violations: allViolations },
      confirmation_verdict: passed ? 'agree' : 'disagree',
      confirmation_reason: passed
        ? `Confirmation Bot AGREES: Candidate generated from Ideal System ${idealRecord.version} cites ${files.reduce((s, f) => s + f.control_ids.length, 0)} active control IDs across ${files.length} instruction files with all immutable guardrails intact.`
        : `Confirmation Bot DISAGREES: Candidate violated immutable guardrails (${allViolations.join('; ')}). Blocked.`,
      status: passed ? 'candidate_ready' : 'guardrail_blocked',
    };
  }

  public activateCandidate(opts: {
    candidate: IdealConversionCandidate;
    scorecardId: string | null;
    activatedBy: string;
    reason: string;
    writeToDisk?: boolean;
  }): InstructionBackupEntry {
    if (!opts.candidate.guardrail_check.passed) {
      throw new Error(`Cannot activate blocked candidate: ${opts.candidate.guardrail_check.violations.join('; ')}`);
    }
    const backup = this.snapshotCurrentActive({
      idealSystemVersion: opts.candidate.ideal_system_version,
      scorecardId: opts.scorecardId,
      activatedBy: opts.activatedBy,
      reason: `Pre-activation backup before ${opts.candidate.candidate_version}: ${opts.reason}`,
    });

    if (opts.writeToDisk !== false) {
      fs.mkdirSync(this.instrDir, { recursive: true });
      for (const f of opts.candidate.files) {
        fs.writeFileSync(path.join(this.instrDir, f.filename), f.new_content + '\n', 'utf-8');
      }
    }
    this.manifest.active_instruction_version = opts.candidate.candidate_version;
    this.flush();
    return backup;
  }

  public restoreBackup(backupId: string, actor: string, writeToDisk = true): InstructionBackupEntry {
    const target = this.manifest.backups.find((b) => b.id === backupId);
    if (!target) throw new Error(`Backup ${backupId} not found`);

    // Back up current active first (counts toward max 5!)
    this.snapshotCurrentActive({
      idealSystemVersion: target.ideal_system_version,
      scorecardId: null,
      activatedBy: actor,
      reason: `Auto-backup before restoring ${target.id} (${target.version_label})`,
    });

    if (writeToDisk && fs.existsSync(target.dir_path)) {
      for (const f of fs.readdirSync(target.dir_path).filter((n) => n.endsWith('.md'))) {
        fs.copyFileSync(path.join(target.dir_path, f), path.join(this.instrDir, f));
      }
    }
    this.manifest.active_instruction_version = target.version_label;
    this.flush();
    return target;
  }
}
