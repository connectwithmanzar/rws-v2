import { z } from 'zod';

export const Sha256HexSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const SubscribeInputSchema = z.object({
  email: z.email().max(254),
  interests: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  consentVersion: z.string().trim().min(1).max(40),
  tokenHash: Sha256HexSchema,
});
export type SubscribeInput = z.infer<typeof SubscribeInputSchema>;

export const TokenHashInputSchema = z.object({
  tokenHash: Sha256HexSchema,
});
export type TokenHashInput = z.infer<typeof TokenHashInputSchema>;

export const ReportReasonSchema = z.enum([
  'scam',
  'asks_money',
  'expired',
  'wrong_pay',
  'not_remote',
  'other',
]);
export type ReportReason = z.infer<typeof ReportReasonSchema>;

export const ReportInputSchema = z.object({
  jobId: z.uuid(),
  reason: ReportReasonSchema,
  details: z.string().trim().max(1000).nullable().optional(),
  reporterHash: Sha256HexSchema,
});
export type ReportInput = z.infer<typeof ReportInputSchema>;

export const ClickKindSchema = z.enum(['apply_out', 'referral_out']);
export type ClickKind = z.infer<typeof ClickKindSchema>;

export const ClickChannelSchema = z.enum([
  'web',
  'email',
  'telegram',
  'whatsapp',
  'direct',
  'other',
]);
export type ClickChannel = z.infer<typeof ClickChannelSchema>;

export const ClickInputSchema = z.object({
  kind: ClickKindSchema,
  targetId: z.uuid(),
  channel: ClickChannelSchema.default('web'),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .optional(),
});
export type ClickInput = z.infer<typeof ClickInputSchema>;

export const RateLimitBucketSchema = z.enum([
  'subscribe',
  'confirm',
  'unsubscribe',
  'report',
  'click',
  'admin',
  'match',
]);
export type RateLimitBucket = z.infer<typeof RateLimitBucketSchema>;

export const RateLimitInputSchema = z.object({
  bucket: RateLimitBucketSchema,
  keyHash: Sha256HexSchema,
  windowSeconds: z.number().int().min(10).max(86400),
  maxHits: z.number().int().min(1).max(10000),
});
export type RateLimitInput = z.infer<typeof RateLimitInputSchema>;

export const CalibrationStatusSchema = z.object({
  decisions: z.coerce.number().int().min(0),
  agreement: z.coerce.number().min(0).max(1).nullable(),
  humanApprovals: z.coerce.number().int().min(0),
});
export type CalibrationStatus = z.infer<typeof CalibrationStatusSchema>;
