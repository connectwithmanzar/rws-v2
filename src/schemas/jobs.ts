import { z } from 'zod';

export const WorkTypeSchema = z.enum(['full_time', 'part_time', 'freelance', 'ai_training']);
export type WorkType = z.infer<typeof WorkTypeSchema>;

export const SenioritySchema = z.enum(['entry', 'mid', 'senior', 'lead', 'any']);
export type Seniority = z.infer<typeof SenioritySchema>;

export const LocationPolicySchema = z.enum([
  'anywhere',
  'countries',
  'regions',
  'timezones',
  'unknown',
]);
export type LocationPolicy = z.infer<typeof LocationPolicySchema>;

export const PayPeriodSchema = z.enum(['hour', 'task', 'day', 'week', 'month', 'year', 'project']);
export type PayPeriod = z.infer<typeof PayPeriodSchema>;

export const PaySourceSchema = z.enum(['posting', 'source_api', 'employer', 'manual']);
export type PaySource = z.infer<typeof PaySourceSchema>;

export const RiskBandSchema = z.enum(['low', 'medium', 'high']);
export type RiskBand = z.infer<typeof RiskBandSchema>;

export const LinkStatusSchema = z.enum(['unchecked', 'live', 'redirect', 'dead']);
export type LinkStatus = z.infer<typeof LinkStatusSchema>;

export const JobStatusSchema = z.enum([
  'ingested',
  'vetting',
  'review',
  'approved',
  'rejected',
  'under_review',
  'expired',
  'withdrawn',
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const RejectReasonSchema = z.enum([
  'asks_money',
  'unverifiable_company',
  'messaging_app_apply',
  'shortener_or_unrelated_url',
  'id_or_bank_before_offer',
  'guaranteed_income_or_mlm',
  'blocklisted',
  'dead_link',
  'pay_missing',
  'duplicate',
  'expired',
  'not_remote',
  'low_quality',
  'other',
]);
export type RejectReason = z.infer<typeof RejectReasonSchema>;

export const VerificationTierSchema = z.enum(['A', 'B', 'C', 'unverified']);
export type VerificationTier = z.infer<typeof VerificationTierSchema>;

export const SourceKindSchema = z.enum([
  'remotive_api',
  'remoteok_api',
  'greenhouse_board',
  'lever_board',
  'ashby_board',
  'manual',
]);
export type SourceKind = z.infer<typeof SourceKindSchema>;

export const JobSortSchema = z.enum(['newest', 'pay_desc', 'hours_asc']);
export type JobSort = z.infer<typeof JobSortSchema>;

export const JobFiltersSchema = z.object({
  q: z.string().trim().max(120).optional(),
  workType: WorkTypeSchema.optional(),
  workTypes: z.array(WorkTypeSchema).max(4).optional(),
  category: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60)
    .optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  locationPolicy: LocationPolicySchema.optional(),
  payStated: z.boolean().optional(),
  minPayAnnual: z.coerce.number().min(0).max(2_000_000).optional(),
  payMin: z.coerce.number().min(0).max(2_000_000).optional(),
  payPeriod: PayPeriodSchema.optional(),
  postedDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).optional(),
  hoursMax: z.coerce.number().int().min(1).max(80).optional(),
  tzOffsetMinutes: z.coerce.number().int().min(-720).max(840).optional(),
  seniority: SenioritySchema.optional(),
  company: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(80)
    .optional(),
  sort: JobSortSchema.default('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type JobFilters = z.infer<typeof JobFiltersSchema>;

const NullableDateString = z
  .union([z.string(), z.date(), z.null()])
  .transform((v) => (v instanceof Date ? v.toISOString() : v));

const NullableNumber = z
  .union([z.number(), z.string(), z.null()])
  .transform((v) => (v === null ? null : typeof v === 'number' ? v : Number(v)));

export const JobPublicSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1).max(140),
  title: z.string().min(3).max(200),
  summary: z.string().max(600).nullable(),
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
  payMin: NullableNumber,
  payMax: NullableNumber,
  currency: z.string().length(3).nullable(),
  payPeriod: PayPeriodSchema.nullable(),
  paySource: PaySourceSchema.nullable(),
  applyUrl: z.url(),
  sourceUrl: z.url(),
  postedAt: NullableDateString,
  validThrough: NullableDateString,
  approvedAt: NullableDateString,
  updatedAt: NullableDateString,
  riskBand: RiskBandSchema.nullable(),
  linkCheckedAt: NullableDateString,
  companyId: z.uuid(),
  companySlug: z.string(),
  companyName: z.string(),
  companyDomain: z.string().nullable(),
  companyTier: VerificationTierSchema,
  categorySlug: z.string().nullable(),
  categoryName: z.string().nullable(),
  sourceName: z.string(),
  sourceKind: SourceKindSchema,
  sourceAttribution: z.string().nullable(),
});
export type JobPublic = z.infer<typeof JobPublicSchema>;

export const JobListResponseSchema = z.object({
  items: z.array(JobPublicSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalPages: z.number().int().min(0),
});
export type JobListResponse = z.infer<typeof JobListResponseSchema>;

export const CompanyPublicSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  domain: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  careersUrl: z.string().nullable(),
  hqCountry: z.string().nullable(),
  verificationTier: VerificationTierSchema,
  updatedAt: NullableDateString,
  liveRoles: z.coerce.number().int().min(0),
});
export type CompanyPublic = z.infer<typeof CompanyPublicSchema>;

export const CategoryPublicSchema = z.object({
  slug: z.string(),
  name: z.string(),
  sortOrder: z.number().int(),
  liveRoles: z.coerce.number().int().min(0),
});
export type CategoryPublic = z.infer<typeof CategoryPublicSchema>;
