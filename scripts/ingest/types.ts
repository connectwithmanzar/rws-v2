import { z } from 'zod';
import { PayPeriodSchema, PaySourceSchema, WorkTypeSchema } from '../../src/schemas/jobs';

export const SourceKindSchema = z.enum([
  'remotive_api',
  'remoteok_api',
  'greenhouse_board',
  'lever_board',
  'ashby_board',
  'manual',
]);
export type SourceKind = z.infer<typeof SourceKindSchema>;

export const LicenseModeSchema = z.enum(['link_only', 'summary_link', 'manual']);
export type LicenseMode = z.infer<typeof LicenseModeSchema>;

export interface SourceRecord {
  id: string;
  name: string;
  kind: SourceKind;
  companyId: string | null;
  companyName: string | null;
  companyDomain: string | null;
  boardToken: string | null;
  baseUrl: string | null;
  licenseMode: LicenseMode;
  attributionText: string | null;
  trust: number;
  allowListed: boolean;
  pollHours: number;
  maxFetchesPerDay: number | null;
  minDelayHours: number;
  enabled: boolean;
  lastFetchedAt: Date | null;
}

export const RawPostingInputSchema = z.object({
  externalId: z.string().trim().min(1).max(200),
  title: z.string().trim().min(3).max(200),
  companyName: z.string().trim().min(1).max(160),
  companyDomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/)
    .nullable()
    .optional(),
  applyUrl: z
    .url()
    .trim()
    .refine((v) => v.startsWith('https://'), 'applyUrl must use https://')
    .refine((v) => v.length <= 2000, 'applyUrl exceeds 2000 chars'),
  sourceUrl: z
    .url()
    .trim()
    .refine((v) => v.startsWith('https://'), 'sourceUrl must use https://')
    .refine((v) => v.length <= 2000, 'sourceUrl exceeds 2000 chars'),
  postedAt: z.date().nullable().optional(),
  locationText: z.string().trim().max(300).nullable().optional(),
  workTypeHint: WorkTypeSchema.or(z.string().trim().max(80)).nullable().optional(),
  categoryHint: z.string().trim().max(120).nullable().optional(),
  salaryText: z.string().trim().max(240).nullable().optional(),
  payMin: z.number().nonnegative().nullable().optional(),
  payMax: z.number().nonnegative().nullable().optional(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .optional(),
  payPeriod: PayPeriodSchema.nullable().optional(),
  paySource: PaySourceSchema.nullable().optional(),
  hoursMin: z.number().int().min(0).max(80).nullable().optional(),
  hoursMax: z.number().int().min(0).max(80).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(25).default([]),
  // Stored ONLY in raw_postings.payload (never rendered publicly or copied into jobs)
  descriptionText: z.string().max(50000).nullable().optional(),
  rawPayload: z.record(z.string(), z.unknown()),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
});
export type RawPostingInput = z.infer<typeof RawPostingInputSchema>;

export interface AdapterDeps {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  userAgent?: string;
}

export interface SourceIngestSummary {
  sourceId: string;
  sourceName: string;
  kind: SourceKind;
  status: 'ok' | 'skipped_schedule' | 'error';
  fetched: number;
  inserted: number;
  updated: number;
  unchanged: number;
  deduped: number;
  droppedInvalid: number;
  error?: string;
}

export interface IngestRunSummary {
  sourcesProcessed: number;
  sourcesSkipped: number;
  sourcesErrored: number;
  totalFetched: number;
  totalInserted: number;
  totalUpdated: number;
  totalUnchanged: number;
  totalDeduped: number;
  details: SourceIngestSummary[];
}
