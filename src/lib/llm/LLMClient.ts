import { formatUntrustedJobBlock, VETTER_PROMPT_V1 } from './prompt';
import { TokenBucketRateLimiter } from './rate-limit';
import { buildPublicJobVettingInput, validateAiOutputAgainstInput } from './sanitize';
import {
  AiVettingOutputSchema,
  PROMPT_VERSION,
  type LLMResult,
  type PublicJobVettingInput,
} from './schemas';

export class LlmProviderError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'LlmProviderError';
    this.status = status;
  }
}

export class LlmValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmValidationError';
  }
}

export interface LLMClient {
  readonly name: string;
  readonly model: string;
  readonly promptVersion: string;
  vetJob(input: PublicJobVettingInput): Promise<LLMResult>;
}

/**
 * Rules-only fallback when GEMINI_API_KEY is absent or disabled.
 */
export class NullClient implements LLMClient {
  readonly name = 'null';
  readonly model = 'none';
  readonly promptVersion = PROMPT_VERSION;

  async vetJob(input: PublicJobVettingInput): Promise<LLMResult> {
    const clean = buildPublicJobVettingInput(input);
    const summary =
      `Remote ${clean.workType.replace('_', ' ')} position at ${clean.companyName} for ${clean.title}.`.slice(
        0,
        600,
      );
    return {
      output: {
        verdict: 'uncertain',
        confidence: 0,
        flags: [],
        evidence_quotes: [],
        summary,
        facts: {
          pay_min: null,
          pay_max: null,
          currency: null,
          pay_period: null,
          hours_min: null,
          hours_max: null,
          location_rules: clean.locationText,
          location_policy: null,
          allowed_countries: [],
          allowed_regions: [],
          seniority: null,
          skills: [],
        },
      },
      model: this.model,
      promptVersion: this.promptVersion,
      inputTokens: 0,
      outputTokens: 0,
      retried: false,
    };
  }
}

/**
 * Optional Cloudflare Workers AI stub behind the shared LLMClient interface (disabled by default).
 */
export class WorkersAiClient implements LLMClient {
  readonly name = 'workers_ai';
  readonly model: string;
  readonly promptVersion = PROMPT_VERSION;
  private readonly enabled: boolean;

  constructor(options: { model?: string; enabled?: boolean } = {}) {
    this.model = options.model ?? '@cf/meta/llama-3.1-8b-instruct';
    this.enabled = options.enabled ?? false;
  }

  async vetJob(_input: PublicJobVettingInput): Promise<LLMResult> {
    if (!this.enabled) {
      throw new LlmProviderError('WorkersAiClient is disabled by configuration');
    }
    throw new LlmProviderError('WorkersAiClient runtime binding not attached');
  }
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

export interface GeminiClientOptions {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
  rateLimiter?: TokenBucketRateLimiter;
  timeoutMs?: number;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

export class GeminiClient implements LLMClient {
  readonly name = 'gemini';
  readonly model: string;
  readonly promptVersion = PROMPT_VERSION;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly rateLimiter: TokenBucketRateLimiter;
  private readonly timeoutMs: number;

  constructor(options: GeminiClientOptions) {
    if (!options.apiKey || options.apiKey.trim().length === 0) {
      throw new Error('GeminiClient requires GEMINI_API_KEY');
    }
    this.apiKey = options.apiKey.trim();
    this.model = options.model?.trim() || 'gemini-flash-lite-latest';
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.rateLimiter = options.rateLimiter ?? new TokenBucketRateLimiter(15);
    this.timeoutMs = options.timeoutMs ?? 20_000;
  }

  private async invokeApi(userPrompt: string): Promise<{
    rawText: string;
    inputTokens: number;
    outputTokens: number;
  }> {
    await this.rateLimiter.acquire();

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = JSON.stringify({
      systemInstruction: {
        parts: [{ text: VETTER_PROMPT_V1 }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
        maxOutputTokens: 700,
      },
    });

    const res = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body,
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      throw new LlmProviderError(`Gemini HTTP ${res.status}`, res.status);
    }

    const parsed = (await res.json()) as GeminiGenerateResponse;
    const rawText = parsed.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!rawText) {
      throw new LlmProviderError('Gemini returned an empty completion');
    }

    return {
      rawText,
      inputTokens: Number(parsed.usageMetadata?.promptTokenCount ?? 0),
      outputTokens: Number(parsed.usageMetadata?.candidatesTokenCount ?? 0),
    };
  }

  private parseAndValidate(rawText: string, untrustedBlock: string) {
    let jsonObj: unknown;
    try {
      jsonObj = JSON.parse(stripJsonFences(rawText));
    } catch {
      return { ok: false as const, reason: 'Invalid JSON syntax' };
    }

    const zodResult = AiVettingOutputSchema.safeParse(jsonObj);
    if (!zodResult.success) {
      const issue = zodResult.error.issues[0];
      return {
        ok: false as const,
        reason: `Schema error at ${issue?.path.join('.') || 'root'}: ${issue?.message ?? 'invalid'}`,
      };
    }

    return validateAiOutputAgainstInput(zodResult.data, untrustedBlock);
  }

  async vetJob(input: PublicJobVettingInput): Promise<LLMResult> {
    const cleanInput = buildPublicJobVettingInput(input);
    const untrustedBlock = formatUntrustedJobBlock(cleanInput);

    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    const firstCall = await this.invokeApi(untrustedBlock);
    totalInputTokens += firstCall.inputTokens;
    totalOutputTokens += firstCall.outputTokens;

    const firstCheck = this.parseAndValidate(firstCall.rawText, untrustedBlock);
    if (firstCheck.ok) {
      return {
        output: firstCheck.value,
        model: this.model,
        promptVersion: this.promptVersion,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        retried: false,
      };
    }

    // One repair retry on invalid JSON / schema / plagiarism failure
    const repairPrompt = [
      untrustedBlock,
      '',
      `Previous output failed validation (${firstCheck.reason}).`,
      'Return ONLY valid JSON matching the schema. Keep summary <= 55 words with original phrasing (no 8-word sequence copied from the input) and ensure every quote in evidence_quotes is an exact <=200-char substring of the untrusted block.',
    ].join('\n');

    const secondCall = await this.invokeApi(repairPrompt);
    totalInputTokens += secondCall.inputTokens;
    totalOutputTokens += secondCall.outputTokens;

    const secondCheck = this.parseAndValidate(secondCall.rawText, untrustedBlock);
    if (!secondCheck.ok) {
      throw new LlmValidationError(secondCheck.reason);
    }

    return {
      output: secondCheck.value,
      model: this.model,
      promptVersion: this.promptVersion,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      retried: true,
    };
  }
}
