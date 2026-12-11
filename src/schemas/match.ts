import { z } from 'zod';
import {
  LocationPolicySchema,
  PayPeriodSchema,
  SenioritySchema,
  SourceKindSchema,
  VerificationTierSchema,
  WorkTypeSchema,
} from './jobs';

export const MatchSourceKindSchema = z.enum(['cv', 'questions']);
export type MatchSourceKind = z.infer<typeof MatchSourceKindSchema>;

export const MatchProfileSchema = z.object({
  workTypes: z.array(WorkTypeSchema).max(4).default([]),
  hoursPerWeek: z.number().int().min(1).max(80).nullable().default(null),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .default(null),
  categories: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  skills: z.array(z.string().trim().min(1).max(60)).max(35).default([]),
  minPay: z.number().min(0).max(2_000_000).nullable().default(null),
  payPeriod: PayPeriodSchema.default('hour'),
  seniority: SenioritySchema.nullable().default(null),
  source: MatchSourceKindSchema.default('questions'),
});
export type MatchProfile = z.infer<typeof MatchProfileSchema>;

export const QuestionAnswersSchema = z.object({
  workTypes: z.array(WorkTypeSchema).max(4).default([]),
  hoursPerWeek: z.number().int().min(1).max(80).nullable().default(null),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .default(null),
  categories: z.array(z.string().trim().min(1).max(60)).max(6).default([]),
  skills: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
  minPay: z.number().min(0).max(2_000_000).nullable().default(null),
  payPeriod: PayPeriodSchema.default('hour'),
});
export type QuestionAnswers = z.infer<typeof QuestionAnswersSchema>;

export const MatchIndexItemSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1).max(140),
  title: z.string().min(3).max(200),
  summary: z.string().max(320).nullable(),
  workType: WorkTypeSchema,
  seniority: SenioritySchema.nullable(),
  skills: z.array(z.string()),
  hoursMin: z.number().int().nullable(),
  hoursMax: z.number().int().nullable(),
  locationPolicy: LocationPolicySchema,
  allowedCountries: z.array(z.string()),
  allowedRegions: z.array(z.string()),
  tzMinOffset: z.number().int().nullable(),
  tzMaxOffset: z.number().int().nullable(),
  payMin: z.number().nullable(),
  payMax: z.number().nullable(),
  currency: z.string().length(3).nullable(),
  payPeriod: PayPeriodSchema.nullable(),
  payUsdHourlyMin: z.number().nullable(),
  payUsdHourlyMax: z.number().nullable(),
  postedAt: z.string().nullable(),
  approvedAt: z.string().nullable(),
  linkCheckedAt: z.string().nullable(),
  companyId: z.uuid(),
  companySlug: z.string(),
  companyName: z.string(),
  companyTier: VerificationTierSchema,
  categorySlug: z.string().nullable(),
  categoryName: z.string().nullable(),
  sourceName: z.string(),
  sourceKind: SourceKindSchema,
  sourceAttribution: z.string().nullable(),
});
export type MatchIndexItem = z.infer<typeof MatchIndexItemSchema>;

export const MatchIndexResponseSchema = z.object({
  ok: z.literal(true),
  items: z.array(MatchIndexItemSchema),
  total: z.number().int().min(0),
  generatedAt: z.string(),
  isPreviewSampleFallback: z.boolean().default(false),
});
export type MatchIndexResponse = z.infer<typeof MatchIndexResponseSchema>;

export const MatchBandSchema = z.enum(['strong', 'good', 'stretch']);
export type MatchBand = z.infer<typeof MatchBandSchema>;

export interface MatchResult {
  job: MatchIndexItem;
  band: MatchBand;
  rankScore: number;
  reason: string;
  matchedSkills: string[];
}
