import {
  bigint,
  boolean,
  char,
  customType,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  pgView,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

export interface CompanyEvidenceItem {
  kind: string;
  url?: string;
  checked_at: string;
  note?: string;
}

// ---------------------------------------------------------------------------
// 0. Migration ledger
// ---------------------------------------------------------------------------
export const schemaMigrations = pgTable('schema_migrations', {
  version: text('version').primaryKey(),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
  sha256: text('sha256'),
});

// ---------------------------------------------------------------------------
// 3. Reference tables
// ---------------------------------------------------------------------------
export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  sortOrder: smallint('sort_order').notNull().default(100),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const companies = pgTable('companies', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  domain: text('domain'),
  websiteUrl: text('website_url'),
  careersUrl: text('careers_url'),
  hqCountry: char('hq_country', { length: 2 }),
  domainCreatedAt: date('domain_created_at'),
  verificationTier: text('verification_tier').notNull().default('unverified'),
  evidence: jsonb('evidence').$type<CompanyEvidenceItem[]>().notNull().default([]),
  blocked: boolean('blocked').notNull().default(false),
  blockedReason: text('blocked_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const sources = pgTable('sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  companyId: uuid('company_id').references(() => companies.id, { onDelete: 'restrict' }),
  boardToken: text('board_token'),
  baseUrl: text('base_url'),
  termsUrl: text('terms_url'),
  termsCheckedAt: date('terms_checked_at'),
  termsNotes: text('terms_notes'),
  licenseMode: text('license_mode').notNull().default('summary_link'),
  attributionText: text('attribution_text'),
  trust: smallint('trust').notNull().default(2),
  allowListed: boolean('allow_listed').notNull().default(false),
  pollHours: smallint('poll_hours').notNull().default(6),
  maxFetchesPerDay: smallint('max_fetches_per_day'),
  minDelayHours: smallint('min_delay_hours').notNull().default(0),
  enabled: boolean('enabled').notNull().default(true),
  lastFetchedAt: timestamp('last_fetched_at', { withTimezone: true }),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const blocklist = pgTable('blocklist', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull(),
  value: text('value').notNull(),
  reason: text('reason').notNull(),
  createdBy: text('created_by').notNull().default('system'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// 4. Ingestion
// ---------------------------------------------------------------------------
export const rawPostings = pgTable('raw_postings', {
  id: uuid('id').primaryKey().defaultRandom(),
  sourceId: uuid('source_id')
    .notNull()
    .references(() => sources.id, { onDelete: 'restrict' }),
  externalId: text('external_id').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  contentHash: text('content_hash').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  purgeAfter: timestamp('purge_after', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 5. Jobs (= "roles")
// ---------------------------------------------------------------------------
export const jobs = pgTable('jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  sourceId: uuid('source_id')
    .notNull()
    .references(() => sources.id, { onDelete: 'restrict' }),
  rawPostingId: uuid('raw_posting_id').references(() => rawPostings.id, {
    onDelete: 'set null',
  }),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'restrict' }),
  externalId: text('external_id'),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  summary: text('summary'),
  workType: text('work_type').notNull(),
  seniority: text('seniority'),
  skills: text('skills').array().notNull().default([]),
  hoursMin: smallint('hours_min'),
  hoursMax: smallint('hours_max'),
  locationPolicy: text('location_policy').notNull().default('unknown'),
  allowedCountries: text('allowed_countries').array().notNull().default([]),
  allowedRegions: text('allowed_regions').array().notNull().default([]),
  tzMinOffset: smallint('tz_min_offset'),
  tzMaxOffset: smallint('tz_max_offset'),
  payMin: numeric('pay_min', { precision: 12, scale: 2 }),
  payMax: numeric('pay_max', { precision: 12, scale: 2 }),
  currency: char('currency', { length: 3 }),
  payPeriod: text('pay_period'),
  paySource: text('pay_source'),
  applyUrl: text('apply_url').notNull(),
  sourceUrl: text('source_url').notNull(),
  linkStatus: text('link_status').notNull().default('unchecked'),
  linkCheckedAt: timestamp('link_checked_at', { withTimezone: true }),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  validThrough: timestamp('valid_through', { withTimezone: true }),
  status: text('status').notNull().default('ingested'),
  rejectReason: text('reject_reason'),
  riskScore: smallint('risk_score'),
  riskBand: text('risk_band'),
  riskFlags: text('risk_flags').array().notNull().default([]),
  aiVerdict: text('ai_verdict'),
  aiConfidence: numeric('ai_confidence', { precision: 3, scale: 2 }),
  autoApproved: boolean('auto_approved').notNull().default(false),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  approvedBy: text('approved_by'),
  reportCount: integer('report_count').notNull().default(0),
  searchTsv: tsvector('search_tsv'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// 6. Vetting decisions (append-only)
// ---------------------------------------------------------------------------
export const vettingRuns = pgTable('vetting_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => jobs.id, { onDelete: 'cascade' }),
  stage: text('stage').notNull(),
  model: text('model'),
  promptVersion: text('prompt_version'),
  verdict: text('verdict'),
  confidence: numeric('confidence', { precision: 3, scale: 2 }),
  riskScore: smallint('risk_score'),
  flags: text('flags').array().notNull().default([]),
  evidence: jsonb('evidence').$type<unknown[]>().notNull().default([]),
  output: jsonb('output').$type<Record<string, unknown> | null>(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reviewActions = pgTable('review_actions', {
  id: uuid('id').primaryKey().defaultRandom(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => jobs.id, { onDelete: 'cascade' }),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  reasonCode: text('reason_code'),
  note: text('note'),
  aiVerdict: text('ai_verdict'),
  aiAgreed: boolean('ai_agreed'),
  changes: jsonb('changes').$type<Record<string, unknown> | null>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 7. Referral programs
// ---------------------------------------------------------------------------
export const referralPrograms = pgTable('referral_programs', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'restrict' }),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  programKind: text('program_kind').notNull(),
  hiresFor: text('hires_for'),
  payoutText: text('payout_text').notNull(),
  whoCanRefer: text('who_can_refer'),
  geography: text('geography'),
  programUrl: text('program_url').notNull(),
  termsUrl: text('terms_url'),
  notes: text('notes'),
  membershipRequired: boolean('membership_required'),
  publicPostingAllowed: boolean('public_posting_allowed'),
  affiliateUrl: text('affiliate_url'),
  verifiedOn: date('verified_on').notNull(),
  verifiedSource: text('verified_source').notNull(),
  needsRecheck: boolean('needs_recheck').notNull().default(true),
  termsCheckedAt: date('terms_checked_at'),
  status: text('status').notNull().default('draft'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// 8. Subscribers, alerts, channels
// ---------------------------------------------------------------------------
export const subscribers = pgTable('subscribers', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  status: text('status').notNull().default('pending'),
  tokenHash: text('token_hash').notNull(),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }).notNull(),
  interests: text('interests').array().notNull().default([]),
  consentTextVersion: text('consent_text_version').notNull(),
  consentAt: timestamp('consent_at', { withTimezone: true }).notNull().defaultNow(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true }),
  providerContactId: text('provider_contact_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const digestIssues = pgTable('digest_issues', {
  id: uuid('id').primaryKey().defaultRandom(),
  weekStart: date('week_start').notNull(),
  status: text('status').notNull().default('draft'),
  subject: text('subject').notNull(),
  intro: text('intro'),
  jobIds: uuid('job_ids').array().notNull().default([]),
  approvedBy: text('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  providerBroadcastId: text('provider_broadcast_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const channelPosts = pgTable('channel_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  channel: text('channel').notNull(),
  status: text('status').notNull().default('draft'),
  body: text('body').notNull(),
  jobIds: uuid('job_ids').array().notNull().default([]),
  approvedBy: text('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  externalMessageId: text('external_message_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 9. Clicks, reports, rate limits, AI budget, queue, audit
// ---------------------------------------------------------------------------
export const clickEvents = pgTable('click_events', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'cascade' }),
  referralProgramId: uuid('referral_program_id').references(() => referralPrograms.id, {
    onDelete: 'cascade',
  }),
  kind: text('kind').notNull(),
  channel: text('channel').notNull().default('web'),
  countryCode: char('country_code', { length: 2 }),
  day: date('day').notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const jobReports = pgTable('job_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => jobs.id, { onDelete: 'cascade' }),
  reason: text('reason').notNull(),
  details: text('details'),
  reporterHash: text('reporter_hash').notNull(),
  status: text('status').notNull().default('open'),
  resolvedBy: text('resolved_by'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rateLimits = pgTable(
  'rate_limits',
  {
    bucket: text('bucket').notNull(),
    keyHash: text('key_hash').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    hits: integer('hits').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.bucket, table.keyHash, table.windowStart] })],
);

export const aiUsage = pgTable(
  'ai_usage',
  {
    day: date('day').notNull(),
    provider: text('provider').notNull(),
    calls: integer('calls').notNull().default(0),
    inputTokens: bigint('input_tokens', { mode: 'number' }).notNull().default(0),
    outputTokens: bigint('output_tokens', { mode: 'number' }).notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.day, table.provider] })],
);

export const jobQueue = pgTable('job_queue', {
  id: uuid('id').primaryKey().defaultRandom(),
  queue: text('queue').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('queued'),
  attempts: smallint('attempts').notNull().default(0),
  maxAttempts: smallint('max_attempts').notNull().default(5),
  runAfter: timestamp('run_after', { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  lockedBy: text('locked_by'),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const adminAudit = pgTable('admin_audit', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  before: jsonb('before').$type<Record<string, unknown> | null>(),
  after: jsonb('after').$type<Record<string, unknown> | null>(),
  requestId: text('request_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 11. Public views (read-only documentation of SQL views)
// ---------------------------------------------------------------------------
export const publicJobs = pgView('public_jobs', {
  id: uuid('id').notNull(),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  summary: text('summary'),
  workType: text('work_type').notNull(),
  seniority: text('seniority'),
  skills: text('skills').array().notNull(),
  hoursMin: smallint('hours_min'),
  hoursMax: smallint('hours_max'),
  locationPolicy: text('location_policy').notNull(),
  allowedCountries: text('allowed_countries').array().notNull(),
  allowedRegions: text('allowed_regions').array().notNull(),
  tzMinOffset: smallint('tz_min_offset'),
  tzMaxOffset: smallint('tz_max_offset'),
  payMin: numeric('pay_min', { precision: 12, scale: 2 }),
  payMax: numeric('pay_max', { precision: 12, scale: 2 }),
  currency: char('currency', { length: 3 }),
  payPeriod: text('pay_period'),
  paySource: text('pay_source'),
  applyUrl: text('apply_url').notNull(),
  sourceUrl: text('source_url').notNull(),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  validThrough: timestamp('valid_through', { withTimezone: true }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  riskBand: text('risk_band'),
  linkCheckedAt: timestamp('link_checked_at', { withTimezone: true }),
  searchTsv: tsvector('search_tsv'),
  companyId: uuid('company_id').notNull(),
  companySlug: text('company_slug').notNull(),
  companyName: text('company_name').notNull(),
  companyDomain: text('company_domain'),
  companyTier: text('company_tier').notNull(),
  categorySlug: text('category_slug'),
  categoryName: text('category_name'),
  sourceName: text('source_name').notNull(),
  sourceKind: text('source_kind').notNull(),
  sourceAttribution: text('source_attribution'),
}).existing();

export const publicCompanies = pgView('public_companies', {
  id: uuid('id').notNull(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  domain: text('domain'),
  websiteUrl: text('website_url'),
  careersUrl: text('careers_url'),
  hqCountry: char('hq_country', { length: 2 }),
  verificationTier: text('verification_tier').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  liveRoles: bigint('live_roles', { mode: 'number' }).notNull(),
}).existing();

export const publicReferralPrograms = pgView('public_referral_programs', {
  id: uuid('id').notNull(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  programKind: text('program_kind').notNull(),
  hiresFor: text('hires_for'),
  payoutText: text('payout_text').notNull(),
  whoCanRefer: text('who_can_refer'),
  geography: text('geography'),
  programUrl: text('program_url').notNull(),
  termsUrl: text('terms_url'),
  membershipRequired: boolean('membership_required'),
  affiliateUrl: text('affiliate_url'),
  termsCheckedAt: date('terms_checked_at'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  companySlug: text('company_slug').notNull(),
  companyName: text('company_name').notNull(),
}).existing();

export const publicCategories = pgView('public_categories', {
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  sortOrder: smallint('sort_order').notNull(),
  liveRoles: bigint('live_roles', { mode: 'number' }).notNull(),
}).existing();

export const calibrationStatus = pgView('calibration_status', {
  decisions: bigint('decisions', { mode: 'number' }).notNull(),
  agreement: numeric('agreement', { precision: 10, scale: 4 }),
  humanApprovals: bigint('human_approvals', { mode: 'number' }).notNull(),
}).existing();
