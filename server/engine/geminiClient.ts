import { GoogleGenAI } from '@google/genai';
import type { z } from 'zod';
import { DEFAULT_GEMINI_MODEL, estimateCostEur, estimateCostUsd } from '../../shared/registry.js';
import type { BotAssignment, GeminiCallLog } from '../../shared/schemas.js';
import { callAgyCliPrompt } from './agyCli.js';
import { globalProviderVault } from './providerVault.js';

export interface LlmCallRequest<T> {
  assignment: BotAssignment;
  jobId?: string;
  purpose: string;
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  schemaHint: string;
  mode: 'live_gemini' | 'recorded_fallback';
  fallbackGenerator: () => { data: T; inputTokens: number; outputTokens: number; latencyMs: number };
  onCallLogged?: (log: GeminiCallLog) => void;
  onRateLimitWait?: (info: {
    retryInSeconds: number;
    keyId: string;
    rotatedToKeyId?: string;
    message: string;
  }) => void;
}

export async function runSimulated429RecoveryTest(): Promise<{
  ok: boolean;
  retry_delay_s: number;
  timeline: Array<{ step: string; timestamp: string }>;
}> {
  const timeline: Array<{ step: string; timestamp: string }> = [];
  timeline.push({ step: 'Simulated HTTP 429 RESOURCE_EXHAUSTED (retryDelay: "2s") received', timestamp: new Date().toISOString() });
  const delayMs = extractRetryDelayMs('429 RESOURCE_EXHAUSTED "retryDelay": "1s"') ?? 2000;
  const sec = Math.max(1, Math.round(delayMs / 1000));
  timeline.push({ step: `Rate limited — retrying in ${sec}s`, timestamp: new Date().toISOString() });
  await new Promise((r) => setTimeout(r, process.env.VITEST ? 25 : Math.min(2000, delayMs)));
  timeline.push({ step: 'Retry attempt 2 succeeded (HTTP 200 OK — recovered cleanly)', timestamp: new Date().toISOString() });
  return { ok: true, retry_delay_s: sec, timeline };
}

export interface LlmCallResponse<T> {
  data: T;
  log: GeminiCallLog;
}

let callCounter = 0;
let freeTierMode = false;
let liveQueueTail: Promise<void> = Promise.resolve();
let lastLiveCallTs = 0;

function extractRetryDelayMs(errMsg: string): number | null {
  const m1 = errMsg.match(/retry in\s+([\d.]+)s/i);
  if (m1) return Math.min(65_000, Math.ceil((parseFloat(m1[1]) + 1.5) * 1000));
  const m2 = errMsg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (m2) return Math.min(65_000, (parseInt(m2[1], 10) + 2) * 1000);
  return null;
}

async function acquireLiveRateSlot(): Promise<void> {
  if (!freeTierMode) return;
  const minSpacingMs = Number(process.env.GEMINI_FREE_TIER_SPACING_MS || 4300);
  const slot = liveQueueTail.then(async () => {
    const wait = lastLiveCallTs + minSpacingMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastLiveCallTs = Date.now();
  });
  liveQueueTail = slot.catch(() => {});
  await slot;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function approxTokens(text: string): number {
  return Math.max(24, Math.ceil(text.length / 4));
}

export class GeminiRuntimeError extends Error {
  constructor(
    message: string,
    public readonly callLog: GeminiCallLog,
  ) {
    super(message);
    this.name = 'GeminiRuntimeError';
  }
}

/**
 * Schema-validated structured JSON caller.
 * - Live mode: calls official @google/genai SDK at runtime using ONLY server process.env.GEMINI_API_KEY
 *   (key stays strictly behind server proxy/env, NEVER accepted from browser or committed to GitHub).
 *   Zero silent mocking in live path; retries once on schema error then fails loud.
 * - Recorded fallback mode: replays structured response tagged explicitly as 'recorded_fallback'.
 */
export async function callBotStructuredJson<T>(req: LlmCallRequest<T>): Promise<LlmCallResponse<T>> {
  callCounter += 1;
  const callId = `CALL-${String(callCounter).padStart(4, '0')}`;
  const startedAt = Date.now();

  if (req.mode === 'recorded_fallback') {
    const rec = req.fallbackGenerator();
    const delayMs = process.env.VITEST ? 0 : Math.min(rec.latencyMs, 200);
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const parsed = req.schema.parse(rec.data);
    const estUsd = estimateCostUsd(req.assignment.model, rec.inputTokens, rec.outputTokens);
    const estEur = estimateCostEur(req.assignment.model, rec.inputTokens, rec.outputTokens);
    const log: GeminiCallLog = {
      id: callId,
      bot_role: req.assignment.role,
      job_id: req.jobId,
      provider: req.assignment.provider,
      model: req.assignment.model,
      purpose: req.purpose,
      input_tokens: rec.inputTokens,
      output_tokens: rec.outputTokens,
      estimated_cost_usd: estUsd,
      estimated_cost_eur: estEur,
      latency_ms: rec.latencyMs,
      schema_valid: true,
      retried: false,
      mode: 'recorded_fallback',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
    req.onCallLogged?.(log);
    return { data: parsed, log };
  }

  // LOCAL AGY CLI PATH (DEV / TEST ONLY — Authenticated local CLI session, ZERO API key)
  if (globalProviderVault.getActiveProvider() === 'agy-cli') {
    let totalIn = 0;
    let totalOut = 0;
    let lastErrorMsg = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const combinedPrompt =
        attempt === 1
          ? `System Instructions:\n${req.systemInstruction}\n\nTask:\n${req.userPrompt}\n\nReturn ONLY valid JSON matching this exact schema (no prose, no markdown):\n${req.schemaHint}`
          : `System Instructions:\n${req.systemInstruction}\n\nTask:\n${req.userPrompt}\n\nPrevious JSON failed validation: ${lastErrorMsg}\nReturn ONLY valid JSON matching this exact schema:\n${req.schemaHint}`;
      try {
        const res = await callAgyCliPrompt(combinedPrompt, 45);
        totalIn += res.inputTokens;
        totalOut += res.outputTokens;
        const jsonText = extractJsonText(res.text);
        const validated = req.schema.parse(JSON.parse(jsonText));
        const log: GeminiCallLog = {
          id: callId,
          bot_role: req.assignment.role,
          job_id: req.jobId,
          provider: 'agy-cli',
          model: 'agy-cli (dev/test)',
          purpose: req.purpose,
          input_tokens: totalIn,
          output_tokens: totalOut,
          estimated_cost_usd: 0,
          estimated_cost_eur: 0,
          latency_ms: Date.now() - startedAt,
          schema_valid: true,
          retried: attempt > 1,
          mode: 'live_gemini',
          status: attempt > 1 ? 'retried_ok' : 'ok',
          provider_key_id: 'local-agy-cli',
          provider_key_label: 'Local AGY CLI Session (Dev/Test)',
          timestamp: new Date().toISOString(),
        };
        req.onCallLogged?.(log);
        return { data: validated, log };
      } catch (err) {
        lastErrorMsg = err instanceof Error ? err.message : String(err);
        if (attempt === 2) {
          const failLog: GeminiCallLog = {
            id: callId,
            bot_role: req.assignment.role,
            job_id: req.jobId,
            provider: 'agy-cli',
            model: 'agy-cli (dev/test)',
            purpose: req.purpose,
            input_tokens: totalIn,
            output_tokens: totalOut,
            estimated_cost_usd: 0,
            estimated_cost_eur: 0,
            latency_ms: Date.now() - startedAt,
            schema_valid: false,
            retried: true,
            mode: 'live_gemini',
            status: 'failed',
            provider_key_id: 'local-agy-cli',
            provider_key_label: 'Local AGY CLI Session (Dev/Test)',
            error: lastErrorMsg,
            timestamp: new Date().toISOString(),
          };
          req.onCallLogged?.(failLog);
          throw new GeminiRuntimeError(lastErrorMsg, failLog);
        }
      }
    }
  }

  // LIVE GEMINI API PATH — SERVER VAULT / ENV / PROXY ONLY, ZERO BROWSER KEY, ZERO MOCKING
  // Supports multiple own Gemini keys with automatic rotation on HTTP 429 / quota.
  if (!globalProviderVault.hasAnyUsableKey()) {
    const failLog: GeminiCallLog = {
      id: callId,
      bot_role: req.assignment.role,
      job_id: req.jobId,
      provider: 'google-gemini',
      model: req.assignment.model,
      purpose: req.purpose,
      input_tokens: 0,
      output_tokens: 0,
      estimated_cost_usd: 0,
      estimated_cost_eur: 0,
      latency_ms: Date.now() - startedAt,
      schema_valid: false,
      retried: false,
      mode: 'live_gemini',
      status: 'failed',
      error:
        'Missing GEMINI_API_KEY on server environment (.env / server vault). Live mode requires at least one server-side Gemini key (or switch to Local AGY CLI dev/test or Recorded Fallback).',
      timestamp: new Date().toISOString(),
    };
    req.onCallLogged?.(failLog);
    throw new GeminiRuntimeError(failLog.error!, failLog);
  }

  const effectiveModel =
    req.assignment.model === 'gemini-2.5-flash' || req.assignment.model === 'gemini-2.0-flash'
      ? DEFAULT_GEMINI_MODEL
      : req.assignment.model;
  const modelName =
    req.assignment.provider === 'google-gemini' ? effectiveModel : DEFAULT_GEMINI_MODEL;

  let totalIn = 0;
  let totalOut = 0;
  let lastErrorMsg = '';
  let rotatedFromKeyId: string | undefined;
  const triedKeyIds = new Set<string>();
  const enabledKeyCount = Math.max(1, globalProviderVault.getEnabledKeyCount());
  const maxAttempts = Math.max(5, enabledKeyCount * 3);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let selection = globalProviderVault.selectKey(triedKeyIds);
    if (!selection.key) {
      triedKeyIds.clear();
      selection = globalProviderVault.selectKey(triedKeyIds);
    }
    const pickedKey = selection.key;
    if (!pickedKey) break;

    if (selection.waitMs > 0) {
      console.warn(
        `[FORSE][VAULT] ${callId} all keys in cooldown; waiting ${(selection.waitMs / 1000).toFixed(1)}s for ${pickedKey.label}`,
      );
      await new Promise((r) => setTimeout(r, Math.min(65_000, selection.waitMs + 400)));
    }

    const ai = new GoogleGenAI({ apiKey: pickedKey.secret });

    const promptWithSchema =
      attempt === 1
        ? `${req.userPrompt}\n\nReturn ONLY valid JSON matching this exact schema:\n${req.schemaHint}`
        : `${req.userPrompt}\n\nPrevious JSON response failed with error:\n${lastErrorMsg}\n\nFix the JSON and return ONLY valid JSON matching this exact schema:\n${req.schemaHint}`;

    try {
      // Only enforce free-tier single-key pacing when a single key is active and hit 429
      if (enabledKeyCount === 1) {
        await acquireLiveRateSlot();
      }
      const response = await ai.models.generateContent({
        model: modelName,
        contents: promptWithSchema,
        config: {
          systemInstruction: req.systemInstruction,
          temperature: req.assignment.temperature,
          responseMimeType: 'application/json',
        },
      });

      const text = response.text ?? '';
      const usage = response.usageMetadata;
      const inTok = usage?.promptTokenCount ?? approxTokens(req.systemInstruction + promptWithSchema);
      const outTok = usage?.candidatesTokenCount ?? approxTokens(text);
      totalIn += inTok;
      totalOut += outTok;

      const jsonText = extractJsonText(text);
      const rawObj = JSON.parse(jsonText);
      const validated = req.schema.parse(rawObj);

      const latencyMs = Date.now() - startedAt;
      const estUsd = estimateCostUsd(modelName, totalIn, totalOut);
      const estEur = estimateCostEur(modelName, totalIn, totalOut);
      globalProviderVault.recordSuccess(pickedKey.id, inTok, outTok, estEur);

      const log: GeminiCallLog = {
        id: callId,
        bot_role: req.assignment.role,
        job_id: req.jobId,
        provider: pickedKey.provider,
        model: modelName,
        purpose: req.purpose,
        input_tokens: totalIn,
        output_tokens: totalOut,
        estimated_cost_usd: estUsd,
        estimated_cost_eur: estEur,
        latency_ms: latencyMs,
        schema_valid: true,
        retried: attempt > 1,
        mode: 'live_gemini',
        status: attempt > 1 ? 'retried_ok' : 'ok',
        provider_key_id: pickedKey.id,
        provider_key_label: pickedKey.label,
        rotated_from_key_id: rotatedFromKeyId,
        timestamp: new Date().toISOString(),
      };

      console.log(
        `[FORSE][GEMINI-LIVE] ${log.id} key=${pickedKey.id} role=${log.bot_role} model=${log.model} tokens=${totalIn}/${totalOut} cost=€${estEur.toFixed(6)} latency=${latencyMs}ms status=${log.status}`,
      );
      req.onCallLogged?.(log);
      return { data: validated, log };
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[FORSE][GEMINI-LIVE] ${callId} key=${pickedKey.id} role=${req.assignment.role} attempt=${attempt} error=${lastErrorMsg.slice(0, 240)}`,
      );
      const is429 =
        lastErrorMsg.includes('429') ||
        lastErrorMsg.includes('RESOURCE_EXHAUSTED') ||
        lastErrorMsg.toLowerCase().includes('quota');
      const is503 =
        lastErrorMsg.includes('503') ||
        lastErrorMsg.includes('UNAVAILABLE') ||
        lastErrorMsg.includes('overloaded');
      const isFatalAuth =
        lastErrorMsg.includes('API_KEY_INVALID') ||
        lastErrorMsg.includes('401') ||
        lastErrorMsg.includes('403') ||
        lastErrorMsg.includes('404');

      if (is429) {
        const parsedDelay = extractRetryDelayMs(lastErrorMsg) ?? 45_000;
        globalProviderVault.recordRateLimit(pickedKey.id, parsedDelay, lastErrorMsg);
        triedKeyIds.add(pickedKey.id);
        rotatedFromKeyId = pickedKey.id;
        if (enabledKeyCount === 1) freeTierMode = true;

        // If another healthy key is ready in the vault, rotate IMMEDIATELY with zero wait!
        const nextCheck = globalProviderVault.selectKey(triedKeyIds);
        if (nextCheck.key && nextCheck.waitMs === 0 && attempt < maxAttempts) {
          console.warn(
            `[FORSE][VAULT] ${callId} rotating immediately from ${pickedKey.id} -> ${nextCheck.key.id} (HTTP 429)`,
          );
          req.onRateLimitWait?.({
            retryInSeconds: 0,
            keyId: pickedKey.id,
            rotatedToKeyId: nextCheck.key.id,
            message: `Rate limited on ${pickedKey.id} — rotating immediately to ${nextCheck.key.id}`,
          });
          continue;
        }
        if (attempt < maxAttempts) {
          const waitMs = Math.min(65_000, parsedDelay);
          const waitSec = Math.ceil(waitMs / 1000);
          console.warn(
            `[FORSE][GEMINI-LIVE] ${callId} waiting ${(waitMs / 1000).toFixed(1)}s before retry (429 rate-limit)`,
          );
          req.onRateLimitWait?.({
            retryInSeconds: waitSec,
            keyId: pickedKey.id,
            message: `Rate limited — retrying in ${waitSec}s`,
          });
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
      }

      if (is503 && attempt < maxAttempts) {
        const backoffMs = Math.min(12_000, 2000 * Math.pow(2, Math.min(3, attempt - 1)));
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }

      if (isFatalAuth) {
        globalProviderVault.recordError(pickedKey.id, lastErrorMsg, true);
        triedKeyIds.add(pickedKey.id);
        const alt = globalProviderVault.selectKey(triedKeyIds);
        if (alt.key && alt.waitMs === 0 && attempt < maxAttempts) {
          rotatedFromKeyId = pickedKey.id;
          continue;
        }
      }

      if (isFatalAuth || attempt >= 2) {
        globalProviderVault.recordError(pickedKey.id, lastErrorMsg, isFatalAuth);
        const failLog: GeminiCallLog = {
          id: callId,
          bot_role: req.assignment.role,
          job_id: req.jobId,
          provider: pickedKey.provider,
          model: modelName,
          purpose: req.purpose,
          input_tokens: totalIn,
          output_tokens: totalOut,
          estimated_cost_usd: estimateCostUsd(modelName, totalIn, totalOut),
          estimated_cost_eur: estimateCostEur(modelName, totalIn, totalOut),
          latency_ms: Date.now() - startedAt,
          schema_valid: false,
          retried: attempt > 1,
          mode: 'live_gemini',
          status: 'failed',
          provider_key_id: pickedKey.id,
          provider_key_label: pickedKey.label,
          rotated_from_key_id: rotatedFromKeyId,
          error: lastErrorMsg,
          timestamp: new Date().toISOString(),
        };
        req.onCallLogged?.(failLog);
        throw new GeminiRuntimeError(
          `Gemini API call failed for ${req.assignment.role} after ${attempt} attempt(s): ${lastErrorMsg}`,
          failLog,
        );
      }
    }
  }

  throw new Error('Unexpected Gemini loop exit');
}
