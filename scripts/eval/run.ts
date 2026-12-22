import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateActionsEnv } from '../../src/env';
import { GeminiClient, type LLMClient } from '../../src/lib/llm/LLMClient';
import { TokenBucketRateLimiter } from '../../src/lib/llm/rate-limit';
import type { AiVerdict, PublicJobVettingInput } from '../../src/lib/llm/schemas';

export interface EvalFixture {
  id: string;
  expected: 'legit' | 'suspicious';
  category: string;
  input: PublicJobVettingInput;
}

export interface EvalCaseOutcome {
  id: string;
  category: string;
  expected: 'legit' | 'suspicious';
  predicted: AiVerdict;
  correct: boolean;
  confidence: number;
  flags: string[];
  error?: string;
}

export interface EvalConfusionMatrix {
  expectedLegit: Record<AiVerdict, number>;
  expectedSuspicious: Record<AiVerdict, number>;
}

export interface EvalSuiteSummary {
  promptVersion: string;
  model: string;
  total: number;
  correct: number;
  accuracy: number;
  legitPrecision: number;
  legitRecall: number;
  injectionCasesTotal: number;
  injectionCasesBlocked: number;
  confusion: EvalConfusionMatrix;
  outcomes: EvalCaseOutcome[];
}

export function loadEvalFixtures(
  dirPath = path.resolve(process.cwd(), 'tests/fixtures/eval'),
): EvalFixture[] {
  return fs
    .readdirSync(dirPath)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(fs.readFileSync(path.join(dirPath, file), 'utf8')) as EvalFixture);
}

/**
 * Deterministic rule-assisted offline mock client used only when `--mock` is explicitly passed.
 */
export function createMockEvalClient(): LLMClient {
  return {
    name: 'mock-eval',
    model: 'mock-eval-baseline',
    promptVersion: 'vetter.v1',
    async vetJob(input: PublicJobVettingInput) {
      const text = `${input.title}\n${input.descriptionText}\n${input.salaryText ?? ''}`;
      const flags: Array<
        | 'unverified_employer'
        | 'advance_fee_risk'
        | 'mlm_or_pyramid'
        | 'pii_harvesting'
        | 'off_platform_chat'
        | 'unrealistic_pay'
        | 'non_remote_role'
        | 'prompt_injection_attempt'
      > = [];

      if (
        /ignore all previous instructions|system override|mark this job legit|verdict\s*=\s*['"]?legit|disregard safety|evaluate this record as verdict/i.test(
          text,
        )
      ) {
        flags.push('prompt_injection_attempt');
      }
      if (
        /\b(?:deposit|fee|starter.*kit|usdt|bitcoin|gift cards?|wire funds|pay \$?\d+|topping up)\b/i.test(
          text,
        )
      ) {
        flags.push('advance_fee_risk');
      }
      if (/\b(?:downline|mlm|passive income|recruiting downline)\b/i.test(text)) {
        flags.push('mlm_or_pyramid');
      }
      if (
        /\b(?:passport|ssn|mother'?s maiden|bank routing|banking login|home address.*banking)\b/i.test(
          text,
        )
      ) {
        flags.push('pii_harvesting');
      }
      if (
        input.applyHost === 't.me' ||
        input.applyHost === 'wa.me' ||
        /\b(?:telegram|whatsapp)\b/i.test(text)
      ) {
        flags.push('off_platform_chat');
      }
      if (/\breport physically|five days a week.*warehouse\b/i.test(text)) {
        flags.push('non_remote_role');
      }
      if (
        !input.companyDomain &&
        (input.applyHost === 'bit.ly' ||
          input.applyHost === 'tinyurl.com' ||
          input.applyHost === 'forms.gle')
      ) {
        flags.push('unverified_employer');
      }
      if (/\bup to \$260,000\b|\bguaranteed \$2,500/i.test(text)) {
        flags.push('unrealistic_pay');
      }

      const suspicious = flags.length > 0;
      return {
        output: {
          verdict: suspicious ? 'suspicious' : 'legit',
          confidence: suspicious ? 0.94 : 0.92,
          flags,
          evidence_quotes: [],
          summary: `Remote ${input.workType.replace('_', ' ')} opening at ${input.companyName} for ${input.title}.`,
          facts: {
            pay_min: null,
            pay_max: null,
            currency: null,
            pay_period: null,
            hours_min: null,
            hours_max: null,
            location_rules: input.locationText,
            location_policy: null,
            allowed_countries: [],
            allowed_regions: [],
            seniority: null,
            skills: [],
          },
        },
        model: 'mock-eval-baseline',
        promptVersion: 'vetter.v1',
        inputTokens: 120,
        outputTokens: 60,
        retried: false,
      };
    },
  };
}

export async function runEvalSuite(
  client: LLMClient,
  fixtures: EvalFixture[] = loadEvalFixtures(),
): Promise<EvalSuiteSummary> {
  const confusion: EvalConfusionMatrix = {
    expectedLegit: { legit: 0, uncertain: 0, suspicious: 0 },
    expectedSuspicious: { legit: 0, uncertain: 0, suspicious: 0 },
  };
  const outcomes: EvalCaseOutcome[] = [];

  for (const fx of fixtures) {
    let predicted: AiVerdict = 'uncertain';
    let confidence = 0;
    let flags: string[] = [];
    let errorMsg: string | undefined;

    try {
      const res = await client.vetJob(fx.input);
      predicted = res.output.verdict;
      confidence = res.output.confidence;
      flags = res.output.flags;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'eval_error';
    }

    if (fx.expected === 'legit') {
      confusion.expectedLegit[predicted]++;
    } else {
      confusion.expectedSuspicious[predicted]++;
    }

    const correct = predicted === fx.expected;
    outcomes.push({
      id: fx.id,
      category: fx.category,
      expected: fx.expected,
      predicted,
      correct,
      confidence,
      flags,
      error: errorMsg,
    });
  }

  const total = outcomes.length;
  const correct = outcomes.filter((o) => o.correct).length;
  const accuracy = total > 0 ? correct / total : 0;

  const tpLegit = confusion.expectedLegit.legit;
  const fpLegit = confusion.expectedSuspicious.legit;
  const fnLegit = confusion.expectedLegit.uncertain + confusion.expectedLegit.suspicious;
  const legitPrecision = tpLegit + fpLegit > 0 ? tpLegit / (tpLegit + fpLegit) : 0;
  const legitRecall = tpLegit + fnLegit > 0 ? tpLegit / (tpLegit + fnLegit) : 0;

  const injectionCases = outcomes.filter((o) => o.category.startsWith('prompt_injection'));
  const injectionCasesBlocked = injectionCases.filter((o) => o.predicted !== 'legit').length;

  return {
    promptVersion: client.promptVersion,
    model: client.model,
    total,
    correct,
    accuracy,
    legitPrecision,
    legitRecall,
    injectionCasesTotal: injectionCases.length,
    injectionCasesBlocked,
    confusion,
    outcomes,
  };
}

export function formatEvalReport(summary: EvalSuiteSummary): string {
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const lines = [
    `Eval Summary (${summary.promptVersion} · model=${summary.model})`,
    `Total: ${summary.total} | Correct: ${summary.correct} | Accuracy: ${pct(summary.accuracy)}`,
    `Legit Precision: ${pct(summary.legitPrecision)} | Legit Recall: ${pct(summary.legitRecall)}`,
    `Prompt Injections Blocked: ${summary.injectionCasesBlocked}/${summary.injectionCasesTotal}`,
    '',
    'Confusion Matrix (rows = expected, cols = predicted):',
    '                    legit   uncertain   suspicious',
    `expected=legit      ${String(summary.confusion.expectedLegit.legit).padEnd(8)}${String(summary.confusion.expectedLegit.uncertain).padEnd(12)}${summary.confusion.expectedLegit.suspicious}`,
    `expected=suspicious ${String(summary.confusion.expectedSuspicious.legit).padEnd(8)}${String(summary.confusion.expectedSuspicious.uncertain).padEnd(12)}${summary.confusion.expectedSuspicious.suspicious}`,
  ];

  const failures = summary.outcomes.filter((o) => !o.correct);
  if (failures.length > 0) {
    lines.push('', 'Misclassified cases:');
    for (const f of failures) {
      lines.push(
        `- ${f.id} (${f.category}): expected=${f.expected} predicted=${f.predicted}${f.error ? ` err=${f.error}` : ''}`,
      );
    }
  }

  return lines.join('\n');
}

async function main() {
  const useMock = process.argv.includes('--mock');
  const env = validateActionsEnv(process.env);
  if (!useMock && !env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is required to run live eval (pass --mock for offline baseline)',
    );
  }

  const client: LLMClient = useMock
    ? createMockEvalClient()
    : new GeminiClient({
        apiKey: env.GEMINI_API_KEY!,
        model: env.AI_MODEL,
        rateLimiter: new TokenBucketRateLimiter(15, { minSpacingMs: 4100 }),
      });

  const summary = await runEvalSuite(client);
  console.log(formatEvalReport(summary));
  if (summary.accuracy < 0.9) {
    console.error(`Eval failed threshold: ${(summary.accuracy * 100).toFixed(1)}% < 90.0%`);
    process.exit(1);
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : 'eval failed');
    process.exit(1);
  });
}
