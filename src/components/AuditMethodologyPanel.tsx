import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Lock,
  RotateCcw,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import type {
  AuditMethodologyState,
  CanonicalCellCode,
  CanonicalCycleSpec,
  CanonicalRiskItem,
  CanonicalTypologySpec,
  RiskFocusLevel,
} from '@shared/canonicalV4';

interface MethodologyPayload {
  cycles: CanonicalCycleSpec[];
  typologies: CanonicalTypologySpec[];
  matrix: Record<string, Record<string, CanonicalCellCode>>;
  risks: Array<CanonicalRiskItem & { effective_level: RiskFocusLevel }>;
  state: AuditMethodologyState;
}

const CELL_STYLE: Record<CanonicalCellCode, string> = {
  C: 'bg-rose-500/25 text-rose-200 border-rose-500/40 font-bold',
  E: 'bg-amber-500/20 text-amber-200 border-amber-500/35 font-semibold',
  S: 'bg-sky-500/15 text-sky-200 border-sky-500/30',
  '—': 'bg-slate-900/50 text-slate-600 border-slate-800',
};

export const AuditMethodologyPanel: React.FC = () => {
  const [data, setData] = useState<MethodologyPayload | null>(null);
  const [subTab, setSubTab] = useState<'matrix' | 'risks' | 'cycles' | 'changelog'>('matrix');
  const [typFilter, setTypFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = async () => {
    const res = await fetch('/api/audit-methodology');
    if (res.ok) {
      setData(await res.json());
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleLevelChange = async (riskId: string, newLevel: RiskFocusLevel, canonicalLevel: RiskFocusLevel) => {
    let reason = `Updated ${riskId} app-wide focus level to ${newLevel}`;
    if (canonicalLevel === 'mandatory' && newLevel !== 'mandatory') {
      const prompted = window.prompt(
        `D15 Guardrail: ${riskId} is canonical MANDATORY. Provide an explicit logged reason to change it to "${newLevel}":`,
      );
      if (!prompted || !prompted.trim()) return;
      reason = prompted.trim();
    }
    setBusyId(riskId);
    setStatusMsg(null);
    setErrMsg(null);
    try {
      const res = await fetch('/api/audit-methodology/risk-level', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ risk_id: riskId, new_level: newLevel, actor: 'Simon', reason }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrMsg(body.error || 'Failed to update risk level');
      } else {
        setData(body);
        setStatusMsg(`${riskId} updated to ${newLevel} (logged in Audit Methodology change log).`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleReset = async () => {
    setBusyId('RESET');
    setStatusMsg(null);
    setErrMsg(null);
    try {
      const res = await fetch('/api/audit-methodology/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'Simon' }),
      });
      const body = await res.json();
      if (res.ok) {
        setData(body);
        setStatusMsg('Reset all 50 risks (R01–R50) to shipped Canonical v4 defaults.');
      } else {
        setErrMsg(body.error || 'Reset failed');
      }
    } finally {
      setBusyId(null);
    }
  };

  if (!data) {
    return (
      <div className="p-6 text-xs text-slate-400">Loading Canonical v4 Audit Methodology (20 cycles, 12×20 matrix, R01–R50)…</div>
    );
  }

  const filteredRisks = data.risks.filter((r) => {
    if (typFilter !== 'all' && r.typology_id !== typFilter) return false;
    if (levelFilter !== 'all' && r.effective_level !== levelFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.typology_label.toLowerCase().includes(q) ||
        r.owner_cycles.some((c) => c.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const mandatoryCount = data.risks.filter((r) => r.effective_level === 'mandatory').length;
  const fraudCount = data.risks.filter((r) => r.fraud_candidate).length;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-[#091224] p-4">
        <div>
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">
              Audit Methodology — Canonical v4 (20 Cycles · 12×20 Matrix · 50 Risks R01–R50)
            </h3>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
              {data.state.version}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            App-wide defaults (D14/D15): snapshot pinned at engagement creation. Mandatory risks are locked at engagement level; non-mandatory overrides require a logged reason shown in the report.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          disabled={busyId === 'RESET'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-slate-200 cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset to Canonical Defaults
        </button>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-950/50 border border-emerald-500/30 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {statusMsg}
        </div>
      )}
      {errMsg && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/30 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {errMsg}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'matrix', label: `12×20 Risk Matrix (${data.typologies.length}×${data.cycles.length})` },
          { id: 'risks', label: `50 Focus Risks R01–R50 (${mandatoryCount} mandatory · ${fraudCount} fraud)` },
          { id: 'cycles', label: `20 Canonical Cycles (3 Always · 9 Min · 8 Cond)` },
          { id: 'changelog', label: `Change Log (${data.state.changelog.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
              subTab === t.id
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-slate-900/70 border-slate-700/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 12x20 Matrix */}
      {subTab === 'matrix' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#070E1D] p-3 overflow-x-auto">
          <div className="flex items-center gap-4 mb-2.5 text-[10px] text-slate-400">
            <span><strong className="text-rose-300">C</strong> = Critical (mandatory locked)</span>
            <span><strong className="text-amber-300">E</strong> = Elevated (default)</span>
            <span><strong className="text-sky-300">S</strong> = Standard (optional/default)</span>
            <span><strong className="text-slate-500">—</strong> = Not expected (conditional)</span>
          </div>
          <table className="w-full text-[10px] font-mono border-collapse">
            <thead>
              <tr className="border-b border-slate-700/80 text-slate-300">
                <th className="text-left py-1.5 px-2 sticky left-0 bg-[#070E1D] min-w-[140px]">Starreveld Typology</th>
                {data.cycles.map((c) => (
                  <th key={c.code} className="py-1.5 px-1 text-center" title={`${c.name} (${c.scopingGroup})`}>
                    <div>{c.code}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.typologies.map((typ) => (
                <tr key={typ.id} className="border-b border-slate-800/70 hover:bg-slate-900/50">
                  <td className="py-1.5 px-2 font-sans font-semibold text-slate-200 sticky left-0 bg-[#070E1D]" title={typ.coreModel}>
                    {typ.shortLabel}
                  </td>
                  {data.cycles.map((c) => {
                    const code = data.matrix[typ.id]?.[c.code] ?? '—';
                    return (
                      <td key={c.code} className="p-0.5 text-center">
                        <span
                          className={`inline-block w-7 py-0.5 rounded border text-[10px] ${CELL_STYLE[code]}`}
                          title={`${typ.label} × ${c.name} (${c.code}): ${code}`}
                        >
                          {code}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 50 Risks R01-R50 */}
      {subTab === 'risks' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typFilter}
              onChange={(e) => setTypFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
            >
              <option value="all">All 12 Typologies</option>
              {data.typologies.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
            >
              <option value="all">All Levels</option>
              <option value="mandatory">Mandatory (locked at engagement)</option>
              <option value="default">Default</option>
              <option value="optional">Optional</option>
            </select>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search R01–R50, cycle, keyword…"
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
            />
            <span className="text-[11px] font-mono text-slate-400">Showing {filteredRisks.length} / {data.risks.length}</span>
          </div>

          <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
            {filteredRisks.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-700/70 bg-[#081020] p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 font-mono text-[11px] font-bold text-amber-200">
                      {r.id}
                    </span>
                    <span className="text-xs font-bold text-slate-100">{r.title}</span>
                    {r.fraud_candidate && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[10px] font-semibold text-rose-200">
                        <ShieldAlert className="w-3 h-3" /> Fraud Candidate
                      </span>
                    )}
                    {r.effective_level === 'mandatory' && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-semibold text-emerald-200">
                        <Lock className="w-2.5 h-2.5" /> Locked at Engagement
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400">{r.typology_label}</span>
                    <select
                      value={r.effective_level}
                      disabled={busyId === r.id}
                      onChange={(e) => void handleLevelChange(r.id, e.target.value as RiskFocusLevel, r.focus_level)}
                      className="px-2 py-1 rounded bg-slate-900 border border-slate-600 text-[11px] font-mono text-slate-100"
                    >
                      <option value="mandatory">mandatory</option>
                      <option value="default">default</option>
                      <option value="optional">optional</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-sky-300">
                  Owner cycles: {r.owner_cycles.join(' · ')}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-slate-300 pt-1">
                  <div><strong className="text-slate-400">Why:</strong> {r.why}</div>
                  <div><strong className="text-slate-400">Signal:</strong> {r.signal}</div>
                  <div><strong className="text-slate-400">Required response:</strong> {r.required_response}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 20 Canonical Cycles */}
      {subTab === 'cycles' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#070E1D] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-700/80 text-slate-400 text-[10px] uppercase">
                <th className="py-2 px-3 text-left">#</th>
                <th className="py-2 px-3 text-left">Code</th>
                <th className="py-2 px-3 text-left">Cycle Name</th>
                <th className="py-2 px-3 text-left">Scoping Group</th>
                <th className="py-2 px-3 text-left">Presence Test</th>
                <th className="py-2 px-3 text-left">FS Element / Boundary</th>
              </tr>
            </thead>
            <tbody>
              {data.cycles.map((c) => (
                <tr key={c.code} className="border-b border-slate-800/70 hover:bg-slate-900/40">
                  <td className="py-2 px-3 font-mono text-slate-500">{c.index}</td>
                  <td className="py-2 px-3 font-mono font-bold text-amber-300">{c.code}</td>
                  <td className="py-2 px-3 font-semibold text-slate-100">{c.name}</td>
                  <td className="py-2 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                        c.scopingGroup === 'always_applicable'
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                          : c.scopingGroup === 'minimum_expected'
                            ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                            : 'bg-amber-500/15 text-amber-200 border border-amber-500/35'
                      }`}
                    >
                      {c.scopingGroup === 'always_applicable'
                        ? 'ALWAYS APPLICABLE'
                        : c.scopingGroup === 'minimum_expected'
                          ? 'MINIMUM EXPECTED'
                          : 'CONDITIONAL'}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-[11px] text-slate-300">
                    {c.requiresPresenceTest ? 'FS presence test (cited)' : 'None (financial data = applicable)'}
                  </td>
                  <td className="py-2 px-3 text-[11px] text-slate-400">{c.fsElementDescription}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Change Log */}
      {subTab === 'changelog' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#070E1D] p-3 space-y-2 max-h-[420px] overflow-y-auto">
          {data.state.changelog.map((entry) => (
            <div key={entry.id} className="flex flex-wrap items-start justify-between gap-2 p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  <History className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-mono font-bold text-slate-100">{entry.target_id}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-amber-300">{entry.action}</span>
                  <span className="text-[11px] text-slate-400">{entry.previous_value} → <strong className="text-emerald-300">{entry.new_value}</strong></span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1">{entry.reason}</p>
              </div>
              <div className="text-[10px] font-mono text-slate-500 text-right">
                <div>{entry.actor}</div>
                <div>{new Date(entry.timestamp).toLocaleString()}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
