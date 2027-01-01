import React, { useEffect, useState } from 'react';
import { Download, FileSearch, GitCommitHorizontal, Search } from 'lucide-react';
import type { RunState } from '@shared/schemas';

interface Props {
  dataset: any | null;
  run: RunState | null;
  highlightedRef: string | null;
  onClearHighlight: () => void;
}

type SourceTab =
  | 'ap'
  | 'je'
  | 'vendors'
  | 'changelog'
  | 'bank'
  | 'invoices'
  | 'expenses'
  | 'emails'
  | 'draft_fs'
  | 'directors'
  | 'auditors'
  | 'extra'
  | 'ic'
  | 'tb'
  | 'docs'
  | 'handoffs';

function tabForRef(ref: string): SourceTab {
  if (ref.startsWith('EXTRA-')) return 'extra';
  if (ref.startsWith('FS-')) return 'draft_fs';
  if (ref.startsWith('MGMT-')) return 'directors';
  if (ref.startsWith('AUD-')) return 'auditors';
  if (ref.startsWith('AP-')) return 'ap';
  if (ref.startsWith('JE-')) return 'je';
  if (ref.startsWith('V-')) return 'vendors';
  if (ref.startsWith('CHG-')) return 'changelog';
  if (ref.startsWith('BANK-')) return 'bank';
  if (ref.startsWith('INV-')) return 'invoices';
  if (ref.startsWith('EXP-')) return 'expenses';
  if (ref.startsWith('EMAIL-')) return 'emails';
  if (ref.startsWith('IC-')) return 'ic';
  if (ref.startsWith('TB-')) return 'tb';
  return 'docs';
}

export const EvidenceAndTrailView: React.FC<Props> = ({
  dataset,
  run,
  highlightedRef,
  onClearHighlight,
}) => {
  const [sourceTab, setSourceTab] = useState<SourceTab>('ap');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (highlightedRef) {
      setSourceTab(tabForRef(highlightedRef));
      setQuery(highlightedRef);
    }
  }, [highlightedRef]);

  const exportAuditTrail = () => {
    if (!run) return;
    const blob = new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forse-audit-trail-${run.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const q = query.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-200">
              Primary Evidence Viewer &amp; Full Audit Trail — {dataset?.metadata?.name ?? 'Engagement'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!e.target.value) onClearHighlight();
                }}
                placeholder="Filter ref (AP-058, CHG-2025-083, EXP-2025-091...)"
                className="rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs font-mono text-slate-200 focus:border-cyan-400 focus:outline-none w-72"
              />
            </div>
            {run && (
              <button
                type="button"
                onClick={exportAuditTrail}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-1.5 text-xs font-semibold text-cyan-200"
              >
                <Download className="w-3.5 h-3.5" /> Export Audit Trail JSON
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['draft_fs', `Draft FS PDF (${dataset?.draft_fs?.pages?.length ?? 0}p)`],
              ['directors', `Directors Report (${dataset?.directors_report?.pages?.length ?? 0}p)`],
              ['auditors', `Auditor's Report`],
              ['extra', `Extra Docs (${dataset?.extra_documents?.length ?? 0})`],
              ['ap', `AP Ledger (${dataset?.ap_transactions?.length ?? 0})`],
              ['je', `JE Lines (${dataset?.journal_entries?.length ?? 0})`],
              ['vendors', `Vendors (${dataset?.vendors?.length ?? 0})`],
              ['changelog', `Change Log 09 (${dataset?.vendor_change_log?.length ?? 0})`],
              ['bank', `Bank Stmt 07 (${dataset?.bank_statement?.length ?? 0})`],
              ['invoices', `Invoices 06 (${dataset?.supplier_invoices?.length ?? 0})`],
              ['expenses', `Expense Claims 14 (${dataset?.expense_claims?.length ?? 0})`],
              ['emails', `Emails 12-13 (${dataset?.emails?.length ?? 0})`],
              ['ic', `Intercompany (${dataset?.intercompany?.length ?? 0})`],
              ['tb', `Trial Balance (${dataset?.trial_balance?.length ?? 0})`],
              ['docs', `Process & Docs (${dataset?.metadata?.documents?.length ?? 0})`],
              ['handoffs', `Handoffs (${run?.handoffs?.length ?? 0})`],
            ] as Array<[SourceTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSourceTab(id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                sourceTab === id
                  ? 'bg-amber-400/20 text-amber-200 border border-amber-400/50'
                  : 'bg-slate-950/70 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto max-h-[520px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70">
          {!dataset ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading engagement store...</div>
          ) : sourceTab === 'draft_fs' ? (
            <div className="p-4 space-y-3">
              {!dataset.draft_fs ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No Draft Financial Statements PDF loaded in this engagement.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-3 text-xs">
                    <span className="font-mono font-bold text-cyan-200">
                      Original Document: {dataset.draft_fs.filename} ({dataset.draft_fs.pages?.length ?? 0} pages)
                    </span>
                    {highlightedRef && highlightedRef.startsWith('FS-') && (
                      <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-amber-200 font-mono text-[10px]">
                        Cited Ref: {highlightedRef}
                      </span>
                    )}
                  </div>
                  {(dataset.draft_fs.pages ?? []).map((rawPage: string | { page: number; text: string }, idx: number) => {
                    const pageNum = typeof rawPage === 'string' ? idx + 1 : rawPage.page;
                    const pageText = typeof rawPage === 'string' ? rawPage : rawPage.text;
                    const totalPages = dataset.draft_fs.pages?.length ?? 0;
                    const pageMatch = highlightedRef?.match(/^FS-P(\d+)/i);
                    const isCitedPage = pageMatch ? Number(pageMatch[1]) === pageNum : false;
                    return (
                      <div
                        key={pageNum}
                        className={`rounded-xl border p-3.5 text-xs ${
                          isCitedPage
                            ? 'border-cyan-400 bg-cyan-950/30 shadow-[0_0_20px_rgba(34,211,238,0.18)]'
                            : 'border-slate-800 bg-slate-900/60'
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono text-[11px] font-bold mb-2">
                          <span className={isCitedPage ? 'text-cyan-300' : 'text-amber-300'}>
                            {dataset.draft_fs.filename} — Page {pageNum} of {totalPages}
                          </span>
                          {isCitedPage && (
                            <span className="px-2 py-0.5 rounded bg-cyan-500/25 text-cyan-200 text-[10px]">
                              MATCHED CITATION PAGE ({highlightedRef})
                            </span>
                          )}
                        </div>
                        <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {pageText}
                        </pre>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          ) : sourceTab === 'directors' ? (
            <div className="p-4 space-y-3">
              {!dataset.directors_report ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No Management / Directors Report PDF loaded in this engagement.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 text-xs">
                    <span className="font-mono font-bold text-amber-200">
                      Original Document: {dataset.directors_report.filename}
                    </span>
                    {highlightedRef && highlightedRef.startsWith('MGMT-') && (
                      <span className="px-2 py-0.5 rounded bg-cyan-500/25 text-cyan-200 font-mono text-[10px]">
                        Cited Ref: {highlightedRef}
                      </span>
                    )}
                  </div>
                  {(dataset.directors_report.pages ?? []).map((rawPage: string | { page: number; text: string }, idx: number) => {
                    const pageNum = typeof rawPage === 'string' ? idx + 1 : rawPage.page;
                    const pageText = typeof rawPage === 'string' ? rawPage : rawPage.text;
                    return (
                      <div
                        key={pageNum}
                        className={`rounded-xl border p-3.5 text-xs ${
                          highlightedRef?.startsWith('MGMT-')
                            ? 'border-cyan-400 bg-cyan-950/25'
                            : 'border-slate-800 bg-slate-900/60'
                        }`}
                      >
                        <div className="font-mono text-[11px] font-bold text-amber-300 mb-2">
                          {dataset.directors_report.filename} — Page {pageNum}
                        </div>
                        <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {pageText}
                        </pre>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          ) : sourceTab === 'auditors' ? (
            <div className="p-4 space-y-3">
              {!dataset.auditors_report_text ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No Draft Auditor&apos;s Report PDF loaded in this engagement.
                </p>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs">
                  <div className="font-mono text-[11px] font-bold text-amber-300 mb-2">
                    Draft Auditor&apos;s Report (FY2025)
                  </div>
                  <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {dataset.auditors_report_text}
                  </pre>
                </div>
              )}
            </div>
          ) : sourceTab === 'extra' ? (
            <div className="p-4 space-y-3">
              {(dataset.extra_documents ?? []).length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No extra supplemental documents attached to this engagement yet. Attach extra files in Upload &amp; ERP to evaluate them individually.
                </p>
              ) : (
                dataset.extra_documents.map((doc: any) => (
                  <div
                    key={doc.doc_id}
                    className={`rounded-xl border p-3.5 text-xs ${
                      highlightedRef?.toUpperCase() === doc.doc_id?.toUpperCase()
                        ? 'border-cyan-400 bg-cyan-950/30 shadow-[0_0_20px_rgba(34,211,238,0.18)]'
                        : 'border-indigo-500/40 bg-indigo-950/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] font-bold mb-2">
                      <span className="text-cyan-300">
                        {doc.doc_id} · {doc.filename} ({doc.rows_summary})
                      </span>
                      <span className="text-slate-400 text-[10px]">
                        SHA-256: {String(doc.sha256 || '').slice(0, 12)}
                      </span>
                    </div>
                    <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {doc.text}
                    </pre>
                  </div>
                ))
              )}
            </div>
          ) : sourceTab === 'ap' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 sticky top-0 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">AP ID</th>
                  <th className="p-2.5">Vendor</th>
                  <th className="p-2.5">Invoice</th>
                  <th className="p-2.5">PO / GRN</th>
                  <th className="p-2.5">Entry / 1st / Final</th>
                  <th className="p-2.5">Paid Date</th>
                  <th className="p-2.5 text-right">Amount (€)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.ap_transactions ?? [])
                  .filter((t: any) => !q || JSON.stringify(t).toLowerCase().includes(q))
                  .map((t: any) => (
                    <tr
                      key={t.id}
                      className={
                        highlightedRef === t.id
                          ? 'bg-cyan-500/25 text-white'
                          : 'text-slate-300 hover:bg-slate-900/50'
                      }
                    >
                      <td className="p-2.5 font-bold text-cyan-300">{t.id}</td>
                      <td className="p-2.5">
                        {t.vendor_name} <span className="text-slate-500">({t.vendor_id})</span>
                      </td>
                      <td className="p-2.5">{t.invoice_no}</td>
                      <td className="p-2.5">
                        {t.po_id ?? <span className="text-rose-400 font-bold">NONE</span>} /{' '}
                        {t.grn_id ?? <span className="text-rose-400 font-bold">NONE</span>}
                      </td>
                      <td className="p-2.5">
                        {t.entered_by} / {t.first_approval} / {t.final_approval}
                      </td>
                      <td className="p-2.5">{t.payment_date}</td>
                      <td className="p-2.5 text-right font-semibold">
                        €{Number(t.amount).toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : sourceTab === 'changelog' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 sticky top-0 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">Change ID</th>
                  <th className="p-2.5">Timestamp</th>
                  <th className="p-2.5">Vendor</th>
                  <th className="p-2.5">Field</th>
                  <th className="p-2.5">Old → New</th>
                  <th className="p-2.5">Entered / Approved</th>
                  <th className="p-2.5">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.vendor_change_log ?? [])
                  .filter((c: any) => !q || JSON.stringify(c).toLowerCase().includes(q))
                  .map((c: any) => (
                    <tr
                      key={c.id}
                      className={
                        highlightedRef === c.id
                          ? 'bg-cyan-500/25 text-white'
                          : c.field === 'bank_iban'
                            ? 'bg-amber-950/25 text-amber-100'
                            : 'text-slate-300'
                      }
                    >
                      <td className="p-2.5 font-bold text-cyan-300">{c.id}</td>
                      <td className="p-2.5">{c.changed_at}</td>
                      <td className="p-2.5">
                        {c.vendor_id} {c.vendor_name}
                      </td>
                      <td className="p-2.5">{c.field}</td>
                      <td className="p-2.5">
                        {c.old_value} → <span className="text-amber-300 font-bold">{c.new_value}</span>
                      </td>
                      <td className="p-2.5">
                        {c.entered_by} / {c.approved_by}
                      </td>
                      <td className="p-2.5">{c.verification}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : sourceTab === 'bank' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 sticky top-0 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">Ref</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Description</th>
                  <th className="p-2.5">Payee IBAN</th>
                  <th className="p-2.5 text-right">Debit (€)</th>
                  <th className="p-2.5 text-right">Credit (€)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.bank_statement ?? [])
                  .filter((b: any) => !q || JSON.stringify(b).toLowerCase().includes(q))
                  .map((b: any) => (
                    <tr
                      key={b.id}
                      className={
                        highlightedRef === b.id || highlightedRef === b.ap_ref
                          ? 'bg-cyan-500/25 text-white'
                          : 'text-slate-300'
                      }
                    >
                      <td className="p-2.5 font-bold text-cyan-300">{b.id}</td>
                      <td className="p-2.5">{b.date}</td>
                      <td className="p-2.5">{b.description}</td>
                      <td className="p-2.5 text-amber-300">{b.payee_iban ?? '—'}</td>
                      <td className="p-2.5 text-right">
                        {b.debit > 0 ? `€${Number(b.debit).toLocaleString('en-US')}` : '—'}
                      </td>
                      <td className="p-2.5 text-right">
                        {b.credit > 0 ? `€${Number(b.credit).toLocaleString('en-US')}` : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : sourceTab === 'expenses' ? (
            <div className="p-4 space-y-2.5">
              {(dataset.expense_claims ?? []).length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No director expense claims in this engagement set.
                </p>
              ) : (
                dataset.expense_claims.map((e: any) => (
                  <div
                    key={e.id}
                    className={`rounded-xl border p-3.5 text-xs ${
                      highlightedRef === e.id
                        ? 'border-cyan-400 bg-cyan-950/35'
                        : 'border-rose-500/40 bg-rose-950/20'
                    }`}
                  >
                    <div className="font-mono text-cyan-300 font-bold">
                      {e.id} · {e.claimant} ({e.role}) · Personal IBAN:{' '}
                      <span className="text-rose-300">{e.iban}</span>
                    </div>
                    <p className="mt-1 text-slate-300 whitespace-pre-wrap">{e.raw_text}</p>
                  </div>
                ))
              )}
            </div>
          ) : sourceTab === 'emails' ? (
            <div className="p-4 space-y-2.5">
              {(dataset.emails ?? []).map((em: any) => (
                <div
                  key={em.id}
                  className={`rounded-xl border p-3 text-xs ${
                    highlightedRef === em.id
                      ? 'border-cyan-400 bg-cyan-950/30'
                      : 'border-slate-800 bg-slate-900/60'
                  }`}
                >
                  <div className="font-mono text-[11px] text-amber-300 font-bold">
                    {em.id} ({em.filename}) · From: {em.from} · {em.date}
                  </div>
                  <div className="font-bold text-white mt-0.5">{em.subject}</div>
                  <p className="text-slate-300 mt-1 whitespace-pre-wrap">{em.body}</p>
                </div>
              ))}
            </div>
          ) : sourceTab === 'invoices' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">Invoice No</th>
                  <th className="p-2.5">Supplier</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">PO / GRN</th>
                  <th className="p-2.5">Supplier IBAN</th>
                  <th className="p-2.5 text-right">Amount (€)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.supplier_invoices ?? []).map((inv: any) => (
                  <tr
                    key={inv.id}
                    className={highlightedRef === inv.invoice_no ? 'bg-cyan-500/25 text-white' : 'text-slate-300'}
                  >
                    <td className="p-2.5 font-bold text-cyan-300">{inv.invoice_no}</td>
                    <td className="p-2.5">{inv.supplier}</td>
                    <td className="p-2.5">{inv.date}</td>
                    <td className="p-2.5">
                      {inv.po_ref ?? '—'} / {inv.grn_ref ?? '—'}
                    </td>
                    <td className="p-2.5 text-amber-300">{inv.iban ?? '—'}</td>
                    <td className="p-2.5 text-right">€{Number(inv.amount).toLocaleString('en-US')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : sourceTab === 'vendors' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 sticky top-0 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">ID</th>
                  <th className="p-2.5">Name</th>
                  <th className="p-2.5">Current IBAN</th>
                  <th className="p-2.5">Created Date</th>
                  <th className="p-2.5">Created / Approved By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.vendors ?? [])
                  .filter((v: any) => !q || JSON.stringify(v).toLowerCase().includes(q))
                  .map((v: any) => (
                    <tr
                      key={v.id}
                      className={
                        highlightedRef === v.id
                          ? 'bg-cyan-500/25 text-white'
                          : v.created_by === v.approved_by
                            ? 'bg-rose-950/30 text-rose-100'
                            : 'text-slate-300'
                      }
                    >
                      <td className="p-2.5 font-bold text-cyan-300">{v.id}</td>
                      <td className="p-2.5 font-semibold">{v.name}</td>
                      <td className="p-2.5">{v.iban}</td>
                      <td className="p-2.5">{v.created_date}</td>
                      <td className="p-2.5">
                        {v.created_by} / {v.approved_by}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : sourceTab === 'je' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 sticky top-0 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">JE ID</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Account</th>
                  <th className="p-2.5">Posted By</th>
                  <th className="p-2.5">Description</th>
                  <th className="p-2.5 text-right">Debit</th>
                  <th className="p-2.5 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.journal_entries ?? [])
                  .filter((j: any) => !q || JSON.stringify(j).toLowerCase().includes(q))
                  .map((j: any) => (
                    <tr
                      key={j.id}
                      className={highlightedRef === j.id ? 'bg-cyan-500/25 text-white' : 'text-slate-300'}
                    >
                      <td className="p-2.5 font-bold text-cyan-300">{j.id}</td>
                      <td className="p-2.5">
                        {j.date} ({j.day_of_week?.slice(0, 3)})
                      </td>
                      <td className="p-2.5">
                        {j.account_code} {j.account_name}
                      </td>
                      <td className="p-2.5">{j.posted_by}</td>
                      <td className="p-2.5">{j.description}</td>
                      <td className="p-2.5 text-right">
                        {j.debit > 0 ? `€${Number(j.debit).toLocaleString('en-US')}` : '—'}
                      </td>
                      <td className="p-2.5 text-right">
                        {j.credit > 0 ? `€${Number(j.credit).toLocaleString('en-US')}` : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : sourceTab === 'ic' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">Ref</th>
                  <th className="p-2.5">Entity A</th>
                  <th className="p-2.5">Entity B</th>
                  <th className="p-2.5 text-right">Balance A (€)</th>
                  <th className="p-2.5 text-right">Balance B (€)</th>
                  <th className="p-2.5 text-right">Variance (€)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.intercompany ?? []).map((ic: any) => (
                  <tr key={ic.id} className="text-slate-300">
                    <td className="p-2.5 font-bold text-cyan-300">{ic.id}</td>
                    <td className="p-2.5">{ic.entity_a}</td>
                    <td className="p-2.5">{ic.entity_b}</td>
                    <td className="p-2.5 text-right">€{Number(ic.entity_a_balance).toLocaleString('en-US')}</td>
                    <td className="p-2.5 text-right">€{Number(ic.entity_b_balance).toLocaleString('en-US')}</td>
                    <td className="p-2.5 text-right font-bold">
                      €{Math.abs(ic.entity_a_balance - ic.entity_b_balance).toLocaleString('en-US')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : sourceTab === 'tb' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">Ref</th>
                  <th className="p-2.5">Account</th>
                  <th className="p-2.5 text-right">Debit (€)</th>
                  <th className="p-2.5 text-right">Credit (€)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(dataset.trial_balance ?? []).map((tb: any) => (
                  <tr key={tb.id} className="text-slate-300">
                    <td className="p-2.5 font-bold text-cyan-300">{tb.id}</td>
                    <td className="p-2.5">
                      {tb.account_code} {tb.account_name}
                    </td>
                    <td className="p-2.5 text-right">
                      {tb.debit > 0 ? `€${Number(tb.debit).toLocaleString('en-US')}` : '—'}
                    </td>
                    <td className="p-2.5 text-right">
                      {tb.credit > 0 ? `€${Number(tb.credit).toLocaleString('en-US')}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : sourceTab === 'docs' ? (
            <div className="p-4 space-y-3">
              {dataset.process_description_text && (
                <div className="rounded-xl border border-amber-500/35 bg-slate-900/70 p-3.5 text-xs">
                  <div className="font-mono text-amber-300 font-bold mb-1">
                    05_Process_Descriptions_P2P_O2C.pdf (Written Control Design)
                  </div>
                  <p className="text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {dataset.process_description_text}
                  </p>
                </div>
              )}
              {(dataset.contract_clauses ?? []).map((c: any) => (
                <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
                  <div className="font-mono text-cyan-300 font-bold">
                    {c.id} — {c.title} {c.iban_mentioned ? `(IBAN: ${c.iban_mentioned})` : ''}
                  </div>
                  <p className="text-slate-300 mt-1">{c.text}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 space-y-2.5">
              {!run || run.handoffs.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  Structured BAND handoffs appear here during a run.
                </p>
              ) : (
                run.handoffs.map((h) => (
                  <div key={h.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="flex items-center gap-1.5 text-indigo-300 font-bold">
                        <GitCommitHorizontal className="w-3.5 h-3.5" />
                        {h.id} · {h.increment}
                      </span>
                      <span className="text-cyan-300">
                        {h.owner} → {h.next_owner}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300 uppercase">
                        {h.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
