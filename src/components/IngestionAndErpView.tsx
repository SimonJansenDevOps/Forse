import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileArchive,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import type { EngagementMetadata, ErpConnector, ErpQueryLog } from '@shared/schemas';

interface Props {
  engagement: EngagementMetadata | null;
  testSets: Array<{ id: string; label: string }>;
  onLoadedEngagement: (store: any, autoRun: boolean) => void;
}

export const IngestionAndErpView: React.FC<Props> = ({
  engagement,
  testSets,
  onLoadedEngagement,
}) => {
  const [subTab, setSubTab] = useState<'upload' | 'erp'>('upload');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingExtra, setUploadingExtra] = useState(false);
  const [loadingSet, setLoadingSet] = useState<string | null>(null);
  const [engName, setEngName] = useState('Custom Client Engagement FY2025');
  const [uploadedBy, setUploadedBy] = useState('Simon');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraFileInputRef = useRef<HTMLInputElement | null>(null);

  // ERP state
  const [connectors, setConnectors] = useState<ErpConnector[]>([]);
  const [queryLog, setQueryLog] = useState<ErpQueryLog[]>([]);
  const [selectedErpId, setSelectedErpId] = useState<string>('exact-online');
  const [erpCompany, setErpCompany] = useState('Noordwind Trading BV (NL001)');
  const [erpPeriod, setErpPeriod] = useState('FY 2025 (2025-01-01 to 2025-12-31)');
  const [erpExpiry, setErpExpiry] = useState('2027-03-31');
  const [erpActor, setErpActor] = useState('Simon');
  const [erpBusy, setErpBusy] = useState(false);

  const loadErp = async () => {
    const res = await fetch('/api/erp/connectors');
    if (res.ok) {
      const data = await res.json();
      setConnectors(data.connectors ?? []);
      setQueryLog(data.query_log ?? []);
    }
  };

  useEffect(() => {
    void loadErp();
  }, []);

  const selectedErp = connectors.find((c) => c.id === selectedErpId) ?? connectors[0] ?? null;

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append('engagementName', engName);
      fd.append('uploadedBy', uploadedBy);
      for (const f of arr) fd.append('files', f);
      const res = await fetch('/api/engagements/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setStatusMsg(
        `Ingested ${data.metadata.documents.length} immutable document(s) (excluded ${data.metadata.excluded_files.length} ground-truth/README files).`,
      );
      onLoadedEngagement(data, true);
    } catch (e) {
      setStatusMsg(`Upload error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploading(false);
    }
  };

  const handleAttachExtraFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setUploadingExtra(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      if (engagement?.id) fd.append('engagementId', engagement.id);
      if (engagement?.testset_id) fd.append('testsetId', engagement.testset_id);
      fd.append('uploadedBy', uploadedBy);
      for (const f of arr) fd.append('files', f);
      const res = await fetch('/api/engagements/add-extra-docs', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extra document upload failed');
      setStatusMsg(
        `Attached ${arr.length} extra supplemental file(s) to ${data.metadata.name}. Launching individual consistency/accuracy/value evaluation...`,
      );
      onLoadedEngagement(data, true);
    } catch (e) {
      setStatusMsg(`Extra upload error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploadingExtra(false);
    }
  };

  const handleLoadTestSet = async (setId: string) => {
    setLoadingSet(setId);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/engagements/load-testset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testsetId: setId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Load failed');
      setStatusMsg(
        `Parsed ${data.metadata.name}: ${data.metadata.documents.length} files hashed & loaded into common evidence store (README/GROUND-TRUTH excluded from bots).`,
      );
      onLoadedEngagement(data, true);
    } catch (e) {
      setStatusMsg(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoadingSet(null);
    }
  };

  const handleErpScopeApprove = async () => {
    if (!selectedErp) return;
    setErpBusy(true);
    try {
      const res = await fetch(`/api/erp/connectors/${selectedErp.id}/scope`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: erpCompany,
          period: erpPeriod,
          expires_at: erpExpiry,
          modules: selectedErp.modules,
          approve_scope: true,
          approved_by: erpActor,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setConnectors(data.connectors);
        setQueryLog(data.query_log);
      }
    } finally {
      setErpBusy(false);
    }
  };

  const handleToggleErpModule = async (mod: string) => {
    if (!selectedErp) return;
    const next = selectedErp.modules.includes(mod)
      ? selectedErp.modules.filter((m) => m !== mod)
      : [...selectedErp.modules, mod];
    if (next.length === 0) return;
    const res = await fetch(`/api/erp/connectors/${selectedErp.id}/scope`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modules: next }),
    });
    if (res.ok) {
      const data = await res.json();
      setConnectors(data.connectors);
    }
  };

  const handleErpTestStub = async () => {
    if (!selectedErp) return;
    setErpBusy(true);
    try {
      const res = await fetch(`/api/erp/connectors/${selectedErp.id}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: erpActor }),
      });
      if (res.ok) {
        const data = await res.json();
        setConnectors(data.connectors);
        setQueryLog(data.query_log);
      }
    } finally {
      setErpBusy(false);
    }
  };

  const handleErpRevoke = async () => {
    if (!selectedErp) return;
    setErpBusy(true);
    try {
      const res = await fetch(`/api/erp/connectors/${selectedErp.id}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: erpActor }),
      });
      if (res.ok) {
        const data = await res.json();
        setConnectors(data.connectors);
        setQueryLog(data.query_log);
      }
    } finally {
      setErpBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-700 bg-slate-900/90 p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('upload')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold transition ${
              subTab === 'upload'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <UploadCloud className="w-4 h-4" /> Upload Documents &amp; 6 Test Sets
          </button>
          <button
            type="button"
            onClick={() => setSubTab('erp')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold transition ${
              subTab === 'erp'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Database className="w-4 h-4" /> ERP Connectors (12 EU/Global — Read-Only Abstraction)
          </button>
        </div>
        <div className="text-xs font-mono text-slate-400">
          Common Evidence Schema: Upload or ERP → identical evidence refs · originals immutable
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/35 px-4 py-2.5 text-xs text-cyan-100">
          {statusMsg}
        </div>
      )}

      {subTab === 'upload' ? (
        <div className="space-y-5">
          {/* ATTACH EXTRA SUPPLEMENTAL EVIDENCE TO CURRENT ENGAGEMENT */}
          <div className="rounded-2xl border border-indigo-400/45 bg-indigo-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="text-xs font-extrabold uppercase tracking-wide text-indigo-200 flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-indigo-400" /> Attach Extra Supplemental Info to Current Engagement (Individually Evaluated)
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Drop any extra memo, bank confirmation, side letter, board minutes, user-rights CSV, or email (`.pdf, .xlsx, .csv, .eml, .txt, .json`) onto <strong>{engagement?.name ?? 'current engagement'}</strong>. Each file is individually cross-checked for consistency &amp; accuracy vs the rest of the pack, scored for value vs findings, and promoted to a formal audited Finding if appropriate (verified by an independent Reviewer).
              </p>
            </div>
            <div>
              <input
                ref={extraFileInputRef}
                type="file"
                multiple
                accept=".pdf,.xlsx,.xls,.csv,.eml,.txt,.md,.json"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) void handleAttachExtraFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploadingExtra}
                onClick={() => extraFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 px-4 py-2 text-xs font-extrabold text-white transition disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" />
                {uploadingExtra ? 'Attaching & Evaluating…' : 'Attach Extra File(s) & Evaluate'}
              </button>
            </div>
          </div>

          {/* Top Grid: Drag-and-Drop Upload + One-Click 6-Set Loader */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Drag-Drop Zone */}
            <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wide text-amber-300 flex items-center gap-2">
                  <UploadCloud className="w-4 h-4" /> Engagement File Upload (PDF / XLSX / CSV / .eml / ZIP)
                </h2>
                <span className="text-[10px] font-mono text-emerald-300 bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 rounded">
                  SHA-256 Immutable
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  value={engName}
                  onChange={(e) => setEngName(e.target.value)}
                  placeholder="Engagement name"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white focus:border-amber-400 focus:outline-none"
                />
                <input
                  value={uploadedBy}
                  onChange={(e) => setUploadedBy(e.target.value)}
                  placeholder="Uploaded by"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer.files) void handleUploadFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${
                  dragOver
                    ? 'border-amber-400 bg-amber-950/25'
                    : 'border-slate-700 bg-slate-950/70 hover:border-cyan-400/60'
                }`}
              >
                <FileArchive className="w-8 h-8 mx-auto text-amber-300/80 mb-2" />
                <p className="text-sm font-semibold text-white">
                  {uploading ? 'Parsing & hashing engagement files…' : 'Drop PDF, XLSX, CSV, .eml, or ZIP set here'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  or click to browse · GROUND-TRUTH &amp; README automatically excluded from bots
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.xlsx,.xls,.csv,.eml,.zip"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void handleUploadFiles(e.target.files);
                  }}
                />
              </div>
            </div>

            {/* 6 Real Test Sets from forse-test-data-6-sets.zip */}
            <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wide text-cyan-300 flex items-center gap-2">
                  <Play className="w-4 h-4" /> Load Real Parsed Test-Data Sets (6 Sets ZIP)
                </h2>
                <span className="text-[10px] font-mono text-slate-400">
                  Blind Run · Ground Truth Hidden
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {testSets.map((ts) => {
                  const isActive = engagement?.testset_id === ts.id;
                  const isLoading = loadingSet === ts.id;
                  return (
                    <button
                      key={ts.id}
                      type="button"
                      disabled={loadingSet !== null}
                      onClick={() => void handleLoadTestSet(ts.id)}
                      className={`text-left rounded-xl border p-3 transition ${
                        isActive
                          ? 'border-amber-400 bg-amber-950/30 text-white'
                          : 'border-slate-800 bg-slate-950/75 text-slate-200 hover:border-cyan-400/60'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="text-amber-300 font-bold">{ts.id}</span>
                        <span className="text-cyan-300">
                          {isLoading ? 'Parsing…' : isActive ? 'ACTIVE' : 'Load & Run →'}
                        </span>
                      </div>
                      <div className="text-xs font-semibold mt-1 leading-snug">{ts.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Completeness Traffic-Light Checklist */}
          {engagement && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  {engagement.missing_critical.length > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  )}
                  <h3 className="text-sm font-bold uppercase tracking-wide text-slate-100">
                    PBC Completeness Checklist — {engagement.name}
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
                    ? `INCOMPLETE — ${engagement.missing_critical.length} CRITICAL MISSING (ESCALATE)`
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
          )}

          {/* Immutable Document Register Table */}
          {engagement && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/65 overflow-hidden">
              <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
                  Immutable Document Register ({engagement.documents.length} files)
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  SHA-256 hashed · Original files read-only
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-2.5">Ref</th>
                      <th className="p-2.5">Filename</th>
                      <th className="p-2.5">Type</th>
                      <th className="p-2.5">Pages / Rows</th>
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
                        <td className="p-2.5 text-slate-300">{d.pages_or_rows}</td>
                        <td className="p-2.5 text-slate-400">{d.sha256.slice(0, 16)}…</td>
                        <td className="p-2.5 text-slate-300">{d.uploaded_by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ERP CONNECTORS FUTURE-READY ABSTRACTION */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: 12 EU/Global ERP Catalog */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h2 className="text-sm font-bold uppercase tracking-wide text-amber-300">
                12 Read-Only ERP Connectors
              </h2>
              <span className="text-[10px] font-mono text-amber-200 bg-amber-950/50 border border-amber-500/40 px-2 py-0.5 rounded">
                Sandbox Stubs (Not Live)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[540px] overflow-y-auto pr-1">
              {connectors.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedErpId(c.id);
                    setErpCompany(c.company);
                    setErpPeriod(c.period);
                    setErpExpiry(c.expires_at);
                  }}
                  className={`text-left rounded-xl border p-2.5 transition ${
                    selectedErp?.id === c.id
                      ? 'border-amber-400 bg-amber-950/25'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-white leading-tight">{c.name}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {c.vendor} · {c.region}
                  </div>
                  <div className="mt-1.5 font-mono text-[9.5px]">
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        c.status === 'sandbox_stub_connected'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : c.status === 'revoked'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {c.status === 'sandbox_stub_connected'
                        ? 'STUB OK (NOT LIVE)'
                        : c.status.replace(/_/g, ' ').toUpperCase()}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Read-Only OAuth Scope Screen + Test Connection Stub + Query Log */}
          <div className="lg:col-span-7 space-y-4">
            {selectedErp && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <h3 className="text-base font-extrabold text-white">{selectedErp.name}</h3>
                    <p className="text-xs font-mono text-amber-300 mt-0.5">
                      {selectedErp.live_status_label}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
                      EU Residency
                    </span>
                    <span className="px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300">
                      No Write-Back
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 text-xs text-amber-100 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Credentials Vault Policy:</strong> Client read-only OAuth tokens live
                    strictly in server vault/proxy (never browser or GitHub). Test Connection below
                    runs an explicit <strong>sandbox stub</strong> until live ERP credentials are
                    provisioned. Maps into the exact same common evidence schema as uploads.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Scoped Company
                    </label>
                    <input
                      value={erpCompany}
                      onChange={(e) => setErpCompany(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Scoped Period
                    </label>
                    <input
                      value={erpPeriod}
                      onChange={(e) => setErpPeriod(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Token Expiry
                    </label>
                    <input
                      type="date"
                      value={erpExpiry}
                      onChange={(e) => setErpExpiry(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                    />
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-mono uppercase text-slate-400 mb-1.5">
                    Least-Privilege Read-Only Modules
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedErp.available_modules.map((mod) => {
                      const on = selectedErp.modules.includes(mod);
                      return (
                        <button
                          key={mod}
                          type="button"
                          onClick={() => void handleToggleErpModule(mod)}
                          className={`px-2.5 py-1 rounded-lg border text-xs transition ${
                            on
                              ? 'border-cyan-400/60 bg-cyan-950/50 text-cyan-200'
                              : 'border-slate-700 bg-slate-950 text-slate-400'
                          }`}
                        >
                          {on ? '✓ ' : '+ '}
                          {mod}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                  <input
                    value={erpActor}
                    onChange={(e) => setErpActor(e.target.value)}
                    placeholder="Approver name"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white w-44"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={erpBusy}
                      onClick={() => void handleErpScopeApprove()}
                      className="rounded-lg border border-emerald-500/50 bg-emerald-950/50 hover:bg-emerald-900/60 px-3 py-1.5 text-xs font-bold text-emerald-200"
                    >
                      1. Human Approve Scope
                    </button>
                    <button
                      type="button"
                      disabled={erpBusy}
                      onClick={() => void handleErpTestStub()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1.5 text-xs font-extrabold text-slate-950"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> 2. Test Connection (Sandbox Stub)
                    </button>
                    <button
                      type="button"
                      disabled={erpBusy}
                      onClick={() => void handleErpRevoke()}
                      className="rounded-lg border border-rose-500/50 bg-rose-950/50 hover:bg-rose-900/60 px-3 py-1.5 text-xs font-bold text-rose-200"
                    >
                      Revoke
                    </button>
                  </div>
                </div>

                {selectedErp.last_extract_hash && (
                  <div className="text-[11px] font-mono text-cyan-300">
                    Last Sandbox Extract Hash: {selectedErp.last_extract_hash.slice(0, 28)}…
                  </div>
                )}
              </div>
            )}

            {/* Query Log */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-2.5">
              <h3 className="text-xs font-mono font-bold uppercase text-slate-300">
                ERP Permission &amp; Query Audit Log ({queryLog.length})
              </h3>
              {queryLog.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Approve a read-only scope and run Test Connection (Stub) to log audited connector queries.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-[210px] overflow-y-auto font-mono text-[11px]">
                  {queryLog.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 space-y-0.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-amber-300 font-bold">
                          {q.id} · {q.connector_id} · {q.actor}
                        </span>
                        <span
                          className={
                            q.status === 'blocked_unapproved' || q.status === 'revoked'
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }
                        >
                          {q.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-slate-400">{q.scope}</div>
                      <div className="text-slate-200">{q.note}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
