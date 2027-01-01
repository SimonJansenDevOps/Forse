import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface AgyCliStatus {
  installed: boolean;
  executable: string | null;
  version: string | null;
  auth_mode: 'local_cli_session';
  environment_label: 'DEV / TEST ONLY';
  authenticated: boolean | null; // null = not tested yet
  requests_ok: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  last_tested_at: string | null;
  last_latency_ms: number | null;
  last_error: string | null;
}

const agyState: AgyCliStatus = {
  installed: false,
  executable: null,
  version: null,
  auth_mode: 'local_cli_session',
  environment_label: 'DEV / TEST ONLY',
  authenticated: null,
  requests_ok: 0,
  errors: 0,
  input_tokens: 0,
  output_tokens: 0,
  last_tested_at: null,
  last_latency_ms: null,
  last_error: null,
};

let detectedOnce = false;

/**
 * Detects whether the local `agy` CLI binary is installed on PATH.
 * Uses the user's existing local authenticated `agy` CLI session — NO API key required.
 */
export function detectAgyCli(forceRefresh = false): AgyCliStatus {
  if (detectedOnce && !forceRefresh) return { ...agyState };
  detectedOnce = true;

  try {
    const whichCmd = process.platform === 'win32' ? 'where' : 'which';
    const whereOut = execFileSync(whichCmd, ['agy'], {
      encoding: 'utf-8',
      timeout: 4000,
      windowsHide: true,
    })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)[0];

    const verOut = execFileSync(whereOut || 'agy', ['--version'], {
      encoding: 'utf-8',
      timeout: 4000,
      windowsHide: true,
    }).trim();

    agyState.installed = true;
    agyState.executable = whereOut || 'agy';
    agyState.version = verOut || 'installed';
    agyState.last_error = null;
  } catch (err) {
    agyState.installed = false;
    agyState.executable = null;
    agyState.version = null;
    agyState.authenticated = false;
    agyState.last_error =
      err instanceof Error ? err.message.slice(0, 180) : 'agy CLI not found on PATH';
  }
  return { ...agyState };
}

export interface AgyCliCallResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  conversationId?: string;
}

/**
 * Invokes the local authenticated `agy` CLI non-interactively (`--print`).
 * Marked DEV / TEST ONLY; zero API keys stored or transmitted.
 */
export async function callAgyCliPrompt(
  prompt: string,
  timeoutSec = 45,
): Promise<AgyCliCallResult> {
  const status = detectAgyCli();
  if (!status.installed || !status.executable) {
    throw new Error(
      'Local agy CLI not detected on PATH. Install agy CLI and sign in via `agy login`.',
    );
  }

  const startedAt = Date.now();
  try {
    const { stdout } = await execFileAsync(
      status.executable,
      [
        '--output-format',
        'json',
        '--disable-slash-commands',
        '--print-timeout',
        `${timeoutSec}s`,
        `--print=${prompt}`,
      ],
      {
        timeout: (timeoutSec + 10) * 1000,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
      },
    );

    const latencyMs = Date.now() - startedAt;
    const raw = stdout.trim();
    // Parse structured JSON wrapper returned by `agy --output-format json`
    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    const jsonChunk = firstBrace >= 0 && lastBrace > firstBrace ? raw.slice(firstBrace, lastBrace + 1) : raw;
    const parsed = JSON.parse(jsonChunk) as {
      status?: string;
      response?: string;
      conversation_id?: string;
      usage?: { input_tokens?: number; output_tokens?: number };
      error?: string;
    };

    if (parsed.status && parsed.status !== 'SUCCESS') {
      throw new Error(parsed.error || `agy CLI returned status ${parsed.status}`);
    }

    const text = String(parsed.response ?? '').trim();
    const inputTokens = parsed.usage?.input_tokens ?? Math.max(24, Math.ceil(prompt.length / 4));
    const outputTokens = parsed.usage?.output_tokens ?? Math.max(12, Math.ceil(text.length / 4));

    agyState.authenticated = true;
    agyState.requests_ok += 1;
    agyState.input_tokens += inputTokens;
    agyState.output_tokens += outputTokens;
    agyState.last_tested_at = new Date().toISOString();
    agyState.last_latency_ms = latencyMs;
    agyState.last_error = null;

    return {
      text,
      inputTokens,
      outputTokens,
      latencyMs,
      conversationId: parsed.conversation_id,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    agyState.errors += 1;
    agyState.last_tested_at = new Date().toISOString();
    agyState.last_latency_ms = Date.now() - startedAt;
    agyState.last_error = msg.slice(0, 240);
    if (/login|auth|unauth|credential/i.test(msg)) {
      agyState.authenticated = false;
    }
    throw new Error(`Local AGY CLI call failed: ${msg}`);
  }
}

export async function testAgyCliSession(): Promise<{
  ok: boolean;
  agy_cli: AgyCliStatus;
  response_preview?: string;
  tokens?: number;
  latency_ms?: number;
  error?: string;
}> {
  detectAgyCli(true);
  if (!agyState.installed) {
    return {
      ok: false,
      agy_cli: { ...agyState },
      error: 'Local agy CLI not found on PATH.',
    };
  }
  try {
    const res = await callAgyCliPrompt(
      'Return ONLY valid JSON with no extra text: {"ok":true,"provider":"agy-cli-local"}',
      30,
    );
    return {
      ok: true,
      agy_cli: { ...agyState },
      response_preview: res.text.slice(0, 120),
      tokens: res.inputTokens + res.outputTokens,
      latency_ms: res.latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      agy_cli: { ...agyState },
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
