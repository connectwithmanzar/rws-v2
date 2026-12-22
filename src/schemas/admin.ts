import { z } from 'zod';
import {
  LinkStatusSchema,
  LocationPolicySchema,
  PayPeriodSchema,
  PaySourceSchema,
  RejectReasonSchema,
  RiskBandSchema,
  SenioritySchema,
  SourceKindSchema,
  VerificationTierSchema,
  WorkTypeSchema,
} from './jobs';
import { ProgramKindSchema } from './referrals';

export const AdminTabSchema = z.enum([
  'queue',
  'manual',
  'spot-check',
  'reports',
  'rejected',
  'sources',
  'referrals',
  'audit',
]);
export type AdminTab = z.infer<typeof AdminTabSchema>;

const NullableDateIso = z
  .union([z.string(), z.date(), z.null()])
  .transform((v) => (v instanceof Date ? v.toISOString() : v));

const NullableNumber = z
  .union([z.number(), z.string(), z.null()])
  .transform((v) => (v === null ? null : typeof v === 'number' ? v : Number(v)));

export const AdminRoleEditFieldsSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    summary: z.string().trim().min(10).max(600).nullable().optional(),
    workType: WorkTypeSchema.optional(),
    seniority: SenioritySchema.nullable().optional(),
    categorySlug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(60)
      .nullable()
      .optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    hoursMin: z.number().int().min(0).max(80).nullable().optional(),
    hoursMax: z.number().int().min(0).max(80).nullable().optional(),
    locationPolicy: LocationPolicySchema.optional(),
    allowedCountries: z
      .array(
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{2}$/),
      )
      .max(60)
      .optional(),
    allowedRegions: z.array(z.string().trim().min(2).max(20)).max(12).optional(),
    payMin: z.number().min(0).max(10_000_000).nullable().optional(),
    payMax: z.number().min(0).max(10_000_000).nullable().optional(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    payPeriod: PayPeriodSchema.nullable().optional(),
    paySource: PaySourceSchema.nullable().optional(),
  })
  .strict();
export type AdminRoleEditFields = z.infer<typeof AdminRoleEditFieldsSchema>;

export const AdminJobActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('approve'),
      edits: AdminRoleEditFieldsSchema.optional(),
      note: z.string().trim().max(2000).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('edit'),
      edits: AdminRoleEditFieldsSchema,
      note: z.string().trim().max(2000).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('reject'),
      reasonCode: RejectReasonSchema,
      note: z.string().trim().max(2000).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('rescue'),
      note: z.string().trim().max(2000).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('spot_check_ok'),
      note: z.string().trim().max(2000).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('spot_check_fail'),
      reasonCode: RejectReasonSchema,
      note: z.string().trim().max(2000).optional(),
    })
    .strict(),
]);
export type AdminJobActionInput = z.infer<typeof AdminJobActionSchema>;

export const ManualAddInputSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    companyName: z.string().trim().min(1).max(160),
    companyDomain: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/)
      .nullable()
      .optional(),
    applyUrl: z.url().refine((u) => u.startsWith('https://'), {
      message: 'Apply URL must start with https://',
    }),
    sourceUrl: z
      .url()
      .refine((u) => u.startsWith('https://'), {
        message: 'Source URL must start with https://',
      })
      .optional(),
    workType: WorkTypeSchema,
    seniority: SenioritySchema.nullable().optional(),
    categorySlug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(60)
      .nullable()
      .optional(),
    summary: z.string().trim().min(10).max(600),
    skills: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    hoursMin: z.number().int().min(0).max(80).nullable().optional(),
    hoursMax: z.number().int().min(0).max(80).nullable().optional(),
    locationPolicy: LocationPolicySchema.default('anywhere'),
    allowedCountries: z
      .array(
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{2}$/),
      )
      .max(60)
      .default([]),
    allowedRegions: z.array(z.string().trim().min(2).max(20)).max(12).default([]),
    payMin: z.number().min(0).max(10_000_000).nullable().optional(),
    payMax: z.number().min(0).max(10_000_000).nullable().optional(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    payPeriod: PayPeriodSchema.nullable().optional(),
  })
  .strict();
export type ManualAddInput = z.infer<typeof ManualAddInputSchema>;

export const ResolveReportInputSchema = z
  .object({
    reportId: z.uuid(),
    resolution: z.enum(['uphold', 'dismiss']),
    reasonCode: RejectReasonSchema.optional(),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();
export type ResolveReportInput = z.infer<typeof ResolveReportInputSchema>;

export const UpdateSourceInputSchema = z
  .object({
    sourceId: z.uuid(),
    enabled: z.boolean().optional(),
    allowListed: z.boolean().optional(),
    termsCheckedAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    termsNotes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();
export type UpdateSourceInput = z.infer<typeof UpdateSourceInputSchema>;

export const UpdateReferralInputSchema = z
  .object({
    programId: z.uuid(),
    payoutText: z.string().trim().min(1).max(400).optional(),
    whoCanRefer: z.string().trim().max(200).nullable().optional(),
    geography: z.string().trim().max(200).nullable().optional(),
    termsUrl: z
      .url()
      .refine((u) => u.startsWith('https://'))
      .nullable()
      .optional(),
    affiliateUrl: z
      .url()
      .refine((u) => u.startsWith('https://'))
      .nullable()
      .optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    membershipRequired: z.boolean().nullable().optional(),
    publicPostingAllowed: z.boolean().nullable().optional(),
    needsRecheck: z.boolean().optional(),
    termsCheckedAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    status: z.enum(['draft', 'published', 'retired']).optional(),
  })
  .strict();
export type UpdateReferralInput = z.infer<typeof UpdateReferralInputSchema>;

export const CompanyEvidenceSchema = z.object({
  kind: z.string(),
  url: z.string().optional(),
  checked_at: z.string(),
  note: z.string().optional(),
});

export const AdminJobItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string(),
  summary: z.string().nullable(),
  workType: WorkTypeSchema,
  seniority: SenioritySchema.nullable(),
  categorySlug: z.string().nullable(),
  categoryName: z.string().nullable(),
  skills: z.array(z.string()),
  hoursMin: z.number().int().nullable(),
  hoursMax: z.number().int().nullable(),
  locationPolicy: LocationPolicySchema,
  allowedCountries: z.array(z.string()),
  allowedRegions: z.array(z.string()),
  payMin: NullableNumber,
  payMax: NullableNumber,
  currency: z.string().nullable(),
  payPeriod: PayPeriodSchema.nullable(),
  paySource: PaySourceSchema.nullable(),
  applyUrl: z.string(),
  sourceUrl: z.string(),
  linkStatus: LinkStatusSchema,
  status: z.string(),
  rejectReason: RejectReasonSchema.nullable(),
  riskScore: z.number().int().nullable(),
  riskBand: RiskBandSchema.nullable(),
  riskFlags: z.array(z.string()),
  aiVerdict: z.enum(['legit', 'uncertain', 'suspicious']).nullable(),
  aiConfidence: NullableNumber,
  aiFlags: z.array(z.string()),
  evidenceQuotes: z.array(z.string()),
  rulesFlags: z.array(z.string()),
  autoApproved: z.boolean(),
  approvedAt: NullableDateIso,
  postedAt: NullableDateIso,
  createdAt: NullableDateIso,
  companyId: z.uuid(),
  companyName: z.string(),
  companyDomain: z.string().nullable(),
  companyTier: VerificationTierSchema,
  companyEvidence: z.array(CompanyEvidenceSchema),
  sourceId: z.uuid(),
  sourceName: z.string(),
  sourceKind: SourceKindSchema,
});
export type AdminJobItem = z.infer<typeof AdminJobItemSchema>;

export const AdminReportItemSchema = z.object({
  id: z.uuid(),
  jobId: z.uuid(),
  jobTitle: z.string(),
  companyName: z.string(),
  jobStatus: z.string(),
  sourceUrl: z.string(),
  reason: z.enum(['scam', 'asks_money', 'expired', 'wrong_pay', 'not_remote', 'other']),
  details: z.string().nullable(),
  status: z.enum(['open', 'upheld', 'dismissed']),
  reportCount: z.number().int(),
  createdAt: NullableDateIso,
});
export type AdminReportItem = z.infer<typeof AdminReportItemSchema>;

export const AdminSourceItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: SourceKindSchema,
  boardToken: z.string().nullable(),
  termsUrl: z.string().nullable(),
  termsCheckedAt: NullableDateIso,
  termsNotes: z.string().nullable(),
  licenseMode: z.enum(['link_only', 'summary_link', 'manual']),
  trust: z.number().int(),
  allowListed: z.boolean(),
  enabled: z.boolean(),
  lastFetchedAt: NullableDateIso,
  lastError: z.string().nullable(),
});
export type AdminSourceItem = z.infer<typeof AdminSourceItemSchema>;

export const AdminReferralItemSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  companyName: z.string(),
  programKind: ProgramKindSchema,
  hiresFor: z.string().nullable(),
  payoutText: z.string(),
  whoCanRefer: z.string().nullable(),
  geography: z.string().nullable(),
  programUrl: z.string(),
  termsUrl: z.string().nullable(),
  notes: z.string().nullable(),
  membershipRequired: z.boolean().nullable(),
  publicPostingAllowed: z.boolean().nullable(),
  affiliateUrl: z.string().nullable(),
  verifiedOn: NullableDateIso,
  needsRecheck: z.boolean(),
  termsCheckedAt: NullableDateIso,
  status: z.enum(['draft', 'published', 'retired']),
  clickCount: z.number().int().nonnegative().optional(),
});
export type AdminReferralItem = z.infer<typeof AdminReferralItemSchema>;

export const AdminAuditItemSchema = z.object({
  id: z.number().int(),
  actor: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  createdAt: NullableDateIso,
  aiVerdict: z.string().nullable(),
  aiAgreed: z.boolean().nullable(),
});
export type AdminAuditItem = z.infer<typeof AdminAuditItemSchema>;

export const AdminSnapshotSchema = z.object({
  queue: z.array(AdminJobItemSchema),
  spotCheck: z.array(AdminJobItemSchema),
  rejected: z.array(AdminJobItemSchema),
  reports: z.array(AdminReportItemSchema),
  sources: z.array(AdminSourceItemSchema),
  referrals: z.array(AdminReferralItemSchema),
  audit: z.array(AdminAuditItemSchema),
  categories: z.array(z.object({ slug: z.string(), name: z.string() })),
  calibration: z.object({
    decisions: z.number().int(),
    agreement: z.number().nullable(),
    humanApprovals: z.number().int(),
  }),
  autoApproveEnabled: z.boolean(),
  calibrationMet: z.boolean(),
  usingPreviewMockDb: z.boolean(),
  deadLetterCount: z.number().int().nonnegative().default(0),
});
export type AdminSnapshot = z.infer<typeof AdminSnapshotSchema>;

export const CalibrationDisagreementItemSchema = z.object({
  reviewActionId: z.uuid(),
  jobId: z.uuid(),
  jobTitle: z.string(),
  jobSlug: z.string(),
  companyName: z.string(),
  sourceUrl: z.string(),
  applyUrl: z.string(),
  humanAction: z.enum(['approve', 'reject', 'spot_check_ok', 'spot_check_fail']),
  reasonCode: z.string().nullable(),
  note: z.string().nullable(),
  aiVerdict: z.enum(['legit', 'uncertain', 'suspicious']).nullable(),
  aiConfidence: NullableNumber,
  riskScore: z.number().int().nullable(),
  actor: z.string(),
  createdAt: NullableDateIso,
});
export type CalibrationDisagreementItem = z.infer<typeof CalibrationDisagreementItemSchema>;

export const CalibrationReportSchema = z.object({
  calibration: z.object({
    decisions: z.number().int(),
    agreement: z.number().nullable(),
    humanApprovals: z.number().int(),
  }),
  autoApproveEnabled: z.boolean(),
  calibrationMet: z.boolean(),
  blockingReasons: z.array(z.string()),
  disagreements: z.array(CalibrationDisagreementItemSchema),
  usingPreviewMockDb: z.boolean(),
});
export type CalibrationReport = z.infer<typeof CalibrationReportSchema>;
