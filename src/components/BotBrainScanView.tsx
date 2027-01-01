import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSearch,
  Lock,
  Save,
  ShieldCheck,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import type { EngagementMetadata, EngagementSetup, RunState } from '@shared/schemas';

interface Props {
  engagement: EngagementMetadata | null;
  run: RunState | null;
  setup?: EngagementSetup;
  onAttachExtraDocs: (store: any) => void;
  onSaveEngagementDetails: (setId: string, setup: Partial<EngagementSetup>) => Promise<void>;
  onOpenErpSettings: () => void;
}

/**
 * Bot Brain Scan (§4 — Renamed from Upload & ERP)
 * Strictly engagement-scoped: documents/evidence for the currently loaded engagement,
 * completeness checklist, parse status, extra-document upload & evaluation, and
 * engagement-local details edit.
 * ZERO Create Engagement form, ZERO Custom Test Set upload, ZERO ERP connector cards!
 */
export const BotBrainScanView: React.FC<Props> = ({
  engagement,
  run,
  setup,
  onAttachExtraDocs,
  onSaveEngagementDetails,
  onOpenErpSettings,
}) => {
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);
  const [editCompany, setEditCompany] = useState(setup?.company_name ?? engagement?.name ?? '');
  const [editPeriod, setEditPeriod] = useState(setup?.fiscal_period ?? run?.brief.period ?? 'FY 2025');
  const [editMat, setEditMat] = useState(setup?.materiality_overall ?? run?.brief.materiality ?? 100000);
  const [editFraud, setEditFraud] = useState(setup?.fraud_risk_areas ?? '');
  const [savingDetails, setSavingDetails] = useState(false);
  const extraInputRef = useRef<HTMLInputElement | null>(null);

  if (!engagement) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-10 text-center text-xs text-slate-400">
        Open or create an engagement from the <strong>Engagements</strong> menu to inspect its documents and Bot Brain Scan completeness.
      </div>
    );
  }

  const handleUploadExtra = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append('engagementId', engagement.id);
      if (engagement.testset_id) fd.append('testsetId', engagement.testset_id);
      fd.append('uploadedBy', setup?.author || 'Simon');
      for (const f of arr) fd.append('files', f);
      const res = await fetch('/api/engagements/add-extra-docs', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document upload failed');
      setStatusMsg(
        `Attached ${arr.length} document(s) to ${engagement.name}. They are part of this engagement's next version.`,
      );
      onAttachExtraDocs(data);
    } catch (e) {
      setStatusMsg(`Upload error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const setId = engagement.testset_id || engagement.id;
    setSavingDetails(true);
    try {
      await onSaveEngagementDetails(setId, {
        company_name: editCompany,
        fiscal_period: editPeriod,
        materiality_overall: Number(editMat) || 100000,
        fraud_risk_areas: editFraud,
      });
      setEditDetailsOpen(false);
      setStatusMsg('Saved engagement details (scoped strictly to this engagement).');
    } finally {
      setSavingDetails(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* HEADER + UPLOAD ADDITIONAL DOCS (ALSO WORKS FOR ERP ENGAGEMENTS!) */}
      <div className="rounded-2xl border border-indigo-400/40 bg-slate-900/75 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-white flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-cyan-300" /> Bot Brain Scan — Documents &amp; PBC register ({engagement.name})
          </h2>
          <p className="text-xs text-slate-400">
            Bot Brain Scan — Documents &amp; PBC register · SHA-256 parse status, completeness checklist, optional-field status &amp; change log, and extra-document upload.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Read-only ERP connection status + link to Settings > Integrations */}
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-[11px]">
            <Database className="w-3.5 h-3.5 text-amber-300" />
            <span className="text-slate-300">
              ERP:{' '}
              <strong className="text-amber-200">
                {setup?.data_source_type === 'erp_connector' && setup.erp_connector_id
                  ? `${setup.erp_connector_id} (Roadmap stub)`
                  : 'Manual Upload'}
              </strong>
            </span>
            <button
              type="button"
              onClick={onOpenErpSettings}
              className="text-cyan-300 underline font-mono text-[10px] hover:text-cyan-200"
            >
              Manage in Settings
            </button>
          </div>

          <button
            type="button"
            onClick={() => setEditDetailsOpen((v) => !v)}
            className="rounded-xl border border-slate-700 bg-slate-950 hover:border-amber-400 px-3 py-1.5 text-xs font-bold text-slate-200"
          >
            {editDetailsOpen ? 'Close Details' : 'Engagement Details'}
          </button>

          <input
            ref={extraInputRef}
            type="file"
            multiple
            accept=".pdf,.xlsx,.xls,.csv,.eml,.txt,.md,.json,.zip"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleUploadExtra(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => extraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 px-3.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-50"
          >
            <UploadCloud className="w-4 h-4" />
            {uploading ? 'Uploading…' : 'Upload Additional Documents'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/35 px-4 py-2 text-xs text-cyan-100">
          {statusMsg}
        </div>
      )}

      {/* ENGAGEMENT-LOCAL DETAILS EDITOR (EDITABLE ONLY INSIDE THIS ENGAGEMENT) */}
      {editDetailsOpen && (
        <form
          onSubmit={handleSaveDetails}
          className="rounded-2xl border border-amber-400/40 bg-slate-900/80 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs"
        >
          <div>
            <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Client / Engagement Name</label>
            <input
              value={editCompany}
              onChange={(e) => setEditCompany(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Fiscal Period</label>
            <input
              value={editPeriod}
              onChange={(e) => setEditPeriod(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Overall Materiality (€)</label>
            <input
              type="number"
              value={editMat}
              onChange={(e) => setEditMat(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Fraud-Risk Focus</label>
            <div className="flex gap-2">
              <input
                value={editFraud}
                onChange={(e) => setEditFraud(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
              />
              <button
                type="submit"
                disabled={savingDetails}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 font-extrabold text-slate-950 shrink-0"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </div>
        </form>
      )}

      {/* PBC COMPLETENESS CHECKLIST */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            {engagement.missing_critical.length > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            )}
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-100">
              PBC Completeness Checklist
            </h3>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full font-mono text-xs font-bold border ${
              engagement.missing_critical.length > 0
                ? 'bg-rose-500/20 text-rose-200 border-rose-500/50'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            }`}
          >
            {engagement.missing_critical.length > 0
              ? `INCOMPLETE — ${engagement.missing_critical.length} CRITICAL MISSING`
              : 'ALL CRITICAL PBC COMPLETE'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {engagement.completeness.map((c) => (
            <div
              key={c.category}
              className={`rounded-xl border p-2.5 text-xs ${
                c.status === 'complete'
                  ? 'border-emerald-500/35 bg-emerald-950/20'
                  : 'border-rose-500/55 bg-rose-950/30'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 font-semibold">
                <span className="text-slate-100 leading-tight">{c.label}</span>
                {c.status === 'complete' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
              </div>
              <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                {c.status === 'complete' ? c.matched_docs.join(', ') : c.impact_note}
              </p>
            </div>
          ))}
        </div>

        {engagement.excluded_files.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-3.5 py-2 text-xs text-amber-200 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0 text-amber-300" />
            <span>
              <strong>Blind-Audit Guardrail:</strong> Automatically excluded{' '}
              {engagement.excluded_files.map((e) => e.filename).join(', ')} from bot ingestion.
            </span>
          </div>
        )}
      </div>

      {/* IMMUTABLE DOCUMENT REGISTER & PARSE STATUS */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 overflow-hidden">
        <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
            Engagement Document Register &amp; Parse Status ({engagement.documents.length} files)
          </h3>
          <span className="text-[11px] font-mono text-slate-400">
            SHA-256 Immutable · Parsed into Common Evidence Store
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="p-2.5">Ref</th>
                <th className="p-2.5">Filename</th>
                <th className="p-2.5">Type</th>
                <th className="p-2.5">Parse Status</th>
                <th className="p-2.5">SHA-256 Hash</th>
                <th className="p-2.5">Uploaded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {engagement.documents.map((d) => (
                <tr key={d.id} className="hover:bg-slate-800/30">
                  <td className="p-2.5 text-amber-300 font-bold">{d.id}</td>
                  <td className="p-2.5 text-white">{d.filename}</td>
                  <td className="p-2.5 uppercase text-cyan-300">{d.ext}</td>
                  <td className="p-2.5 text-emerald-300">PARSED ({d.pages_or_rows})</td>
                  <td className="p-2.5 text-slate-400">{d.sha256.slice(0, 16)}…</td>
                  <td className="p-2.5 text-slate-300">{d.uploaded_by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* EXTRA DOCUMENT INDIVIDUAL EVALUATIONS */}
      {(run?.extra_doc_evaluations?.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-indigo-500/35 bg-slate-900/70 p-4 space-y-2.5">
          <h3 className="text-xs font-mono font-bold uppercase text-indigo-300">
            Extra Supplemental Document Evaluations ({run!.extra_doc_evaluations.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {run!.extra_doc_evaluations.map((ev) => (
              <div key={ev.doc_id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1">
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="text-amber-300 font-bold">{ev.doc_id} · {ev.filename}</span>
                  <span className="text-cyan-300 uppercase">{ev.consistency_status.replace(/_/g, ' ')}</span>
                </div>
                <p className="text-slate-300 text-[11px]">{ev.consistency_details}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
