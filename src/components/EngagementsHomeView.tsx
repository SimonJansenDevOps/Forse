import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Edit3,
  FolderOpen,
  Layers,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { EngagementSetup } from '@shared/schemas';
import { formatCostTooltip } from '@shared/p1Integrity';

export interface EngagementSessionRow {
  set_id: string;
  name: string;
  client: string;
  period: string;
  kind: 'builtin_testset' | 'uploaded_engagement';
  source?: 'recorded_test_run' | 'client_engagement';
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
  score_num?: number | null;
  score_tooltip?: string;
  signed: boolean;
  archived: boolean;
  author: string;
  last_modified: string;
  setup?: EngagementSetup;
  versions: Array<{
    version: number;
    run_id: string;
    started_at: string;
    status?: string;
    verdict: string;
    findings_count?: number;
    blocked_count?: number;
    fraud_rating?: string;
    fs_errors?: number;
    tokens: number;
    cost_eur: number;
    score_label?: string;
    replay_of_version?: number | null;
    ideal_system_version?: string;
    instruction_set_version?: string;
    signed: boolean;
  }>;
}

interface Props {
  sessions: EngagementSessionRow[];
  activeSetId: string | null;
  defaultMode: 'live_gemini' | 'recorded_fallback';
  erpConnectors: Array<{ id: string; name: string; region: string }>;
  onRefreshSessions: () => Promise<void>;
  onOpenEngagement: (session: EngagementSessionRow, versionRunId?: string) => Promise<void>;
  onSignOffEngagement: (session: EngagementSessionRow) => Promise<void>;
  onCreatedEngagement: (payload: any, autoRun: boolean) => void;
  onStartBatchRun: (setIds: string[], mode: 'live_gemini' | 'recorded_fallback') => Promise<void>;
}

type SortKey =
  | 'name'
  | 'last_version'
  | 'status'
  | 'verdict'
  | 'findings_count'
  | 'blocked_count'
  | 'fraud_rating'
  | 'fs_errors'
  | 'tokens'
  | 'cost_eur'
  | 'score_label';

const STERREVELD_OPTIONS = [
  { id: 'trading_wholesale_retail', label: 'Trading / Wholesale / Retail' },
  { id: 'manufacturing_industrial', label: 'Manufacturing / Industrial' },
  { id: 'services', label: 'Professional & Business Services' },
  { id: 'construction_project', label: 'Construction & Project-Based' },
  { id: 'agriculture', label: 'Agriculture & Primary Production' },
  { id: 'financial', label: 'Financial Services & Credit' },
  { id: 'transport_logistics', label: 'Transport & Logistics' },
  { id: 'hospitality', label: 'Hospitality & Leisure' },
  { id: 'it_software', label: 'IT / Software / SaaS' },
  { id: 'holding_group', label: 'Holding / Group Entity' },
  { id: 'mixed_other', label: 'Mixed / Other (explain in context)' },
];

const DOC_OPTIONS = [
  { id: 'report_pdf', label: 'Formal Sign-Off Report (PDF)' },
  { id: 'evidence_json', label: 'Full Run & Evidence State (JSON)' },
  { id: 'audit_pack', label: 'Executive Audit Pack & Verdicts (JSON)' },
  { id: 'source_docs', label: 'Source Documents Register (JSON)' },
];

const FORBIDDEN_GT_CLIENT_REGEX = /(?:ground[-_ ]?truth|expected[-_ ]?(?:answer|result|output|sheet)?|answer[-_ ]?key)/i;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const EngagementsHomeView: React.FC<Props> = ({
  sessions,
  activeSetId,
  defaultMode,
  onRefreshSessions,
  onOpenEngagement,
  onSignOffEngagement,
  onCreatedEngagement,
  onStartBatchRun,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [colFilters, setColFilters] = useState<Record<string, string>>({
    name: '',
    last_version: '',
    status: '',
    verdict: '',
    findings_count: '',
    blocked_count: '',
    fraud_rating: '',
    fs_errors: '',
    tokens: '',
    cost_eur: '',
    score_label: '',
  });
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; session: EngagementSessionRow } | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [downloadModal, setDownloadModal] = useState<{ setIds: string[]; title: string } | null>(null);
  const [selectedDocs, setSelectedDocs] = useState<string[]>(DOC_OPTIONS.map((d) => d.id));
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [batchRunsPerEng, setBatchRunsPerEng] = useState(1);
  const [batchMaxParallel, setBatchMaxParallel] = useState(3);
  const [batchInstrVersion, setBatchInstrVersion] = useState('active');
  const [renameTarget, setRenameTarget] = useState<{ setId: string; name: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EngagementSessionRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // §1 NEW ENGAGEMENT — ALL EMPTY BY DEFAULT (zero pre-filled values!)
  const [companyName, setCompanyName] = useState('');
  const [fiscalPeriod, setFiscalPeriod] = useState('');
  const [entityName, setEntityName] = useState('');
  const [industry, setIndustry] = useState('');
  const [country, setCountry] = useState('');
  const [reportingFramework, setReportingFramework] = useState('');
  const [currency, setCurrency] = useState('');
  const [matOverall, setMatOverall] = useState('');
  const [matPerf, setMatPerf] = useState('');
  const [matTol, setMatTol] = useState('');
  const [sigAccounts, setSigAccounts] = useState('');
  const [fraudRisks, setFraudRisks] = useState('');
  const [priorIssues, setPriorIssues] = useState('');
  const [dataSourceType, setDataSourceType] = useState<'manual_upload' | 'erp_connector'>('manual_upload');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{ incoming: File; existingName: string } | null>(null);
  const [createAutoRun, setCreateAutoRun] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetNewModalForm = () => {
    setCompanyName('');
    setFiscalPeriod('');
    setEntityName('');
    setIndustry('');
    setCountry('');
    setReportingFramework('');
    setCurrency('');
    setMatOverall('');
    setMatPerf('');
    setMatTol('');
    setSigAccounts('');
    setFraudRisks('');
    setPriorIssues('');
    setDataSourceType('manual_upload');
    setUploadFiles([]);
    setFileError(null);
    setDuplicatePrompt(null);
    setCreateAutoRun(false);
  };

  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = sessions.filter((s) => {
      if (!showArchived && s.archived) return false;
      if (q && !`${s.name} ${s.set_id} ${s.client} ${s.period} ${s.author}`.toLowerCase().includes(q)) return false;
      if (colFilters.name && !`${s.name} ${s.set_id} ${s.client}`.toLowerCase().includes(colFilters.name.toLowerCase())) return false;
      if (colFilters.last_version && !`v${s.last_version}`.toLowerCase().includes(colFilters.last_version.toLowerCase())) return false;
      if (colFilters.status && s.status !== colFilters.status) return false;
      if (colFilters.verdict && !s.verdict.toLowerCase().includes(colFilters.verdict.toLowerCase())) return false;
      if (colFilters.findings_count && s.findings_count < Number(colFilters.findings_count)) return false;
      if (colFilters.blocked_count && s.blocked_count < Number(colFilters.blocked_count)) return false;
      if (colFilters.fraud_rating && !s.fraud_rating.toLowerCase().includes(colFilters.fraud_rating.toLowerCase())) return false;
      if (colFilters.fs_errors && s.fs_errors < Number(colFilters.fs_errors)) return false;
      if (colFilters.tokens && s.tokens < Number(colFilters.tokens)) return false;
      if (colFilters.cost_eur && s.cost_eur < Number(colFilters.cost_eur)) return false;
      if (colFilters.score_label && !s.score_label.toLowerCase().includes(colFilters.score_label.toLowerCase())) return false;
      return true;
    });

    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av ?? '').localeCompare(String(bv ?? ''));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [sessions, search, showArchived, colFilters, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredAndSorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllOnPage = () => {
    const selectable = pageRows.filter((r) => !r.archived).map((r) => r.set_id);
    const allSelected = selectable.length > 0 && selectable.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !selectable.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...selectable])));
    }
  };

  const handleAddFiles = (incomingList: FileList | File[]) => {
    setFileError(null);
    const arr = Array.from(incomingList);
    const next: File[] = [...uploadFiles];
    const errors: string[] = [];

    for (const f of arr) {
      if (f.size > MAX_FILE_BYTES) {
        errors.push(`"${f.name}" exceeds 50 MB limit.`);
        continue;
      }
      if (FORBIDDEN_GT_CLIENT_REGEX.test(f.name)) {
        errors.push(`Ground-truth/expected-answer files must not be uploaded into Forse. Remove: ${f.name}`);
        continue;
      }
      const existing = next.find((x) => x.name === f.name);
      if (existing) {
        setDuplicatePrompt({ incoming: f, existingName: existing.name });
        continue;
      }
      next.push(f);
    }
    if (errors.length > 0) setFileError(errors.join(' '));
    setUploadFiles(next);
  };

  // §1.1 & §1.3 Live missing-fields computation
  const missingReasons = useMemo(() => {
    const m: string[] = [];
    if (!companyName.trim()) m.push('Engagement Name');
    if (!fiscalPeriod.trim()) m.push('Financial Year');
    if (dataSourceType === 'erp_connector') {
      m.push('ERP connector not yet available — upload files to continue');
    } else if (uploadFiles.length === 0) {
      m.push('data source (upload files or connect ERP)');
    }
    return m;
  }, [companyName, fiscalPeriod, dataSourceType, uploadFiles]);

  const forbiddenClientFiles = useMemo(
    () => uploadFiles.filter((f) => FORBIDDEN_GT_CLIENT_REGEX.test(f.name)).map((f) => f.name),
    [uploadFiles],
  );

  const canCreate = missingReasons.length === 0 && forbiddenClientFiles.length === 0 && !busy;

  const handleCreateEngagement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setBusy(true);
    setFileError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append(
        'setup',
        JSON.stringify({
          company_name: companyName.trim(),
          fiscal_period: fiscalPeriod.trim(),
          entity_name: entityName.trim() || null,
          industry: industry || null,
          country: country.trim() || null,
          reporting_framework: reportingFramework || null,
          currency: currency || null,
          materiality_overall: matOverall !== '' ? Number(matOverall) : null,
          materiality_performance: matPerf !== '' ? Number(matPerf) : null,
          materiality_tolerable: matTol !== '' ? Number(matTol) : null,
          significant_accounts: sigAccounts.trim() || null,
          fraud_risk_areas: fraudRisks.trim() || null,
          prior_year_issues: priorIssues.trim() || null,
          data_source_type: dataSourceType,
          erp_connector_id: null,
          author: '',
        }),
      );
      for (const f of uploadFiles) fd.append('files', f);

      const res = await fetch('/api/engagements/create', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setFileError(data.error || 'Could not create engagement');
        return;
      }
      setNewModalOpen(false);
      resetNewModalForm();
      onCreatedEngagement(data, createAutoRun);
      await onRefreshSessions();
      setFeedback(`Created engagement "${data.registered_set?.label}" (${data.registered_set?.id}). Optional fields left empty are stored as "not set" for Team Leader re-consideration.`);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSubmit = async () => {
    if (!downloadModal || selectedDocs.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/engagements/download-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setIds: downloadModal.setIds, docTypes: selectedDocs }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Download failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        downloadModal.setIds.length === 1
          ? `Forse-${downloadModal.setIds[0]}-documents.zip`
          : `Forse-Batch-${downloadModal.setIds.length}-Engagements.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setDownloadModal(null);
      setFeedback(`Downloaded ${selectedDocs.length} document type(s) for ${downloadModal.setIds.length} engagement(s).`);
    } catch (e) {
      setFeedback(`Download error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportScorecardCsv = () => {
    const chosen = sessions.filter((s) => selectedIds.includes(s.set_id));
    const headers = ['Set ID', 'Name', 'Period', 'Last Version', 'Status', 'Verdict', 'Findings', 'Blocked', 'Fraud Rating', 'FS Errors', 'Tokens', 'Cost EUR', 'Score'];
    const lines = [
      headers.join(','),
      ...chosen.map((s) =>
        [
          s.set_id,
          `"${s.name.replace(/"/g, '""')}"`,
          s.period,
          `v${s.last_version}`,
          s.status,
          s.verdict,
          s.findings_count,
          s.blocked_count,
          s.fraud_rating,
          s.fs_errors,
          s.tokens,
          s.cost_eur.toFixed(6),
          `"${s.score_label}"`,
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Forse-Scorecard-${chosen.length}-Engagements.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRenameSubmit = async () => {
    if (!renameTarget || !renameTarget.name.trim()) return;
    setBusy(true);
    try {
      await fetch(`/api/engagements/sets/${encodeURIComponent(renameTarget.setId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: renameTarget.name.trim() }),
      });
      setRenameTarget(null);
      await onRefreshSessions();
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async (s: EngagementSessionRow) => {
    await fetch(`/api/engagements/sets/${encodeURIComponent(s.set_id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived: !s.archived }),
    });
    await onRefreshSessions();
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await fetch(`/api/engagements/sets/${encodeURIComponent(deleteTarget.set_id)}`, { method: 'DELETE' });
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.set_id));
      setDeleteTarget(null);
      await onRefreshSessions();
    } finally {
      setBusy(false);
    }
  };

  const estBatchTokens = selectedIds.length * batchRunsPerEng * 24000;
  const estBatchCostEur = Number(((estBatchTokens / 1_000_000) * 0.16).toFixed(4));
  const totalPersistedVersions = sessions.reduce((acc, s) => acc + s.versions_count, 0);

  const SortIcon = ({ k }: { k: SortKey }) =>
    sortKey !== k ? (
      <ArrowUpDown className="w-3 h-3 opacity-40 inline ml-0.5" />
    ) : sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-amber-300 inline ml-0.5" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-300 inline ml-0.5" />
    );

  return (
    <div className="space-y-4">
      {/* TOP BAR */}
      <div className="rounded-2xl border border-amber-400/35 bg-slate-900/75 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-extrabold text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-300" /> Engagements — Audit Sessions ({filteredAndSorted.length} sets · {totalPersistedVersions} recorded runs)
          </h1>
          <p className="text-xs text-slate-400">
            Single home for all client engagements and test runs · Click chevron to expand version history · Right-click or use "…" for actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetNewModalForm();
              setNewModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f5c542] to-[#eab308] hover:brightness-110 px-4 py-2 text-xs font-extrabold text-slate-950"
          >
            <Plus className="w-4 h-4" /> New Engagement
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || busy}
            title={selectedIds.length === 0 ? 'Select at least 1 engagement checkbox to start a Batch Run' : 'Run selected engagements'}
            onClick={() => setBatchConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/60 bg-emerald-950/40 hover:bg-emerald-900/50 px-3.5 py-2 text-xs font-bold text-emerald-200 disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" /> Batch Run ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || busy}
            title={selectedIds.length === 0 ? 'Select at least 1 engagement checkbox to download' : 'Download selected engagements'}
            onClick={() =>
              setDownloadModal({
                setIds: selectedIds,
                title: `Batch Download (${selectedIds.length} Selected Engagement(s))`,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/60 bg-cyan-950/40 hover:bg-cyan-900/50 px-3.5 py-2 text-xs font-bold text-cyan-200 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> Batch Download ({selectedIds.length})
          </button>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleExportScorecardCsv}
              className="rounded-xl border border-slate-700 bg-slate-900 hover:border-cyan-400 px-3 py-2 text-xs font-bold text-slate-200"
            >
              Scorecard CSV
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-cyan-500/45 bg-cyan-950/35 px-4 py-2 text-xs text-cyan-100 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* GROUND TRUTH ISOLATION & SCORE CHECKS DEFINITION BANNER */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-mono text-emerald-300 font-semibold">
          Ground truth is test-mode only, bots cannot access it (canReadGroundTruth=false)
        </span>
        <span className="text-slate-400">
          <strong>Score checks:</strong> 1 check = 1 planted error / expected verdict in external ground truth (e.g. Set 6 = 1/1 hidden IBAN; Set 4 = 7/7 = 3 P2P + 4 FS).
        </span>
      </div>

      {/* SEARCH + ARCHIVE TOGGLE + SELECTION COUNT + PAGINATION */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search engagements…"
              className="rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-white w-72 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900"
            />
            Show archived
          </label>
          {selectedIds.length > 0 && (
            <span className="font-mono text-[11px] text-amber-300 flex items-center gap-2">
              {selectedIds.length} selected
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="underline text-slate-400 hover:text-white"
              >
                Clear selection
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
          <span>
            Page {safePage} / {totalPages} ({filteredAndSorted.length} engagements)
          </span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
          >
            <option value={15}>15 / page</option>
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {/* §2.1 13-COLUMN ENGAGEMENTS TABLE — ALWAYS RENDERS HEADERS EVEN WHEN EMPTY */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/85">
        <table className="w-full text-left text-[11px] font-mono">
          <thead className="bg-slate-900 text-[9.5px] uppercase text-slate-300 border-b border-slate-800">
            <tr>
              <th className="p-2.5 w-8">
                <input
                  type="checkbox"
                  aria-label="Select all visible engagements"
                  checked={
                    pageRows.filter((r) => !r.archived).length > 0 &&
                    pageRows.filter((r) => !r.archived).every((r) => selectedIds.includes(r.set_id))
                  }
                  onChange={toggleSelectAllOnPage}
                  className="rounded border-slate-600 bg-slate-950"
                />
              </th>
              <th className="p-2.5 cursor-pointer hover:text-amber-300" onClick={() => handleSort('name')}>
                Set name/ID <SortIcon k="name" />
              </th>
              <th className="p-2.5 cursor-pointer hover:text-amber-300" onClick={() => handleSort('last_version')}>
                Last version # <SortIcon k="last_version" />
              </th>
              <th className="p-2.5 cursor-pointer hover:text-amber-300" onClick={() => handleSort('status')}>
                Status <SortIcon k="status" />
              </th>
              <th className="p-2.5 cursor-pointer hover:text-amber-300" onClick={() => handleSort('verdict')}>
                Verdict <SortIcon k="verdict" />
              </th>
              <th className="p-2.5 text-right cursor-pointer hover:text-amber-300" onClick={() => handleSort('findings_count')}>
                Findings <SortIcon k="findings_count" />
              </th>
              <th className="p-2.5 text-right cursor-pointer hover:text-amber-300" onClick={() => handleSort('blocked_count')}>
                Blocked <SortIcon k="blocked_count" />
              </th>
              <th className="p-2.5 cursor-pointer hover:text-amber-300" onClick={() => handleSort('fraud_rating')}>
                Fraud Rating <SortIcon k="fraud_rating" />
              </th>
              <th className="p-2.5 text-right cursor-pointer hover:text-amber-300" onClick={() => handleSort('fs_errors')}>
                FS Errors <SortIcon k="fs_errors" />
              </th>
              <th className="p-2.5 text-right cursor-pointer hover:text-amber-300" onClick={() => handleSort('tokens')}>
                Tokens <SortIcon k="tokens" />
              </th>
              <th className="p-2.5 text-right cursor-pointer hover:text-amber-300" onClick={() => handleSort('cost_eur')}>
                Cost (€) <SortIcon k="cost_eur" />
              </th>
              <th className="p-2.5 cursor-pointer hover:text-amber-300" onClick={() => handleSort('score_label')}>
                Score <SortIcon k="score_label" />
              </th>
              <th className="p-2.5 text-right">Download</th>
            </tr>
            {/* Per-column filter row */}
            <tr className="bg-slate-950/90 border-b border-slate-800">
              <th className="p-1.5" />
              <th className="p-1.5">
                <input
                  value={colFilters.name}
                  onChange={(e) => setColFilters((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Filter name/ID…"
                  className="w-full rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  value={colFilters.last_version}
                  onChange={(e) => setColFilters((p) => ({ ...p, last_version: e.target.value }))}
                  placeholder="v#"
                  className="w-14 rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <select
                  value={colFilters.status}
                  onChange={(e) => setColFilters((p) => ({ ...p, status: e.target.value }))}
                  className="w-full rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[10px] text-white"
                >
                  <option value="">All</option>
                  <option value="draft">Draft</option>
                  <option value="running">Running</option>
                  <option value="awaiting_signoff">Awaiting Sign-off</option>
                  <option value="signed_off">Signed Off</option>
                  <option value="failed">Failed</option>
                </select>
              </th>
              <th className="p-1.5">
                <input
                  value={colFilters.verdict}
                  onChange={(e) => setColFilters((p) => ({ ...p, verdict: e.target.value }))}
                  placeholder="Verdict…"
                  className="w-full rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  type="number"
                  min={0}
                  value={colFilters.findings_count}
                  onChange={(e) => setColFilters((p) => ({ ...p, findings_count: e.target.value }))}
                  placeholder="≥"
                  className="w-12 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  type="number"
                  min={0}
                  value={colFilters.blocked_count}
                  onChange={(e) => setColFilters((p) => ({ ...p, blocked_count: e.target.value }))}
                  placeholder="≥"
                  className="w-12 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  value={colFilters.fraud_rating}
                  onChange={(e) => setColFilters((p) => ({ ...p, fraud_rating: e.target.value }))}
                  placeholder="Fraud…"
                  className="w-full rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  type="number"
                  min={0}
                  value={colFilters.fs_errors}
                  onChange={(e) => setColFilters((p) => ({ ...p, fs_errors: e.target.value }))}
                  placeholder="≥"
                  className="w-12 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  type="number"
                  min={0}
                  value={colFilters.tokens}
                  onChange={(e) => setColFilters((p) => ({ ...p, tokens: e.target.value }))}
                  placeholder="≥ tok"
                  className="w-16 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  type="number"
                  min={0}
                  step="0.001"
                  value={colFilters.cost_eur}
                  onChange={(e) => setColFilters((p) => ({ ...p, cost_eur: e.target.value }))}
                  placeholder="≥ €"
                  className="w-14 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5">
                <input
                  value={colFilters.score_label}
                  onChange={(e) => setColFilters((p) => ({ ...p, score_label: e.target.value }))}
                  placeholder="Score…"
                  className="w-16 rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[10px] text-white"
                />
              </th>
              <th className="p-1.5" />
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-800/70">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={13} className="p-10 text-center font-sans">
                  <FolderOpen className="w-9 h-9 text-amber-300/70 mx-auto mb-2" />
                  <p className="text-sm font-bold text-white">No engagements yet</p>
                  <p className="text-xs text-slate-400 mt-1 mb-3">
                    Create your first engagement by providing a Name, Financial Year, and uploading engagement files.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      resetNewModalForm();
                      setNewModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-extrabold text-slate-950"
                  >
                    <Plus className="w-4 h-4" /> + New Engagement
                  </button>
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                const checked = selectedIds.includes(row.set_id);
                const isActive = activeSetId === row.set_id;
                const expanded = expandedIds.includes(row.set_id);
                return (
                  <React.Fragment key={row.set_id}>
                    <tr
                      onClick={() => void onOpenEngagement(row)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setCtxMenu({ x: e.clientX, y: e.clientY, session: row });
                      }}
                      className={`cursor-pointer transition ${
                        row.archived
                          ? 'opacity-55 bg-slate-950/60 hover:bg-slate-900/50'
                          : isActive
                            ? 'bg-amber-950/25 hover:bg-amber-950/35'
                            : 'hover:bg-slate-900/70'
                      }`}
                    >
                      <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          disabled={row.archived}
                          checked={checked}
                          onChange={() => toggleSelect(row.set_id)}
                          className="rounded border-slate-600 bg-slate-950 disabled:opacity-40"
                        />
                      </td>
                      <td className="p-2.5 font-sans">
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpand(row.set_id);
                            }}
                            title="Expand version history"
                            className="text-slate-400 hover:text-amber-300"
                          >
                            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                          <span>{row.name}</span>
                          {isActive && (
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                              ACTIVE
                            </span>
                          )}
                          {row.source === 'recorded_test_run' && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                              recorded test run
                            </span>
                          )}
                          {row.archived && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                              ARCHIVED
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[9.5px] text-slate-400 pl-5">
                          {row.set_id} · {row.period} · {row.versions_count} ver · {new Date(row.last_modified).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                        <span className="rounded bg-amber-400/15 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          {row.last_version > 0 ? `v${row.last_version}` : 'Draft'}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase ${
                            row.is_legacy_signed_with_pending
                              ? 'bg-rose-500/20 text-rose-200 border border-rose-400/50'
                              : row.status === 'signed_off'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : row.status === 'awaiting_signoff'
                                  ? 'bg-amber-500/20 text-amber-200'
                                  : row.status === 'running'
                                    ? 'bg-cyan-500/20 text-cyan-200'
                                    : row.status === 'failed'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {row.status_label ?? row.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="p-2.5 font-bold text-amber-200">{row.verdict}</td>
                      <td className="p-2.5 text-right text-slate-200">{row.findings_count}</td>
                      <td className="p-2.5 text-right text-cyan-300">{row.blocked_count}</td>
                      <td className="p-2.5 text-rose-200">{row.fraud_rating}</td>
                      <td className="p-2.5 text-right text-amber-300">{row.fs_errors}</td>
                      <td className="p-2.5 text-right text-slate-200">{row.tokens.toLocaleString()}</td>
                      <td className="p-2.5 text-right text-amber-300" title={formatCostTooltip()}>€{row.cost_eur.toFixed(4)}</td>
                      <td
                        className="p-2.5 text-emerald-300 font-bold"
                        title={row.score_tooltip || 'Not scored yet — run scoring in Review & Improver'}
                      >
                        {row.score_label}
                      </td>
                      <td className="p-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDownloadModal({
                                setIds: [row.set_id],
                                title: `Download Documents — ${row.name}`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/45 bg-cyan-950/40 hover:bg-cyan-900/50 px-2 py-1 text-[10px] font-bold text-cyan-200"
                          >
                            <Download className="w-3 h-3" /> Download
                          </button>
                          <button
                            type="button"
                            aria-label={`Actions for ${row.name}`}
                            onClick={(e) => {
                              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                              setCtxMenu({ x: rect.left - 160, y: rect.bottom + 4, session: row });
                            }}
                            className="rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-400 p-1 text-slate-300 hover:text-amber-300"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* EXPANDED VERSION HISTORY ROWS (§2.1) */}
                    {expanded && row.versions.length > 0 && (
                      <tr className="bg-[#050b18]">
                        <td colSpan={13} className="px-6 py-3 border-t border-slate-800/80">
                          <div className="text-[10px] font-mono uppercase text-amber-300 font-bold mb-2">
                            Version History — {row.name} ({row.versions.length} recorded run(s))
                          </div>
                          <div className="overflow-x-auto rounded-lg border border-slate-800">
                            <table className="w-full text-left text-[10px] font-mono">
                              <thead className="bg-slate-900/90 text-slate-400 uppercase">
                                <tr>
                                  <th className="p-1.5">Ver</th>
                                  <th className="p-1.5">Run ID</th>
                                  <th className="p-1.5">Date/Time</th>
                                  <th className="p-1.5">Status</th>
                                  <th className="p-1.5">Verdict</th>
                                  <th className="p-1.5 text-right">Findings</th>
                                  <th className="p-1.5 text-right">Blocked</th>
                                  <th className="p-1.5 text-right">FS Err</th>
                                  <th className="p-1.5 text-right">Tokens</th>
                                  <th className="p-1.5 text-right">Cost (€)</th>
                                  <th className="p-1.5">Ideal / Instr</th>
                                  <th className="p-1.5 text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/60">
                                {row.versions.map((v) => (
                                  <tr key={v.run_id} className="hover:bg-slate-900/60">
                                    <td className="p-1.5 text-amber-300 font-bold">
                                      v{v.version}
                                      {v.replay_of_version ? (
                                        <span className="ml-1 rounded bg-slate-800 px-1 py-0.5 text-[8.5px] text-slate-300">
                                          REPLAY of v{v.replay_of_version}
                                        </span>
                                      ) : null}
                                    </td>
                                    <td className="p-1.5 text-slate-300">{v.run_id}</td>
                                    <td className="p-1.5 text-slate-400">{new Date(v.started_at).toLocaleString()}</td>
                                    <td className="p-1.5 text-slate-300">{v.status ?? (v.signed ? 'signed_off' : 'completed')}</td>
                                    <td className="p-1.5 text-amber-200">{v.verdict}</td>
                                    <td className="p-1.5 text-right">{v.findings_count ?? '—'}</td>
                                    <td className="p-1.5 text-right text-cyan-300">{v.blocked_count ?? '—'}</td>
                                    <td className="p-1.5 text-right text-amber-300">{v.fs_errors ?? 0}</td>
                                    <td className="p-1.5 text-right">{v.tokens.toLocaleString()}</td>
                                    <td className="p-1.5 text-right">€{v.cost_eur.toFixed(4)}</td>
                                    <td className="p-1.5 text-slate-400">
                                      {v.ideal_system_version ?? 'v1.0'} / {v.instruction_set_version ?? 'v1.0'}
                                    </td>
                                    <td className="p-1.5 text-right">
                                      <button
                                        type="button"
                                        onClick={() => void onOpenEngagement(row, v.run_id)}
                                        className="rounded border border-amber-400/50 bg-amber-950/30 hover:bg-amber-900/40 px-2 py-0.5 text-[9.5px] font-bold text-amber-200"
                                      >
                                        Open v{v.version}
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* RIGHT-CLICK & "…" CONTEXT MENU (§2.2) */}
      {ctxMenu && (
        <div
          style={{ top: Math.min(ctxMenu.y, window.innerHeight - 290), left: Math.min(ctxMenu.x, window.innerWidth - 230) }}
          className="fixed z-50 w-56 rounded-xl border border-amber-400/50 bg-[#071024] p-1.5 shadow-2xl text-xs space-y-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2.5 py-1 text-[10px] font-mono text-slate-400 border-b border-slate-800 truncate">
            {ctxMenu.session.name} (v{ctxMenu.session.last_version || 0})
          </div>
          <button
            type="button"
            onClick={() => {
              const s = ctxMenu.session;
              setCtxMenu(null);
              void onOpenEngagement(s);
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-amber-400/15"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-300" /> Open engagement
          </button>
          <button
            type="button"
            disabled={ctxMenu.session.signed || !ctxMenu.session.latest_run_id}
            title={
              ctxMenu.session.signed
                ? 'Already signed off'
                : !ctxMenu.session.latest_run_id
                  ? 'Run the engagement before signing off'
                  : 'Open Report & Sign-off'
            }
            onClick={() => {
              const s = ctxMenu.session;
              setCtxMenu(null);
              void onSignOffEngagement(s);
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-emerald-300 hover:bg-emerald-500/15 disabled:opacity-40"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Sign off {ctxMenu.session.signed ? '(signed)' : !ctxMenu.session.latest_run_id ? '(not run)' : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              const s = ctxMenu.session;
              setCtxMenu(null);
              setDownloadModal({ setIds: [s.set_id], title: `Download Documents — ${s.name}` });
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-cyan-200 hover:bg-cyan-500/15"
          >
            <Download className="w-3.5 h-3.5" /> Download (all / individual…)
          </button>
          <button
            type="button"
            onClick={() => {
              const s = ctxMenu.session;
              setCtxMenu(null);
              setRenameTarget({ setId: s.set_id, name: s.name });
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-200 hover:bg-slate-800"
          >
            <Edit3 className="w-3.5 h-3.5" /> Rename
          </button>
          <button
            type="button"
            onClick={() => {
              const s = ctxMenu.session;
              setCtxMenu(null);
              void handleArchiveToggle(s);
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-200 hover:bg-slate-800"
          >
            <Archive className="w-3.5 h-3.5" /> {ctxMenu.session.archived ? 'Unarchive' : 'Archive'}
          </button>
          <button
            type="button"
            onClick={() => {
              const s = ctxMenu.session;
              setCtxMenu(null);
              setDeleteTarget(s);
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-rose-300 hover:bg-rose-500/15"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      )}

      {/* §1 NEW ENGAGEMENT MODAL — EMPTY BY DEFAULT, 3 MANDATORY, NO PRE-FILLED DEFAULTS */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateEngagement}
            className="w-full max-w-2xl rounded-2xl border border-amber-400/50 bg-[#081229] p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-white">New Engagement</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Create a fresh engagement workspace. Only Name, Year and a data source are required — everything else is optional and will be re-considered by the Team Leader after first inspection.
                </p>
              </div>
              <button type="button" onClick={() => setNewModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* MANDATORY FIELDS: Name + Financial Year */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-mono uppercase text-amber-300 mb-1">
                  Engagement Name *
                </label>
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Noordwind Trading BV — FY2025 Audit"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-amber-300 mb-1">
                  Financial Year *
                </label>
                <select
                  value={fiscalPeriod}
                  onChange={(e) => setFiscalPeriod(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                >
                  <option value="">Select year</option>
                  <option value="FY 2023">FY 2023</option>
                  <option value="FY 2024">FY 2024</option>
                  <option value="FY 2025">FY 2025</option>
                  <option value="FY 2026">FY 2026</option>
                  <option value="FY 2027">FY 2027</option>
                </select>
              </div>
            </div>

            {/* MANDATORY FIELD 3: DATA SOURCE */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-3 text-xs">
              <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">
                Data source * (upload files required until ERP connectors are live)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDataSourceType('manual_upload')}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2 font-bold ${
                    dataSourceType === 'manual_upload'
                      ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  <UploadCloud className="w-4 h-4" /> Upload Files
                </button>
                <button
                  type="button"
                  onClick={() => setDataSourceType('erp_connector')}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2 font-bold ${
                    dataSourceType === 'erp_connector'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  <Database className="w-4 h-4" /> Connect to ERP (coming soon)
                </button>
              </div>

              {dataSourceType === 'erp_connector' ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
                  <strong>ERP Integration — Coming Soon.</strong> Live ERP connectors (Exact Online, AFAS, Twinfield, SAP, Dynamics 365) are on the roadmap. For now, export your data from the ERP and use Upload Files. You can still upload documents alongside an ERP connection once connectors are live.
                </div>
              ) : (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) handleAddFiles(e.dataTransfer.files);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border-2 border-dashed border-slate-700 hover:border-amber-400 bg-slate-900/60 p-4 text-center space-y-1"
                >
                  <UploadCloud className="w-6 h-6 text-amber-300 mx-auto" />
                  <p className="text-xs font-semibold text-slate-200">Drop files here or click to browse</p>
                  <p className="text-[10.5px] font-mono text-slate-400">
                    CSV, JSON, PDF, TXT, MD, XLSX, EML, ZIP — up to 50 MB per file
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".csv,.json,.pdf,.txt,.md,.xlsx,.xls,.eml,.zip"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) handleAddFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>
              )}

              {duplicatePrompt && (
                <div className="rounded-lg border border-amber-400/50 bg-amber-950/40 p-2.5 text-xs flex items-center justify-between gap-2">
                  <span className="text-amber-200">Duplicate filename "{duplicatePrompt.existingName}".</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadFiles((prev) =>
                          prev.map((f) => (f.name === duplicatePrompt.existingName ? duplicatePrompt.incoming : f)),
                        );
                        setDuplicatePrompt(null);
                      }}
                      className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const renamed = new File([duplicatePrompt.incoming], `copy_${duplicatePrompt.incoming.name}`, {
                          type: duplicatePrompt.incoming.type,
                        });
                        setUploadFiles((prev) => [...prev, renamed]);
                        setDuplicatePrompt(null);
                      }}
                      className="rounded border border-amber-400/60 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                    >
                      Keep both
                    </button>
                  </div>
                </div>
              )}

              {fileError && (
                <div className="rounded-lg border border-rose-500/60 bg-rose-950/40 p-2.5 text-xs text-rose-200 font-semibold">
                  {fileError}
                </div>
              )}

              {uploadFiles.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-mono text-emerald-300">
                    {uploadFiles.length} file(s) staged · {(uploadFiles.reduce((s, f) => s + f.size, 0) / 1024).toFixed(1)} KB total
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {uploadFiles.map((f, idx) => (
                      <div key={`${f.name}-${idx}`} className="flex items-center justify-between rounded bg-slate-900 px-2.5 py-1 text-[10.5px] font-mono">
                        <span className="text-slate-200 truncate">{f.name} ({(f.size / 1024).toFixed(1)} KB)</span>
                        <button
                          type="button"
                          onClick={() => setUploadFiles((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-rose-300 hover:text-rose-200 ml-2"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* OPTIONAL FIELDS — ALL EMPTY BY DEFAULT */}
            <div className="border-t border-slate-800 pt-3 space-y-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">
                Optional Fields (leave empty to let Team Leader inspect evidence and propose values in Decisions)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Company / Entity</label>
                  <input
                    value={entityName}
                    onChange={(e) => setEntityName(e.target.value)}
                    placeholder="Legal entity name (optional — defaults to engagement name)"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Industry / Typology (Sterreveld)</label>
                  <select
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                  >
                    <option value="">Optional — Team Leader will determine (Sterreveld)</option>
                    {STERREVELD_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Country / Jurisdiction</label>
                  <input
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Reporting Framework</label>
                    <select
                      value={reportingFramework}
                      onChange={(e) => setReportingFramework(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
                    >
                      <option value="">Optional</option>
                      <option value="Dutch GAAP (RJ)">Dutch GAAP (RJ)</option>
                      <option value="IFRS">IFRS</option>
                      <option value="US GAAP">US GAAP</option>
                      <option value="German HGB">German HGB</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Currency</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
                    >
                      <option value="">Optional</option>
                      <option value="EUR">EUR</option>
                      <option value="USD">USD</option>
                      <option value="GBP">GBP</option>
                      <option value="CHF">CHF</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Overall Materiality (€)</label>
                  <input
                    type="number"
                    min={0}
                    value={matOverall}
                    onChange={(e) => setMatOverall(e.target.value)}
                    placeholder="Optional — Team Leader to propose"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Performance Materiality (€)</label>
                  <input
                    type="number"
                    min={0}
                    value={matPerf}
                    onChange={(e) => setMatPerf(e.target.value)}
                    placeholder="Optional — Team Leader to propose"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Clearly Trivial Threshold (€)</label>
                  <input
                    type="number"
                    min={0}
                    value={matTol}
                    onChange={(e) => setMatTol(e.target.value)}
                    placeholder="Optional — Team Leader to propose"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Significant Accounts / Cycles</label>
                  <textarea
                    rows={2}
                    value={sigAccounts}
                    onChange={(e) => setSigAccounts(e.target.value)}
                    placeholder="Optional — Team Leader to propose after cycle detection"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Fraud Risk Factors</label>
                  <textarea
                    rows={2}
                    value={fraudRisks}
                    onChange={(e) => setFraudRisks(e.target.value)}
                    placeholder="Optional — Team Leader to propose"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">Prior Year Findings / Context</label>
                  <textarea
                    rows={2}
                    value={priorIssues}
                    onChange={(e) => setPriorIssues(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createAutoRun}
                    onChange={(e) => setCreateAutoRun(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900"
                  />
                  Run immediately after creation
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNewModalOpen(false)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!canCreate}
                    className="rounded-xl bg-amber-400 hover:bg-amber-300 px-5 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-45"
                  >
                    {busy ? 'Creating…' : 'Create Engagement'}
                  </button>
                </div>
              </div>
              {missingReasons.length > 0 && (
                <div className="text-right font-mono text-[11px] text-amber-300">
                  Missing: {missingReasons.join(', ')}
                </div>
              )}
            </div>
          </form>
        </div>
      )}

      {/* DOWNLOAD SELECTION DIALOG */}
      {downloadModal && (
        <div className="fixed inset-0 z-50 bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-cyan-400/50 bg-[#081229] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-extrabold text-white">{downloadModal.title}</h3>
              <button type="button" onClick={() => setDownloadModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-semibold">Select documents to include:</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDocs(
                      selectedDocs.length === DOC_OPTIONS.length ? [] : DOC_OPTIONS.map((d) => d.id),
                    )
                  }
                  className="text-cyan-300 font-mono text-[10.5px] underline"
                >
                  {selectedDocs.length === DOC_OPTIONS.length ? 'Clear all' : 'Select all documents'}
                </button>
              </div>
              {DOC_OPTIONS.map((doc) => (
                <label
                  key={doc.id}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedDocs.includes(doc.id)}
                    onChange={() =>
                      setSelectedDocs((prev) =>
                        prev.includes(doc.id) ? prev.filter((x) => x !== doc.id) : [...prev, doc.id],
                      )
                    }
                    className="rounded border-slate-600 bg-slate-900"
                  />
                  <span className="text-slate-200">{doc.label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setDownloadModal(null)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || selectedDocs.length === 0}
                onClick={() => void handleDownloadSubmit()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 px-4 py-1.5 text-xs font-extrabold text-slate-950 disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" /> {busy ? 'Preparing ZIP…' : 'Start Download'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BATCH RUN CONFIRMATION MODAL (§2.3 — SINGLE BATCH RUNNER) */}
      {batchConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-emerald-400/50 bg-[#081229] p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-extrabold text-white">Confirm Batch Run</h3>
            <p className="text-xs text-slate-300">
              Selected <strong>{selectedIds.length} engagement(s)</strong> · Mode:{' '}
              <strong className="text-amber-300">{defaultMode === 'live_gemini' ? 'Live Gemini' : 'Recorded Fallback'}</strong>.
            </p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-slate-400 mb-1">Runs / eng</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={batchRunsPerEng}
                  onChange={(e) => setBatchRunsPerEng(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-slate-400 mb-1">Max parallel</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={batchMaxParallel}
                  onChange={(e) => setBatchMaxParallel(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-slate-400 mb-1">Instructions</label>
                <select
                  value={batchInstrVersion}
                  onChange={(e) => setBatchInstrVersion(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-white"
                >
                  <option value="active">Active (latest)</option>
                </select>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 font-mono text-xs space-y-1">
              <div>Engagements: <span className="text-cyan-300">{selectedIds.join(', ')}</span></div>
              <div>Estimated Tokens: <span className="text-white">~{estBatchTokens.toLocaleString()} tok</span></div>
              <div>Estimated Cost Warning: <span className="text-amber-300">~€{estBatchCostEur.toFixed(4)}</span></div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBatchConfirmOpen(false)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setBatchConfirmOpen(false);
                  await onStartBatchRun(selectedIds, defaultMode);
                }}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-1.5 text-xs font-extrabold text-slate-950"
              >
                Start Batch Run
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RENAME MODAL */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#081229] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white">Rename Engagement</h3>
            <input
              value={renameTarget.name}
              onChange={(e) => setRenameTarget({ ...renameTarget, name: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameTarget(null)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300">
                Cancel
              </button>
              <button type="button" onClick={() => void handleRenameSubmit()} className="rounded-lg bg-amber-400 px-4 py-1.5 text-xs font-extrabold text-slate-950">
                Save Name
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/60 bg-[#081229] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-rose-300">Confirm Delete Engagement</h3>
            <p className="text-xs text-slate-300">
              Permanently remove <strong>{deleteTarget.name}</strong> ({deleteTarget.versions_count} saved version(s)) from the engagement list?
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300">
                Cancel
              </button>
              <button type="button" onClick={() => void handleDeleteConfirm()} className="rounded-lg bg-rose-500 px-4 py-1.5 text-xs font-extrabold text-white">
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
