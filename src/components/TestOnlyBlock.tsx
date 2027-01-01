import React from 'react';
import { AlertTriangle } from 'lucide-react';

export type TestElementKey =
  | 'fault_injection_toggle'
  | 'fault_injection_banner'
  | 'corpus_import'
  | 'demo_reset'
  | 'benchmark_scorecards'
  | 'guardrail_test_button'
  | 'provider_diagnostics';

export const TEST_ELEMENT_CATALOG: Array<{
  key: TestElementKey;
  label: string;
  screen: string;
  description: string;
}> = [
  {
    key: 'fault_injection_toggle',
    label: 'Fault-Injection & Double-Split Toggles',
    screen: 'Settings > Developer / Admin',
    description: 'Inject uncited finding & simulate Leader/Confirmation double-split escalation.',
  },
  {
    key: 'fault_injection_banner',
    label: 'Fault-Injection War Room Banner',
    screen: 'War Room',
    description: 'Red/hazard warning banner shown when a recorded run had fault injection enabled.',
  },
  {
    key: 'corpus_import',
    label: 'Import 16-Case Test Corpus Helper',
    screen: 'Settings > Developer / Admin',
    description: 'Bulk-imports the 6 test sets + 10 test scenarios as normal engagements.',
  },
  {
    key: 'demo_reset',
    label: 'Reset Demo Run History Control',
    screen: 'Settings > Developer / Admin',
    description: 'Destructive typed-confirm reset for demo/test run history.',
  },
  {
    key: 'benchmark_scorecards',
    label: 'Benchmark Scorecards & Ground-Truth Scoring',
    screen: 'Tools > Benchmark Scorecards',
    description: 'Tools menu entry and post-batch ground-truth scoring controls.',
  },
  {
    key: 'guardrail_test_button',
    label: 'Test Guardrail Block Button',
    screen: 'Tools > Review & Improver',
    description: 'Synthetic guardrail-violation trigger for testing immutable core blocking.',
  },
  {
    key: 'provider_diagnostics',
    label: 'Provider & Key Health Diagnostic Buttons',
    screen: 'Settings > Providers & Keys',
    description: 'Live ping / test buttons for Gemini keys and local AGY CLI session.',
  },
];

export const DEFAULT_TEST_ELEMENT_FLAGS: Record<TestElementKey, boolean> = {
  fault_injection_toggle: true,
  fault_injection_banner: true,
  corpus_import: true,
  demo_reset: true,
  benchmark_scorecards: true,
  guardrail_test_button: true,
  provider_diagnostics: true,
};

export interface TestElementsVisibilityConfig {
  show_test_elements: boolean;
  test_element_flags?: Partial<Record<TestElementKey, boolean>>;
}

export function isTestElementVisible(
  config: TestElementsVisibilityConfig | undefined,
  key: TestElementKey,
): boolean {
  if (!config) return true;
  if (!config.show_test_elements) return false;
  const perFlag = config.test_element_flags?.[key];
  return perFlag !== false;
}

interface TestOnlyBlockProps {
  config?: TestElementsVisibilityConfig;
  elementKey: TestElementKey;
  label?: string;
  inline?: boolean;
  children: React.ReactNode;
}

const HAZARD_BORDER_STYLE: React.CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(-45deg, #f59e0b 0px, #f59e0b 8px, #09090b 8px, #09090b 16px)',
  padding: '3px',
};

/**
 * P1.9 TEST-ONLY WRAPPER
 * Renders unmistakable hazard amber/black diagonal stripe border + "TEST ONLY" badge.
 * Never uses product navy/gold styling. Instantly hides (returns null) when master
 * "Show test-only elements" is OFF or the per-element tick is OFF.
 */
export const TestOnlyBlock: React.FC<TestOnlyBlockProps> = ({
  config,
  elementKey,
  label,
  inline = false,
  children,
}) => {
  if (!isTestElementVisible(config, elementKey)) {
    return null;
  }

  if (inline) {
    return (
      <span
        data-test-only={elementKey}
        style={HAZARD_BORDER_STYLE}
        className="inline-flex items-center rounded-lg shadow-md"
      >
        <span className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#14110a] px-2 py-0.5">
          <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1 py-0.5 font-mono text-[8.5px] font-black uppercase tracking-wider text-black">
            <AlertTriangle className="w-2.5 h-2.5" /> TEST ONLY
          </span>
          {children}
        </span>
      </span>
    );
  }

  return (
    <div
      data-test-only={elementKey}
      style={HAZARD_BORDER_STYLE}
      className="rounded-xl shadow-lg"
    >
      <div className="rounded-[9px] bg-[#14110a] p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 pb-1.5">
          <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-2 py-0.5 font-mono text-[9.5px] font-black uppercase tracking-wider text-black">
            <AlertTriangle className="w-3 h-3" /> TEST ONLY{label ? ` · ${label}` : ''}
          </span>
          <span className="font-mono text-[9.5px] text-amber-300/80">
            Hidden automatically in production / judge demo mode
          </span>
        </div>
        {children}
      </div>
    </div>
  );
};
