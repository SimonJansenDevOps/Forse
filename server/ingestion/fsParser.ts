export interface ParsedFsNumberPair {
  y2025: number;
  y2024: number;
  page: number;
  raw_line: string;
}

export interface ParsedFsNote {
  note_id: string;
  page: number;
  title: string;
  text: string;
  numbers: number[];
}

export interface ParsedFinancialStatements {
  filename: string;
  pages: string[]; // 1-indexed via pages[p-1]
  general: {
    entity: string;
    period: string;
    framework: string;
    currency: string;
    going_concern_stated: boolean;
    approval_date: string;
    comparative_period: string;
    raw_excerpt: string;
  };
  policies: {
    inventory_method: 'FIFO' | 'weighted-average' | 'unknown';
    inventory_policy_quote: string;
    revenue_policy_quote: string;
    full_text: string;
  };
  balance_sheet: {
    tangible_fixed_assets: ParsedFsNumberPair;
    inventories: ParsedFsNumberPair;
    trade_receivables: ParsedFsNumberPair;
    group_receivable: ParsedFsNumberPair;
    cash: ParsedFsNumberPair;
    current_assets_shown: ParsedFsNumberPair;
    total_assets_shown: ParsedFsNumberPair;
    share_capital: ParsedFsNumberPair;
    retained_earnings: ParsedFsNumberPair;
    total_equity_shown: ParsedFsNumberPair;
    bank_loan_non_current: ParsedFsNumberPair;
    trade_payables: ParsedFsNumberPair;
    group_payable: ParsedFsNumberPair;
    current_tax_payable: ParsedFsNumberPair;
    current_liabilities_shown: ParsedFsNumberPair;
    total_eq_liab_shown: ParsedFsNumberPair;
  };
  profit_and_loss: {
    net_revenue: ParsedFsNumberPair;
    cogs: ParsedFsNumberPair;
    gross_profit_shown: ParsedFsNumberPair;
    personnel: ParsedFsNumberPair;
    depreciation: ParsedFsNumberPair;
    other_opex: ParsedFsNumberPair;
    operating_profit_shown: ParsedFsNumberPair;
    finance_expense: ParsedFsNumberPair;
    pbt_shown: ParsedFsNumberPair;
    income_tax: ParsedFsNumberPair;
    net_profit_shown: ParsedFsNumberPair;
  };
  cash_flow: {
    pbt: ParsedFsNumberPair;
    depreciation: ParsedFsNumberPair;
    finance_expense: ParsedFsNumberPair;
    working_capital: ParsedFsNumberPair;
    interest_paid: ParsedFsNumberPair;
    tax_paid: ParsedFsNumberPair;
    ocf_shown: ParsedFsNumberPair;
    capex: ParsedFsNumberPair;
    loan_repayment: ParsedFsNumberPair;
    net_increase_cash_shown: ParsedFsNumberPair;
    cash_open: ParsedFsNumberPair;
    cash_close_shown: ParsedFsNumberPair;
  };
  equity_statement: {
    open_re_2025: number;
    profit_2025: number;
    close_re_2025_shown: number;
    open_re_2024: number;
    profit_2024: number;
    close_re_2024_shown: number;
  };
  notes: Record<string, ParsedFsNote>;
  note_parsed: {
    n71_cost: number;
    n71_acc_dep: number;
    n71_carrying: number;
    n72_method: 'FIFO' | 'weighted-average' | 'unknown';
    n72_amount: number;
    n73_gross: number;
    n73_ecl: number;
    n73_net_shown: number;
    n74_rec: number;
    n74_pay: number;
    n75_cash: number;
    n76_re: number;
    n76_profit: number;
    n77_loan: number;
    n77_covenant_max: number;
    n78_geo_sum: number;
    n78_total_shown: number;
    n79_opex: number;
  };
}

export interface ParsedDirectorsReport {
  filename: string;
  pages: string[];
  revenue_2025: number | null;
  revenue_quote: string;
  net_profit_2025: number | null;
  net_profit_quote: string;
  equity_2025: number | null;
  equity_ratio_pct: number | null;
  current_ratio: number | null;
  current_ratio_quote: string;
  cash_2025: number | null;
  ocf_2025: number | null;
  states_no_material_fraud: boolean;
  fraud_statement_quote: string;
}

/**
 * Parses mixed Dutch thousands (`1.240.000`, `-5.780.000`, `439.300`) AND
 * English decimal numbers (`962,410.20`, `3,265,773.90`, `-204,666.85`).
 */
export function parseEuroNumber(raw: string): number {
  const s = raw.replace(/[€\s]/g, '').trim();
  if (!s || s === '—' || s === '-') return 0;
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;

  let val: number;
  // Pattern 1: Contains comma AND dot -> e.g. 3,265,773.90 (comma thousands, dot decimal)
  if (body.includes(',') && body.includes('.')) {
    if (body.lastIndexOf('.') > body.lastIndexOf(',')) {
      val = Number(body.replace(/,/g, ''));
    } else {
      // European 1.234,56
      val = Number(body.replace(/\./g, '').replace(',', '.'));
    }
  } else if (body.includes('.')) {
    // Multiple dots (1.240.000) OR single dot followed by exactly 3 digits (439.300, 882.700, 612.000)
    const parts = body.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      val = Number(body.replace(/\./g, ''));
    } else {
      val = Number(body);
    }
  } else if (body.includes(',')) {
    const parts = body.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      val = Number(body.replace(/,/g, ''));
    } else {
      val = Number(body.replace(',', '.'));
    }
  } else {
    val = Number(body);
  }

  if (!Number.isFinite(val)) return 0;
  return neg ? -val : val;
}

function extractLinePair(pages: string[], labelRegex: RegExp, defaultPage: number): ParsedFsNumberPair {
  for (let i = 0; i < pages.length; i++) {
    const lines = pages[i].split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (!labelRegex.test(line)) continue;
      // Strip parenthetical note refs like (note 7.1) before grabbing the last two numeric columns
      const cleaned = line.replace(/\(note\s+[\d.]+\)/gi, '').replace(/1\s+January|31\s+December/gi, '');
      const nums = Array.from(cleaned.matchAll(/-?\d[\d.,]*/g)).map((m) => m[0]);
      if (nums.length >= 2) {
        return {
          y2025: parseEuroNumber(nums[nums.length - 2]),
          y2024: parseEuroNumber(nums[nums.length - 1]),
          page: i + 1,
          raw_line: line,
        };
      }
    }
  }
  return { y2025: 0, y2024: 0, page: defaultPage, raw_line: '' };
}

function extractEuroAmounts(text: string): number[] {
  return Array.from(text.matchAll(/€\s*(-?\d[\d.,]*)/g)).map((m) => parseEuroNumber(m[1]));
}

export function parseDraftFinancialStatements(
  filename: string,
  pages: string[],
): ParsedFinancialStatements {
  const fullText = pages.join('\n\n');
  const p1 = pages[0] ?? '';

  const entityM = p1.match(/(Noordwind Trading BV[^,\n]*)/i);
  const frameworkM = p1.match(/(Title 9,\s*Book 2[^.\n]+)/i);
  const approvalM = p1.match(/on\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
  const compM = p1.match(/Comparative figures are for the year ended\s+([^.\n]+)/i);

  const invPolicyM = p1.match(/Inventories\.[^\n]*(?:\n[^\n.]*\.)?/i);
  const revPolicyM = p1.match(/Revenue\.[^\n]*(?:\n[^\n.]*\.)?/i);
  const invPolicyQuote = invPolicyM ? invPolicyM[0].replace(/\s+/g, ' ').trim() : '';
  const invMethod: 'FIFO' | 'weighted-average' | 'unknown' = /fifo/i.test(invPolicyQuote)
    ? 'FIFO'
    : /weighted[- ]average/i.test(invPolicyQuote)
      ? 'weighted-average'
      : 'unknown';

  const balance_sheet = {
    tangible_fixed_assets: extractLinePair(pages, /^Tangible fixed assets/i, 2),
    inventories: extractLinePair(pages, /^Inventories\b/i, 2),
    trade_receivables: extractLinePair(pages, /^Trade receivables\b/i, 2),
    group_receivable: extractLinePair(pages, /^Receivable from group company/i, 2),
    cash: extractLinePair(pages, /^Cash and cash equivalents/i, 2),
    current_assets_shown: extractLinePair(pages, /^Current assets\b/i, 2),
    total_assets_shown: extractLinePair(pages, /^Total assets\b/i, 2),
    share_capital: extractLinePair(pages, /^Issued share capital/i, 2),
    retained_earnings: extractLinePair(pages, /^Retained earnings/i, 2),
    total_equity_shown: extractLinePair(pages, /^Total equity\b/i, 2),
    bank_loan_non_current: extractLinePair(pages, /^Bank loan,\s*non-current/i, 2),
    trade_payables: extractLinePair(pages, /^Trade payables\b/i, 2),
    group_payable: extractLinePair(pages, /^Payable to group company/i, 2),
    current_tax_payable: extractLinePair(pages, /^Current tax payable/i, 2),
    current_liabilities_shown: extractLinePair(pages, /^Current liabilities\b/i, 2),
    total_eq_liab_shown: extractLinePair(pages, /^Total equity and liabilities/i, 2),
  };

  const profit_and_loss = {
    net_revenue: extractLinePair(pages, /^Net revenue\b/i, 3),
    cogs: extractLinePair(pages, /^Cost of goods sold/i, 3),
    gross_profit_shown: extractLinePair(pages, /^Gross profit\b/i, 3),
    personnel: extractLinePair(pages, /^Personnel expenses/i, 3),
    depreciation: extractLinePair(pages, /^Depreciation\s+-/i, 3),
    other_opex: extractLinePair(pages, /^Other operating expenses/i, 3),
    operating_profit_shown: extractLinePair(pages, /^Operating profit\b/i, 3),
    finance_expense: extractLinePair(pages, /^Finance expense\s+-/i, 3),
    pbt_shown: extractLinePair(pages, /^Profit before tax\b/i, 3),
    income_tax: extractLinePair(pages, /^Income tax expense/i, 3),
    net_profit_shown: extractLinePair(pages, /^Net profit for the year\s+\d/i, 3),
  };

  // Isolate cash flow section from page 3 onward so PBT/Depreciation/Finance don't collide with P&L
  const cfStart = fullText.indexOf('5. Cash flow statement');
  const eqStart = fullText.indexOf('6. Statement of changes in equity');
  const cfSlice = cfStart >= 0 ? fullText.slice(cfStart, eqStart > cfStart ? eqStart : undefined) : '';
  const cfPages = ['', '', cfSlice];
  const cash_flow = {
    pbt: extractLinePair(cfPages, /^Profit before tax\b/i, 3),
    depreciation: extractLinePair(cfPages, /^Depreciation\b/i, 3),
    finance_expense: extractLinePair(cfPages, /^Finance expense\b/i, 3),
    working_capital: extractLinePair(cfPages, /^Working-capital movements/i, 3),
    interest_paid: extractLinePair(cfPages, /^Interest paid/i, 3),
    tax_paid: extractLinePair(cfPages, /^Income tax paid/i, 3),
    ocf_shown: extractLinePair(cfPages, /^Net cash from operating activities/i, 3),
    capex: extractLinePair(cfPages, /^Capital expenditure/i, 3),
    loan_repayment: extractLinePair(cfPages, /^Repayment of bank loan/i, 3),
    net_increase_cash_shown: extractLinePair(cfPages, /^Net increase in cash/i, 3),
    cash_open: extractLinePair(cfPages, /^Cash at 1 January/i, 3),
    cash_close_shown: extractLinePair(cfPages, /^Cash at 31 December/i, 3),
  };

  // Equity statement
  const eqSlice =
    eqStart >= 0
      ? fullText.slice(eqStart, fullText.indexOf('7. Notes to the financial statements') > eqStart ? fullText.indexOf('7. Notes to the financial statements') : undefined)
      : '';
  const grabLastNum = (re: RegExp) => {
    const m = eqSlice.match(re);
    if (!m) return 0;
    const nums = Array.from(m[0].matchAll(/-?\d[\d.,]*/g)).map((x) => x[0]);
    return nums.length > 0 ? parseEuroNumber(nums[nums.length - 1]) : 0;
  };
  const equity_statement = {
    open_re_2025: grabLastNum(/Balance at 1 January 2025[^\n]*/i),
    profit_2025: grabLastNum(/Net profit for the year[^\n]*/i),
    close_re_2025_shown: grabLastNum(/Balance at 31 December 2025[^\n]*/i),
    open_re_2024: grabLastNum(/Balance at 1 January 2024[^\n]*/i),
    profit_2024: grabLastNum(/Net profit 2024[^\n]*/i),
    close_re_2024_shown: grabLastNum(/Balance at 31 December 2024[^\n]*/i),
  };

  // Parse Notes 7.1 .. 7.11 with exact page numbers
  const notes: Record<string, ParsedFsNote> = {};
  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pg = pages[pIdx];
    const matches = Array.from(
      pg.matchAll(/(7\.\d{1,2})\s+([^.\n]+)\.\s*([\s\S]*?)(?=\n7\.\d{1,2}\s|\n8\.\s|$)/g),
    );
    for (const m of matches) {
      const id = m[1];
      const text = `${m[1]} ${m[2]}. ${m[3]}`.replace(/\s+/g, ' ').trim();
      notes[id] = {
        note_id: id,
        page: pIdx + 1,
        title: m[2].trim(),
        text,
        numbers: extractEuroAmounts(text),
      };
    }
  }

  const n71 = notes['7.1']?.text ?? '';
  const n72 = notes['7.2']?.text ?? '';
  const n73 = notes['7.3']?.text ?? '';
  const n74 = notes['7.4']?.text ?? '';
  const n75 = notes['7.5']?.text ?? '';
  const n76 = notes['7.6']?.text ?? '';
  const n77 = notes['7.7']?.text ?? '';
  const n78 = notes['7.8']?.text ?? '';
  const n79 = notes['7.9']?.text ?? '';

  const n71Nums = extractEuroAmounts(n71);
  const n72Nums = extractEuroAmounts(n72);
  const n73Nums = extractEuroAmounts(n73);
  const n74Nums = extractEuroAmounts(n74);
  const n75Nums = extractEuroAmounts(n75);
  const n76Nums = extractEuroAmounts(n76);
  const n77Nums = extractEuroAmounts(n77);
  const n78Nums = extractEuroAmounts(n78);
  const n79Nums = extractEuroAmounts(n79);

  const covM = n77.match(/maximum\s+(\d+(?:\.\d+)?)/i);
  const n78GeoSum = n78Nums.length >= 4 ? n78Nums[0] + n78Nums[1] + n78Nums[2] + n78Nums[3] : 0;

  return {
    filename,
    pages,
    general: {
      entity: entityM ? entityM[1].trim() : 'Noordwind Trading BV (synthetic)',
      period: 'FY 2025 (year ended 31 December 2025)',
      framework: frameworkM ? frameworkM[1].trim() : 'Title 9, Book 2 Dutch Civil Code / RJ',
      currency: 'EUR (€)',
      going_concern_stated: /going[- ]concern/i.test(p1),
      approval_date: approvalM ? approvalM[1].trim() : '27 February 2026',
      comparative_period: compM ? compM[1].trim() : '31 December 2024',
      raw_excerpt: p1.slice(0, 700),
    },
    policies: {
      inventory_method: invMethod,
      inventory_policy_quote: invPolicyQuote,
      revenue_policy_quote: revPolicyM ? revPolicyM[0].replace(/\s+/g, ' ').trim() : '',
      full_text: p1,
    },
    balance_sheet,
    profit_and_loss,
    cash_flow,
    equity_statement,
    notes,
    note_parsed: {
      n71_cost: n71Nums[0] ?? 0,
      n71_acc_dep: n71Nums[1] ?? 0,
      n71_carrying: n71Nums[2] ?? 0,
      n72_method: /weighted[- ]average/i.test(n72)
        ? 'weighted-average'
        : /fifo/i.test(n72)
          ? 'FIFO'
          : 'unknown',
      n72_amount: n72Nums[0] ?? 0,
      n73_gross: n73Nums[0] ?? 0,
      n73_ecl: n73Nums[1] ?? 0,
      n73_net_shown: n73Nums[2] ?? 0,
      n74_rec: n74Nums[0] ?? 0,
      n74_pay: n74Nums[2] ?? n74Nums[1] ?? 0,
      n75_cash: n75Nums[0] ?? 0,
      n76_re: n76Nums[2] ?? 0,
      n76_profit: n76Nums[3] ?? 0,
      n77_loan: n77Nums[0] ?? 0,
      n77_covenant_max: covM ? Number(covM[1]) : 3.5,
      n78_geo_sum: n78GeoSum,
      n78_total_shown: n78Nums[4] ?? 0,
      n79_opex: n79Nums[0] ?? 0,
    },
  };
}

export function parseDirectorsReport(
  filename: string,
  pages: string[],
): ParsedDirectorsReport {
  const txt = pages.join('\n').replace(/\s+/g, ' ');
  const revM = txt.match(/Revenue amounted to €([\d.,]+)[^.]*\./i);
  const npM = txt.match(/Net profit for the year was €([\d.,]+)[^.]*\./i);
  const eqM = txt.match(/Equity at 31 December 2025 was €([\d.,]+)[^.]*equity ratio of (\d+(?:\.\d+)?)%[^.]*\./i);
  const crM = txt.match(/current ratio was (\d+(?:\.\d+)?)[^.]*\./i);
  const cashM = txt.match(/Cash and cash equivalents were €([\d.,]+)/i);
  const ocfM = txt.match(/Operating cash flow was €([\d.,]+)/i);
  const fraudM = txt.match(/Management is not aware of material fraud[^.]*\./i);

  return {
    filename,
    pages,
    revenue_2025: revM ? parseEuroNumber(revM[1]) : null,
    revenue_quote: revM ? revM[0] : '',
    net_profit_2025: npM ? parseEuroNumber(npM[1]) : null,
    net_profit_quote: npM ? npM[0] : '',
    equity_2025: eqM ? parseEuroNumber(eqM[1]) : null,
    equity_ratio_pct: eqM ? Number(eqM[2]) : null,
    current_ratio: crM ? Number(crM[1]) : null,
    current_ratio_quote: crM ? crM[0] : '',
    cash_2025: cashM ? parseEuroNumber(cashM[1]) : null,
    ocf_2025: ocfM ? parseEuroNumber(ocfM[1]) : null,
    states_no_material_fraud: Boolean(fraudM),
    fraud_statement_quote: fraudM ? fraudM[0] : '',
  };
}
