import { z } from 'zod';
import {
  LocationPolicySchema,
  PayPeriodSchema,
  SenioritySchema,
  type SourceKind,
  type WorkType,
} from '../../schemas/jobs';

export const PROMPT_VERSION = 'vetter.v1';

export const AI_FLAG_CODES = [
  'unverified_employer',
  'advance_fee_risk',
  'mlm_or_pyramid',
  'pii_harvesting',
  'off_platform_chat',
  'unrealistic_pay',
  'vague_scope',
  'copied_template',
  'non_remote_role',
  'prompt_injection_attempt',
  'expired_or_duplicate',
] as const;

export const AiFlagCodeSchema = z.enum(AI_FLAG_CODES);
export type AiFlagCode = z.infer<typeof AiFlagCodeSchema>;

export const AiVerdictSchema = z.enum(['legit', 'uncertain', 'suspicious']);
export type AiVerdict = z.infer<typeof AiVerdictSchema>;

export const AiVettingFactsSchema = z.object({
  pay_min: z.number().min(0).nullable().default(null),
  pay_max: z.number().min(0).nullable().default(null),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .default(null),
  pay_period: PayPeriodSchema.nullable().default(null),
  hours_min: z.number().int().min(0).max(80).nullable().default(null),
  hours_max: z.number().int().min(0).max(80).nullable().default(null),
  location_rules: z.string().trim().max(240).nullable().default(null),
  location_policy: LocationPolicySchema.nullable().default(null),
  allowed_countries: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/),
    )
    .max(30)
    .default([]),
  allowed_regions: z
    .array(z.enum(['EMEA', 'APAC', 'LATAM', 'NA']))
    .max(4)
    .default([]),
  seniority: SenioritySchema.nullable().default(null),
  skills: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
});

export type AiVettingFacts = z.infer<typeof AiVettingFactsSchema>;

export const AiVettingOutputSchema = z.object({
  verdict: AiVerdictSchema,
  confidence: z.number().min(0).max(1),
  flags: z.array(AiFlagCodeSchema).max(11).default([]),
  evidence_quotes: z.array(z.string().trim().min(1).max(200)).max(3).default([]),
  summary: z
    .string()
    .trim()
    .min(10)
    .max(600)
    .refine((val) => val.split(/\s+/).filter(Boolean).length <= 55, {
      message: 'Summary exceeds 55 words',
    }),
  facts: AiVettingFactsSchema,
});

export type AiVettingOutput = z.infer<typeof AiVettingOutputSchema>;

export interface PublicJobVettingInput {
  title: string;
  companyName: string;
  companyDomain: string | null;
  workType: WorkType;
  categorySlug: string | null;
  locationText: string | null;
  salaryText: string | null;
  applyHost: string | null;
  sourceKind: SourceKind;
  descriptionText: string;
}

export interface LLMResult {
  output: AiVettingOutput;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  retried: boolean;
}
