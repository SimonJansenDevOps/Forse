import React, { useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ExternalLink,
  PlusCircle,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { KnownFraudInput, RunState } from '@shared/schemas';

interface Props {
  run: RunState | null;
  onOpenEvidence: (ref: string) => void;
  onUpdatedRun: (state: RunState) => void;
}

function fmtRatio(val: number | null, unit: string): string {
  if (val === null) return '—';
  if (unit === '%') return `${val.toFixed(1)}%`;
  if (unit === 'days') return `${val.toFixed(1)}d`;
  if (unit === 'x') return `${val.toFixed(2)}x`;
  return val.toFixed(2);
}

export const FsHealthAndFraudView: React.FC<Props> = ({
  run,
  onOpenEvidence,
  onUpdatedRun,
}) => {
  const fsRep = run?.fs_health_report ?? null;
  const fraudRep = run?.fraud_consideration_report ?? null;

  const [kfDesc, setKfDesc] = useState('');
  const [kfAmt, setKfAmt] = useState('');
  const [kfCat, setKfCat] = useState<KnownFraudInput['category']>('iban_diversion');
  const [kfRef, setKfRef] = useState('');
  const [kfBy, setKfBy] = useState('');
  const [submittingKf, setSubmittingKf] = useState(false);

  const handleAddKnownFraud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!run) return;
    setSubmittingKf(true);
    try {
      const res = await fetch(`/api/runs/${run.id}/known-fraud`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: kfDesc.trim(),
          amount_eur: Number(kfAmt),
          category: kfCat,
          evidence_ref: kfRef.trim() || undefined,
          added_by: kfBy.trim() || 'Engagement Reviewer',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        onUpdatedRun(data.state);
      }
    } finally {
      setSubmittingKf(false);
    }
  };

  if (!run) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-slate-400">
        Run an engagement to inspect Financial Statement Health &amp; Fraud Consideration reports.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* =================================================================== */}
      {/* PART A: FINANCIAL STATEMENT HEALTH CHECKER                          */}
      {/* =================================================================== */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-extrabold text-white">
                Financial Statement Health Checker (3 Independent FS Workers + Independent Reviewers)
              </h2>
              <p className="text-xs text-slate-400">
                TB comparison assumed done · Math Accuracy + Cast &amp; Call (Policies &amp;
                Directors Report) + 16-Ratio Detailed Outlook · Zero invented benchmarks
              </p>
            </div>
          </div>
          {fsRep && (
            <span
              className={`px-3 py-1 rounded-full font-mono text-xs font-bold border ${
                fsRep.fs_verdict === 'CLEAN_FS'
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : fsRep.fs_verdict === 'FS_ERRORS_FOUND'
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              {fsRep.fs_verdict === 'CLEAN_FS'
                ? `CLEAN FS · ${fsRep.math_checks_passed}/${fsRep.math_checks_total} Casts Verified`
                : fsRep.fs_verdict === 'FS_ERRORS_FOUND'
                  ? `${fsRep.fs_errors_count} FS ERROR(S) FOUND · ${fsRep.math_checks_passed}/${fsRep.math_checks_total} Casts OK`
                  : 'NO DRAFT FS UPLOADED'}
            </span>
          )}
        </div>

        {!fsRep || !fsRep.available ? (
          <p className="text-xs text-slate-400">
            Upload a Draft Financial Statements PDF + Management/Directors Report PDF in the Upload
            &amp; ERP tab to run full FS Health checks.
          </p>
        ) : (
          <>
            {/* General Elements Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="font-mono text-[9.5px] uppercase text-slate-400">Entity</div>
                <div className="font-semibold text-white mt-0.5 truncate">{fsRep.general_elements.entity}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="font-mono text-[9.5px] uppercase text-slate-400">Framework</div>
                <div className="font-semibold text-cyan-200 mt-0.5 truncate">{fsRep.general_elements.framework}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="font-mono text-[9.5px] uppercase text-slate-400">Currency</div>
                <div className="font-semibold text-white mt-0.5">{fsRep.general_elements.currency}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="font-mono text-[9.5px] uppercase text-slate-400">Approval Date</div>
                <div className="font-semibold text-white mt-0.5">{fsRep.general_elements.approval_date}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="font-mono text-[9.5px] uppercase text-slate-400">Going Concern</div>
                <div className="font-semibold text-emerald-300 mt-0.5">
                  {fsRep.general_elements.going_concern_stated ? 'Stated (p.1)' : 'Not stated'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                <div className="font-mono text-[9.5px] uppercase text-slate-400">FS Documents</div>
                <div className="font-mono text-[10.5px] text-amber-300 mt-0.5 truncate">
                  {fsRep.fs_filename}
                </div>
              </div>
            </div>

            {/* FS Findings (Cast, Note-to-Face, Policy, Directors Report Quoted Both Sides) */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-mono font-bold uppercase text-amber-300">
                1 &amp; 2. Mathematical Accuracy, Cast &amp; Call, and Directors Report Findings (
                {fsRep.findings.length})
              </h3>
              {fsRep.findings.length === 0 ? (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-3.5 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{fsRep.reviewer_summary}</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {fsRep.findings.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-xl border border-rose-500/50 bg-rose-950/20 p-3.5 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-rose-500/25 text-rose-200 font-bold uppercase">
                            {f.severity}
                          </span>
                          <span className="text-amber-300 font-bold">
                            Page {f.page} · {f.note_or_line}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenEvidence(f.source_ref)}
                            className="inline-flex items-center gap-1 rounded bg-slate-900 hover:bg-cyan-950 border border-cyan-500/40 px-2 py-0.5 text-[10.5px] text-cyan-300 font-bold"
                          >
                            Verify {f.source_ref} <ExternalLink className="w-3 h-3" />
                          </button>
                          {f.secondary_ref && (
                            <button
                              type="button"
                              onClick={() => onOpenEvidence(f.secondary_ref!)}
                              className="inline-flex items-center gap-1 rounded bg-slate-900 hover:bg-cyan-950 border border-cyan-500/40 px-2 py-0.5 text-[10.5px] text-cyan-300 font-bold"
                            >
                              Verify {f.secondary_ref} <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 font-mono text-[11px]">
                        <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                          <span className="text-slate-400">Expected:</span>{' '}
                          <span className="text-emerald-300 font-bold">{f.expected_value}</span>
                        </div>
                        <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                          <span className="text-slate-400">Shown:</span>{' '}
                          <span className="text-rose-300 font-bold">{f.shown_value}</span>
                        </div>
                        <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                          <span className="text-slate-400">Difference:</span>{' '}
                          <span className="text-amber-300 font-bold">{f.difference}</span>
                        </div>
                      </div>

                      <p className="text-slate-200">{f.description}</p>

                      {(f.quoted_fs || f.quoted_other) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono">
                          {f.quoted_fs && (
                            <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-2 text-slate-300">
                              <div className="text-[9.5px] uppercase text-cyan-400 mb-0.5">
                                Quoted (FS)
                              </div>
                              “{f.quoted_fs}”
                            </div>
                          )}
                          {f.quoted_other && (
                            <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-2 text-slate-300">
                              <div className="text-[9.5px] uppercase text-amber-400 mb-0.5">
                                Quoted (Counter-Source / Note / Directors Report)
                              </div>
                              “{f.quoted_other}”
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Detailed Outlook — 16 Ratios Table */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-mono font-bold uppercase text-cyan-300">
                3. Detailed FS Outlook — 16 Primary Ratios (2025 vs 2024 · Computed Strictly From FS)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 font-mono text-[10px] uppercase text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-2.5">Group</th>
                      <th className="p-2.5">Ratio</th>
                      <th className="p-2.5 text-right">FY2025</th>
                      <th className="p-2.5 text-right">FY2024</th>
                      <th className="p-2.5">Trend</th>
                      <th className="p-2.5">Company-Specific Meaning</th>
                      <th className="p-2.5">Refs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {fsRep.ratios.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-900/40">
                        <td className="p-2.5 font-mono text-[10.5px] text-amber-300">{r.group}</td>
                        <td className="p-2.5">
                          <div className="font-semibold text-white">{r.name}</div>
                          <div className="text-[10px] font-mono text-slate-500">{r.formula}</div>
                        </td>
                        <td className="p-2.5 font-mono text-right font-bold text-cyan-200">
                          {fmtRatio(r.value_2025, r.unit)}
                        </td>
                        <td className="p-2.5 font-mono text-right text-slate-400">
                          {fmtRatio(r.value_2024, r.unit)}
                        </td>
                        <td className="p-2.5 font-mono text-[10.5px]">
                          {r.trend === 'improving' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <TrendingUp className="w-3.5 h-3.5" /> Improving
                            </span>
                          ) : r.trend === 'deteriorating' ? (
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <TrendingDown className="w-3.5 h-3.5" /> Watch
                            </span>
                          ) : (
                            <span className="text-slate-400">{r.trend}</span>
                          )}
                        </td>
                        <td className="p-2.5 text-slate-300 text-[11px] leading-snug max-w-md">
                          {r.company_meaning}
                        </td>
                        <td className="p-2.5">
                          <div className="flex flex-wrap gap-1">
                            {r.source_refs.slice(0, 2).map((ref) => (
                              <button
                                key={ref}
                                type="button"
                                onClick={() => onOpenEvidence(ref)}
                                className="rounded bg-slate-800 hover:bg-cyan-950 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300"
                              >
                                {ref}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3">
                  <div className="font-mono text-[10px] uppercase text-emerald-300 font-bold mb-1.5">
                    Strengths
                  </div>
                  <ul className="space-y-1 text-slate-200 list-disc list-inside">
                    {fsRep.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3">
                  <div className="font-mono text-[10px] uppercase text-amber-300 font-bold mb-1.5">
                    Watch Points &amp; Risks
                  </div>
                  <ul className="space-y-1 text-slate-200 list-disc list-inside">
                    {fsRep.risks.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-3">
                  <div className="font-mono text-[10px] uppercase text-cyan-300 font-bold mb-1.5">
                    Going-Concern Assessment
                  </div>
                  <p className="text-slate-200 leading-relaxed">{fsRep.going_concern_assessment}</p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* =================================================================== */}
      {/* PART B: FRAUD CONSIDERATION BOT + KNOWN-FRAUD FINANCIAL IMPACT      */}
      {/* =================================================================== */}
      {fraudRep && (
        <div className="rounded-2xl border border-rose-500/40 bg-slate-900/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 text-rose-400" />
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Fraud Consideration Bot + Independent Fraud Reviewer
                </h2>
                <p className="text-xs text-slate-400">
                  Strictly distinguishes: Susceptibility vs Control Design Deficiency vs Operating
                  Failure vs Confirmed Fraud
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs">
              <span
                className={`px-3 py-1 rounded-full font-bold border ${
                  fraudRep.susceptibility_rating === 'LOW'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : fraudRep.susceptibility_rating === 'HIGH_CONFIRMED_EXPOSURE'
                      ? 'bg-rose-500/25 border-rose-400 text-rose-100'
                      : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                }`}
              >
                Susceptibility: {fraudRep.susceptibility_rating.replace(/_/g, ' ')}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-cyan-200">
                Reviewer: {fraudRep.reviewer_verdict.toUpperCase()}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3.5 text-xs text-amber-100 leading-relaxed">
            <strong>Classification Distinction ({fraudRep.classification.replace(/_/g, ' ')}):</strong>{' '}
            {fraudRep.distinction_statement}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2">
              <div className="font-mono text-[10px] uppercase text-rose-300 font-bold">
                Risk Areas &amp; Evidence Anchors
              </div>
              {fraudRep.risk_areas.map((ra, idx) => (
                <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-bold text-white">{ra.area}</span>
                    <span className="text-amber-300">
                      {ra.factor} · {ra.level}
                    </span>
                  </div>
                  <p className="text-slate-300 text-[11px]">{ra.rationale}</p>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {ra.evidence_refs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() => onOpenEvidence(ref)}
                        className="inline-flex items-center gap-0.5 rounded bg-slate-800 hover:bg-cyan-950 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300"
                      >
                        {ref} <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2.5">
              <div className="font-mono text-[10px] uppercase text-cyan-300 font-bold">
                Recommended Audit Procedures &amp; Reviewer Check
              </div>
              <ul className="space-y-1.5 text-slate-200 list-disc list-inside">
                {fraudRep.recommended_procedures.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/25 p-2.5 text-[11px] text-emerald-200">
                <strong>Independent Fraud Reviewer:</strong> {fraudRep.reviewer_notes}
              </div>
            </div>
          </div>

          {/* Interactive Known-Fraud Input & Financial Impact Tracer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-800">
            <form
              onSubmit={handleAddKnownFraud}
              className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-2.5 text-xs"
            >
              <div className="font-mono text-[10.5px] uppercase text-amber-300 font-bold flex items-center gap-1.5">
                <PlusCircle className="w-4 h-4" /> User-Add Known Fraud Element → Trace FS Impact
              </div>
              <input
                value={kfDesc}
                onChange={(e) => setKfDesc(e.target.value)}
                required
                placeholder="Known fraud description..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={kfAmt}
                  onChange={(e) => setKfAmt(e.target.value)}
                  required
                  placeholder="Amount (€)"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
                />
                <select
                  value={kfCat}
                  onChange={(e) => setKfCat(e.target.value as any)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                >
                  <option value="iban_diversion">IBAN Diversion</option>
                  <option value="ghost_vendor">Ghost Vendor</option>
                  <option value="duplicate_payment">Duplicate Payment</option>
                  <option value="approval_bypass">Approval Bypass</option>
                  <option value="revenue_cutoff">Revenue Cut-Off</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={kfRef}
                  onChange={(e) => setKfRef(e.target.value)}
                  placeholder="Evidence Ref (e.g. AP-058)"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
                />
                <input
                  value={kfBy}
                  onChange={(e) => setKfBy(e.target.value)}
                  placeholder="Added by"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={submittingKf}
                className="w-full rounded-xl bg-rose-500 hover:bg-rose-400 py-2 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {submittingKf ? 'Recalculating FS Impact…' : 'Add Known Fraud & Trace FS / Ratio Impact'}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-2.5 text-xs">
              <div className="font-mono text-[10.5px] uppercase text-cyan-300 font-bold">
                Financial Impact Estimation (Traced to FS, Ratios &amp; Materiality)
              </div>
              {!fraudRep.financial_impact ? (
                <p className="text-slate-400 py-4">
                  No confirmed fraud amount in this engagement. Add a known fraud element on the left
                  to model restated FS lines, ratios, and materiality impact.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-rose-950/35 border border-rose-500/40 px-3 py-2 font-mono">
                    <span className="text-rose-200 font-bold">
                      Known / Confirmed Amount: €
                      {fraudRep.financial_impact.confirmed_or_known_amount_eur.toLocaleString('en-US')}
                    </span>
                    <span className="text-amber-300 font-bold">
                      {fraudRep.financial_impact.pct_of_materiality}% of €100,000 Materiality
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="text-[9.5px] uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-1.5 pr-2">FS Line</th>
                          <th className="py-1.5 px-2 text-right">Reported</th>
                          <th className="py-1.5 px-2 text-right">Adjusted</th>
                          <th className="py-1.5 pl-2 text-right">Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {fraudRep.financial_impact.fs_line_impacts.map((l, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 pr-2 text-slate-200 font-sans">{l.line}</td>
                            <td className="py-1.5 px-2 text-right text-slate-400">
                              €{l.reported_eur.toLocaleString('en-US')}
                            </td>
                            <td className="py-1.5 px-2 text-right text-white font-bold">
                              €{l.adjusted_eur.toLocaleString('en-US')}
                            </td>
                            <td
                              className={`py-1.5 pl-2 text-right font-bold ${
                                l.delta_eur < 0 ? 'text-rose-300' : 'text-amber-300'
                              }`}
                            >
                              {l.delta_eur > 0 ? '+' : ''}€{l.delta_eur.toLocaleString('en-US')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                    {fraudRep.financial_impact.ratio_impacts.map((ri, idx) => (
                      <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/80 p-2">
                        <div className="text-slate-400 text-[9.5px] uppercase">{ri.ratio}</div>
                        <div className="text-white font-bold mt-0.5">
                          {ri.reported} → <span className="text-amber-300">{ri.restated}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-sans mt-0.5">{ri.note}</div>
                      </div>
                    ))}
                  </div>

                  <div className="text-[11px] text-cyan-200">
                    <strong>Cash &amp; OCF:</strong> {fraudRep.financial_impact.cash_and_ocf_impact}
                  </div>
                  <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-2 text-[11px] text-amber-200 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{fraudRep.financial_impact.extrapolated_exposure_uncertainty}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
