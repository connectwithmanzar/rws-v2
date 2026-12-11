-- RWS v2 · 0001_init.sql
-- Normalized schema, triggers, soft deletes, public views, SECURITY DEFINER write functions,
-- group roles (rws_public, rws_worker, rws_admin), grants and RLS. Target: Neon Postgres 16+.
-- Apply as the database owner, once, inside a transaction. Never edit after it is applied:
-- add 0002+, 0003+ ... instead.
-- Naming: a "role" (job opening) is stored in the table `jobs` so it never gets confused with
-- Postgres roles.

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Migration ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version    text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 1. Group roles (NOLOGIN). Login roles are created by Manzar in the Neon console
--    and granted membership with db/manual/grant_login_roles.sql.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rws_public') THEN
    CREATE ROLE rws_public NOLOGIN;   -- the website (Cloudflare Worker)
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rws_worker') THEN
    CREATE ROLE rws_worker NOLOGIN;   -- GitHub Actions: ingest, vetting, link checks, digests
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rws_admin') THEN
    CREATE ROLE rws_admin NOLOGIN;    -- /admin behind Cloudflare Access only
  END IF;
END
$$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO rws_public, rws_worker, rws_admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 2. Shared trigger functions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.forbid_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END
$$;

-- ---------------------------------------------------------------------------
-- 3. Reference tables
-- ---------------------------------------------------------------------------
CREATE TABLE public.categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 60),
  name        text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  sort_order  smallint NOT NULL DEFAULT 100,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE UNIQUE INDEX categories_slug_uq ON public.categories (slug) WHERE deleted_at IS NULL;

CREATE TABLE public.companies (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name               text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  slug               text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 80),
  domain             text CHECK (domain IS NULL OR domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  website_url        text CHECK (website_url IS NULL OR website_url ~ '^https://'),
  careers_url        text CHECK (careers_url IS NULL OR careers_url ~ '^https://'),
  hq_country         char(2) CHECK (hq_country IS NULL OR hq_country ~ '^[A-Z]{2}$'),
  domain_created_at  date,
  verification_tier  text NOT NULL DEFAULT 'unverified'
                     CHECK (verification_tier IN ('A','B','C','unverified')),
  evidence           jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{kind,url,checked_at,note}]
  blocked            boolean NOT NULL DEFAULT false,
  blocked_reason     text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz,
  CHECK (NOT blocked OR blocked_reason IS NOT NULL)
);
CREATE UNIQUE INDEX companies_slug_uq   ON public.companies (slug) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX companies_domain_uq ON public.companies (domain) WHERE deleted_at IS NULL AND domain IS NOT NULL;
CREATE INDEX companies_tier_idx ON public.companies (verification_tier) WHERE deleted_at IS NULL AND NOT blocked;

CREATE TABLE public.sources (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  kind                 text NOT NULL CHECK (kind IN ('remotive_api','remoteok_api','greenhouse_board',
                                                       'lever_board','ashby_board','manual')),
  company_id           uuid REFERENCES public.companies(id) ON DELETE RESTRICT,  -- set for ATS boards
  board_token          text CHECK (board_token IS NULL OR board_token ~ '^[A-Za-z0-9._-]{1,120}$'),
  base_url             text CHECK (base_url IS NULL OR base_url ~ '^https://'),
  terms_url            text CHECK (terms_url IS NULL OR terms_url ~ '^https://'),
  terms_checked_at     date,
  terms_notes          text,
  license_mode         text NOT NULL DEFAULT 'summary_link'
                       CHECK (license_mode IN ('link_only','summary_link','manual')),
  attribution_text     text,
  trust                smallint NOT NULL DEFAULT 2 CHECK (trust BETWEEN 0 AND 5),
  allow_listed         boolean NOT NULL DEFAULT false,      -- eligible for auto-approve
  poll_hours           smallint NOT NULL DEFAULT 6 CHECK (poll_hours BETWEEN 1 AND 168),
  max_fetches_per_day  smallint CHECK (max_fetches_per_day IS NULL OR max_fetches_per_day > 0),
  min_delay_hours      smallint NOT NULL DEFAULT 0 CHECK (min_delay_hours >= 0),
  enabled              boolean NOT NULL DEFAULT true,
  last_fetched_at      timestamptz,
  last_error           text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  deleted_at           timestamptz,
  CHECK (kind NOT IN ('greenhouse_board','lever_board','ashby_board')
         OR (company_id IS NOT NULL AND board_token IS NOT NULL))
);
CREATE UNIQUE INDEX sources_name_uq  ON public.sources (lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX sources_board_uq ON public.sources (kind, board_token) WHERE deleted_at IS NULL AND board_token IS NOT NULL;
CREATE INDEX sources_due_idx ON public.sources (last_fetched_at) WHERE enabled AND deleted_at IS NULL;

CREATE TABLE public.blocklist (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text NOT NULL CHECK (kind IN ('domain','url_host','email_domain','company_name','phrase')),
  value       text NOT NULL CHECK (length(value) BETWEEN 2 AND 300),
  reason      text NOT NULL,
  created_by  text NOT NULL DEFAULT 'system',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE UNIQUE INDEX blocklist_uq ON public.blocklist (kind, lower(value)) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 4. Ingestion
-- ---------------------------------------------------------------------------
CREATE TABLE public.raw_postings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id     uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  external_id   text NOT NULL CHECK (length(external_id) <= 200),
  payload       jsonb NOT NULL,                 -- private working copy, never shown publicly
  content_hash  text NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),   -- sha256 hex
  fetched_at    timestamptz NOT NULL DEFAULT now(),
  processed_at  timestamptz,
  purge_after   timestamptz NOT NULL DEFAULT now() + interval '30 days',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX raw_postings_ext_uq ON public.raw_postings (source_id, external_id);
CREATE INDEX raw_postings_unprocessed_idx ON public.raw_postings (fetched_at) WHERE processed_at IS NULL;
CREATE INDEX raw_postings_purge_idx ON public.raw_postings (purge_after);
CREATE INDEX raw_postings_hash_idx ON public.raw_postings (content_hash);

-- ---------------------------------------------------------------------------
-- 5. Jobs (= "roles" in the product)
-- ---------------------------------------------------------------------------
CREATE TABLE public.jobs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  source_id          uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  raw_posting_id     uuid REFERENCES public.raw_postings(id) ON DELETE SET NULL,
  category_id        uuid REFERENCES public.categories(id) ON DELETE RESTRICT,
  external_id        text CHECK (external_id IS NULL OR length(external_id) <= 200),
  title              text NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  slug               text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 140),
  summary            text CHECK (summary IS NULL OR length(summary) <= 600),  -- OUR words, ~55 max
  work_type          text NOT NULL CHECK (work_type IN ('full_time','part_time','freelance','ai_training')),
  seniority          text CHECK (seniority IS NULL OR seniority IN ('entry','mid','senior','lead','any')),
  skills             text[] NOT NULL DEFAULT '{}',
  hours_min          smallint CHECK (hours_min IS NULL OR hours_min BETWEEN 0 AND 80),
  hours_max          smallint CHECK (hours_max IS NULL OR hours_max BETWEEN 0 AND 80),
  location_policy    text NOT NULL DEFAULT 'unknown'
                     CHECK (location_policy IN ('anywhere','countries','regions','timezones','unknown')),
  allowed_countries  text[] NOT NULL DEFAULT '{}',   -- ISO 3166-1 alpha-2, upper case
  allowed_regions    text[] NOT NULL DEFAULT '{}',   -- e.g. EMEA, APAC, LATAM, NA
  tz_min_offset      smallint CHECK (tz_min_offset IS NULL OR tz_min_offset BETWEEN -720 AND 840), -- minutes
  tz_max_offset      smallint CHECK (tz_max_offset IS NULL OR tz_max_offset BETWEEN -720 AND 840),
  pay_min            numeric(12,2) CHECK (pay_min IS NULL OR pay_min >= 0),
  pay_max            numeric(12,2) CHECK (pay_max IS NULL OR pay_max >= 0),
  currency           char(3) CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  pay_period         text CHECK (pay_period IS NULL OR pay_period IN ('hour','task','day','week','month','year','project')),
  pay_source         text CHECK (pay_source IS NULL OR pay_source IN ('posting','source_api','employer','manual')),
  apply_url          text NOT NULL CHECK (apply_url ~ '^https://' AND length(apply_url) <= 2000),
  source_url         text NOT NULL CHECK (source_url ~ '^https://' AND length(source_url) <= 2000),
  link_status        text NOT NULL DEFAULT 'unchecked' CHECK (link_status IN ('unchecked','live','redirect','dead')),
  link_checked_at    timestamptz,
  posted_at          timestamptz,
  valid_through      timestamptz,
  status             text NOT NULL DEFAULT 'ingested'
                     CHECK (status IN ('ingested','vetting','review','approved','rejected',
                                       'under_review','expired','withdrawn')),
  reject_reason      text CHECK (reject_reason IS NULL OR reject_reason IN (
                       'asks_money','unverifiable_company','messaging_app_apply','shortener_or_unrelated_url',
                       'id_or_bank_before_offer','guaranteed_income_or_mlm','blocklisted','dead_link',
                       'pay_missing','duplicate','expired','not_remote','low_quality','other')),
  risk_score         smallint CHECK (risk_score IS NULL OR risk_score BETWEEN 0 AND 100),
  risk_band          text CHECK (risk_band IS NULL OR risk_band IN ('low','medium','high')),
  risk_flags         text[] NOT NULL DEFAULT '{}',
  ai_verdict         text CHECK (ai_verdict IS NULL OR ai_verdict IN ('legit','uncertain','suspicious')),
  ai_confidence      numeric(3,2) CHECK (ai_confidence IS NULL OR ai_confidence BETWEEN 0 AND 1),
  auto_approved      boolean NOT NULL DEFAULT false,
  approved_at        timestamptz,
  approved_by        text,
  report_count       integer NOT NULL DEFAULT 0 CHECK (report_count >= 0),
  search_tsv         tsvector,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz,
  CHECK (pay_max IS NULL OR pay_min IS NULL OR pay_max >= pay_min),
  CHECK (hours_max IS NULL OR hours_min IS NULL OR hours_max >= hours_min),
  CHECK ((pay_min IS NULL AND pay_max IS NULL) OR (currency IS NOT NULL AND pay_period IS NOT NULL)),
  -- Locked decision: pay is required on every non-full-time role before it can go live.
  CHECK (status <> 'approved' OR work_type = 'full_time' OR pay_min IS NOT NULL OR pay_max IS NOT NULL),
  -- Something we wrote must exist before a role can go live.
  CHECK (status <> 'approved' OR summary IS NOT NULL),
  CHECK (status <> 'rejected' OR reject_reason IS NOT NULL),
  CHECK (location_policy <> 'countries' OR cardinality(allowed_countries) > 0)
);
CREATE UNIQUE INDEX jobs_slug_uq ON public.jobs (slug) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX jobs_source_ext_uq ON public.jobs (source_id, external_id) WHERE external_id IS NOT NULL;
-- Public search: filter columns on live rows only.
CREATE INDEX jobs_live_type_cat_idx ON public.jobs (work_type, category_id, posted_at DESC)
  WHERE status = 'approved' AND deleted_at IS NULL;
CREATE INDEX jobs_live_posted_idx ON public.jobs (posted_at DESC)
  WHERE status = 'approved' AND deleted_at IS NULL;
CREATE INDEX jobs_live_pay_idx ON public.jobs (pay_period, pay_min)
  WHERE status = 'approved' AND deleted_at IS NULL;
CREATE INDEX jobs_countries_gin ON public.jobs USING gin (allowed_countries);
CREATE INDEX jobs_skills_gin ON public.jobs USING gin (skills);
CREATE INDEX jobs_tsv_gin ON public.jobs USING gin (search_tsv);
-- Admin queue and workers.
CREATE INDEX jobs_status_created_idx ON public.jobs (status, created_at) WHERE deleted_at IS NULL;
CREATE INDEX jobs_review_idx ON public.jobs (risk_score DESC, created_at) WHERE status = 'review' AND deleted_at IS NULL;
CREATE INDEX jobs_company_idx ON public.jobs (company_id);
CREATE INDEX jobs_category_idx ON public.jobs (category_id);
CREATE INDEX jobs_link_check_idx ON public.jobs (link_checked_at NULLS FIRST) WHERE status = 'approved' AND deleted_at IS NULL;
CREATE INDEX jobs_raw_posting_idx ON public.jobs (raw_posting_id);

CREATE OR REPLACE FUNCTION public.jobs_refresh_tsv() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  company_name text;
BEGIN
  SELECT c.name INTO company_name FROM public.companies c WHERE c.id = NEW.company_id;
  NEW.search_tsv :=
      setweight(to_tsvector('simple'::regconfig, coalesce(NEW.title, '')), 'A')
   || setweight(to_tsvector('simple'::regconfig, coalesce(company_name, '')), 'A')
   || setweight(to_tsvector('simple'::regconfig, array_to_string(NEW.skills, ' ')), 'B')
   || setweight(to_tsvector('simple'::regconfig, coalesce(NEW.summary, '')), 'C');
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------
-- 6. Vetting decisions (append-only)
-- ---------------------------------------------------------------------------
CREATE TABLE public.vetting_runs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id          uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  stage           text NOT NULL CHECK (stage IN ('rules','ai','link_check')),
  model           text,
  prompt_version  text,
  verdict         text CHECK (verdict IS NULL OR verdict IN ('legit','uncertain','suspicious','pass','hard_reject')),
  confidence      numeric(3,2) CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  risk_score      smallint CHECK (risk_score IS NULL OR risk_score BETWEEN 0 AND 100),
  flags           text[] NOT NULL DEFAULT '{}',
  evidence        jsonb NOT NULL DEFAULT '[]'::jsonb,
  output          jsonb,
  input_tokens    integer CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens   integer CHECK (output_tokens IS NULL OR output_tokens >= 0),
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vetting_runs_job_idx ON public.vetting_runs (job_id, created_at DESC);
CREATE TRIGGER vetting_runs_append_only BEFORE UPDATE OR DELETE ON public.vetting_runs
  FOR EACH ROW EXECUTE FUNCTION public.forbid_mutation();

CREATE TABLE public.review_actions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id         uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  actor          text NOT NULL CHECK (length(actor) BETWEEN 3 AND 320),  -- Access email or 'system'
  action         text NOT NULL CHECK (action IN ('approve','edit','reject','rescue','auto_approve','auto_reject',
                                                 'spot_check_ok','spot_check_fail','unpublish','republish','expire')),
  reason_code    text,
  note           text CHECK (note IS NULL OR length(note) <= 2000),
  ai_verdict     text,
  ai_agreed      boolean,           -- did the human agree with the AI? feeds the calibration gate
  changes        jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX review_actions_job_idx ON public.review_actions (job_id, created_at DESC);
CREATE INDEX review_actions_calibration_idx ON public.review_actions (created_at DESC) WHERE ai_agreed IS NOT NULL;
CREATE TRIGGER review_actions_append_only BEFORE UPDATE OR DELETE ON public.review_actions
  FOR EACH ROW EXECUTE FUNCTION public.forbid_mutation();

-- ---------------------------------------------------------------------------
-- 7. Referral programs
-- ---------------------------------------------------------------------------
CREATE TABLE public.referral_programs (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id              uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  slug                    text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 100),
  name                    text NOT NULL CHECK (length(name) BETWEEN 2 AND 200),
  program_kind            text NOT NULL CHECK (program_kind IN ('worker','client','recruiter')),
  hires_for               text,
  payout_text             text NOT NULL,         -- verbatim/near-verbatim from the company's own page
  who_can_refer           text,
  geography               text,
  program_url             text NOT NULL CHECK (program_url ~ '^https://'),
  terms_url               text CHECK (terms_url IS NULL OR terms_url ~ '^https://'),
  notes                   text,
  membership_required     boolean,               -- null = unknown
  public_posting_allowed  boolean,               -- null = not yet confirmed
  affiliate_url           text CHECK (affiliate_url IS NULL OR affiliate_url ~ '^https://'),  -- Manzar's own link, once he joins
  verified_on             date NOT NULL,
  verified_source         text NOT NULL,
  needs_recheck           boolean NOT NULL DEFAULT true,
  terms_checked_at        date,
  status                  text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  deleted_at              timestamptz,
  -- Nothing goes public while it still needs a recheck or posting is not confirmed allowed.
  CHECK (status <> 'published' OR (NOT needs_recheck AND public_posting_allowed IS TRUE AND terms_checked_at IS NOT NULL))
);
CREATE UNIQUE INDEX referral_programs_slug_uq ON public.referral_programs (slug) WHERE deleted_at IS NULL;
CREATE INDEX referral_programs_status_idx ON public.referral_programs (status, program_kind) WHERE deleted_at IS NULL;
CREATE INDEX referral_programs_company_idx ON public.referral_programs (company_id);
CREATE INDEX referral_programs_recheck_idx ON public.referral_programs (verified_on) WHERE needs_recheck AND deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 8. Subscribers, alerts, channels
-- ---------------------------------------------------------------------------
CREATE TABLE public.subscribers (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                 text NOT NULL CHECK (length(email) <= 254 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status                text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','unsubscribed')),
  token_hash            text NOT NULL CHECK (token_hash ~ '^[a-f0-9]{64}$'),  -- sha256 of the emailed token
  token_expires_at      timestamptz NOT NULL DEFAULT now() + interval '48 hours',
  interests             text[] NOT NULL DEFAULT '{}',
  consent_text_version  text NOT NULL,
  consent_at            timestamptz NOT NULL DEFAULT now(),
  confirmed_at          timestamptz,
  unsubscribed_at       timestamptz,
  provider_contact_id   text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  deleted_at            timestamptz
);
CREATE UNIQUE INDEX subscribers_email_uq ON public.subscribers (lower(email)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX subscribers_token_uq ON public.subscribers (token_hash);
CREATE INDEX subscribers_status_idx ON public.subscribers (status) WHERE deleted_at IS NULL;
CREATE INDEX subscribers_unsub_purge_idx ON public.subscribers (unsubscribed_at) WHERE status = 'unsubscribed';

CREATE TABLE public.digest_issues (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start              date NOT NULL,
  status                  text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','sent','cancelled')),
  subject                 text NOT NULL CHECK (length(subject) BETWEEN 3 AND 150),
  intro                   text,
  job_ids                 uuid[] NOT NULL DEFAULT '{}',
  approved_by             text,
  approved_at             timestamptz,
  sent_at                 timestamptz,
  provider_broadcast_id   text,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CHECK (status NOT IN ('approved','sent') OR approved_by IS NOT NULL)
);
CREATE UNIQUE INDEX digest_issues_week_uq ON public.digest_issues (week_start) WHERE status <> 'cancelled';

CREATE TABLE public.channel_posts (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel               text NOT NULL CHECK (channel IN ('telegram','whatsapp')),
  status                text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','posted','copied','cancelled')),
  body                  text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  job_ids               uuid[] NOT NULL DEFAULT '{}',
  approved_by           text,
  approved_at           timestamptz,
  posted_at             timestamptz,
  external_message_id   text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CHECK (status NOT IN ('approved','posted') OR approved_by IS NOT NULL)
);
CREATE INDEX channel_posts_status_idx ON public.channel_posts (channel, status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 9. Clicks, reports, rate limits, AI budget, queue, audit
-- ---------------------------------------------------------------------------
CREATE TABLE public.click_events (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id                uuid REFERENCES public.jobs(id) ON DELETE CASCADE,
  referral_program_id   uuid REFERENCES public.referral_programs(id) ON DELETE CASCADE,
  kind                  text NOT NULL CHECK (kind IN ('apply_out','referral_out')),
  channel               text NOT NULL DEFAULT 'web' CHECK (channel IN ('web','email','telegram','whatsapp','direct','other')),
  country_code          char(2) CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  day                   date NOT NULL DEFAULT current_date,
  created_at            timestamptz NOT NULL DEFAULT now(),
  -- No IP address, user agent or cookie id is ever stored. Purged after 90 days.
  CHECK ((kind = 'apply_out' AND job_id IS NOT NULL) OR (kind = 'referral_out' AND referral_program_id IS NOT NULL))
);
CREATE INDEX click_events_job_day_idx ON public.click_events (job_id, day);
CREATE INDEX click_events_ref_day_idx ON public.click_events (referral_program_id, day);
CREATE INDEX click_events_day_idx ON public.click_events (day);

CREATE TABLE public.job_reports (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id          uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  reason          text NOT NULL CHECK (reason IN ('scam','asks_money','expired','wrong_pay','not_remote','other')),
  details         text CHECK (details IS NULL OR length(details) <= 1000),
  reporter_hash   text NOT NULL CHECK (reporter_hash ~ '^[a-f0-9]{64}$'),  -- HMAC(day-salt, ip); raw IP never stored
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  resolved_by     text,
  resolved_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX job_reports_once_uq ON public.job_reports (job_id, reporter_hash);
CREATE INDEX job_reports_open_idx ON public.job_reports (created_at) WHERE status = 'open';

CREATE TABLE public.rate_limits (
  bucket        text NOT NULL CHECK (bucket IN ('subscribe','confirm','unsubscribe','report','click','admin','match')),
  key_hash      text NOT NULL CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  window_start  timestamptz NOT NULL,
  hits          integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, key_hash, window_start)
);
CREATE INDEX rate_limits_window_idx ON public.rate_limits (window_start);

CREATE TABLE public.ai_usage (
  day            date NOT NULL,
  provider       text NOT NULL,
  calls          integer NOT NULL DEFAULT 0,
  input_tokens   bigint NOT NULL DEFAULT 0,
  output_tokens  bigint NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, provider)
);

CREATE TABLE public.job_queue (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue             text NOT NULL CHECK (queue IN ('ingest','normalise','vet','link_check','digest','channel','purge','backup')),
  idempotency_key   text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 200),
  payload           jsonb NOT NULL DEFAULT '{}'::jsonb,
  status            text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed','dead')),
  attempts          smallint NOT NULL DEFAULT 0,
  max_attempts      smallint NOT NULL DEFAULT 5,
  run_after         timestamptz NOT NULL DEFAULT now(),
  locked_at         timestamptz,
  locked_by         text,
  last_error        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX job_queue_idem_uq ON public.job_queue (idempotency_key);
CREATE INDEX job_queue_ready_idx ON public.job_queue (queue, run_after) WHERE status = 'queued';
CREATE INDEX job_queue_dead_idx ON public.job_queue (queue, updated_at DESC) WHERE status = 'dead';

CREATE TABLE public.admin_audit (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor        text NOT NULL CHECK (length(actor) BETWEEN 3 AND 320),
  action       text NOT NULL CHECK (length(action) BETWEEN 3 AND 80),
  entity_type  text NOT NULL,
  entity_id    text,
  before       jsonb,
  after        jsonb,
  request_id   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_entity_idx ON public.admin_audit (entity_type, entity_id, created_at DESC);
CREATE INDEX admin_audit_created_idx ON public.admin_audit (created_at DESC);
CREATE TRIGGER admin_audit_append_only BEFORE UPDATE OR DELETE ON public.admin_audit
  FOR EACH ROW EXECUTE FUNCTION public.forbid_mutation();

-- ---------------------------------------------------------------------------
-- 10. updated_at + search triggers
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['categories','companies','sources','blocklist','raw_postings','jobs',
                           'referral_programs','subscribers','digest_issues','channel_posts',
                           'job_reports','job_queue','ai_usage']
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
                   t || '_set_updated_at', t);
  END LOOP;
END
$$;

CREATE TRIGGER jobs_refresh_tsv BEFORE INSERT OR UPDATE OF title, summary, skills, company_id ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.jobs_refresh_tsv();

-- ---------------------------------------------------------------------------
-- 11. Public views (the ONLY things rws_public can read)
-- ---------------------------------------------------------------------------
CREATE VIEW public.public_jobs WITH (security_barrier = true) AS
SELECT j.id, j.slug, j.title, j.summary, j.work_type, j.seniority, j.skills,
       j.hours_min, j.hours_max, j.location_policy, j.allowed_countries, j.allowed_regions,
       j.tz_min_offset, j.tz_max_offset,
       j.pay_min, j.pay_max, j.currency, j.pay_period, j.pay_source,
       j.apply_url, j.source_url, j.posted_at, j.valid_through, j.approved_at, j.updated_at,
       j.risk_band, j.link_checked_at, j.search_tsv,
       c.id AS company_id, c.slug AS company_slug, c.name AS company_name, c.domain AS company_domain,
       c.verification_tier AS company_tier,
       cat.slug AS category_slug, cat.name AS category_name,
       s.name AS source_name, s.kind AS source_kind, s.attribution_text AS source_attribution
FROM public.jobs j
JOIN public.companies c ON c.id = j.company_id AND c.deleted_at IS NULL AND NOT c.blocked
JOIN public.sources s ON s.id = j.source_id AND s.deleted_at IS NULL
LEFT JOIN public.categories cat ON cat.id = j.category_id AND cat.deleted_at IS NULL
WHERE j.status = 'approved'
  AND j.deleted_at IS NULL
  AND j.link_status <> 'dead'
  AND (j.valid_through IS NULL OR j.valid_through > now());

CREATE VIEW public.public_companies WITH (security_barrier = true) AS
SELECT c.id, c.slug, c.name, c.domain, c.website_url, c.careers_url, c.hq_country, c.verification_tier,
       c.updated_at,
       (SELECT count(*) FROM public.public_jobs pj WHERE pj.company_id = c.id) AS live_roles
FROM public.companies c
WHERE c.deleted_at IS NULL AND NOT c.blocked;

CREATE VIEW public.public_referral_programs WITH (security_barrier = true) AS
SELECT r.id, r.slug, r.name, r.program_kind, r.hires_for, r.payout_text, r.who_can_refer, r.geography,
       r.program_url, r.terms_url, r.membership_required, r.affiliate_url, r.terms_checked_at, r.updated_at,
       c.slug AS company_slug, c.name AS company_name
FROM public.referral_programs r
JOIN public.companies c ON c.id = r.company_id AND c.deleted_at IS NULL AND NOT c.blocked
WHERE r.status = 'published' AND r.deleted_at IS NULL;

CREATE VIEW public.public_categories WITH (security_barrier = true) AS
SELECT cat.slug, cat.name, cat.sort_order,
       (SELECT count(*) FROM public.public_jobs pj WHERE pj.category_slug = cat.slug) AS live_roles
FROM public.categories cat
WHERE cat.deleted_at IS NULL;

-- Calibration gate: auto-approve may be enabled only when this shows >= 50 decisions and >= 0.95.
CREATE VIEW public.calibration_status AS
SELECT count(*) FILTER (WHERE ai_agreed IS NOT NULL)                         AS decisions,
       round(avg(CASE WHEN ai_agreed THEN 1.0 ELSE 0.0 END)
             FILTER (WHERE ai_agreed IS NOT NULL), 4)                         AS agreement,
       count(*) FILTER (WHERE action = 'approve')                             AS human_approvals
FROM public.review_actions
WHERE actor <> 'system';

-- ---------------------------------------------------------------------------
-- 12. SECURITY DEFINER write functions for the public website
--     Every one: fixed search_path, validated inputs, generic errors, EXECUTE revoked from PUBLIC.
-- ---------------------------------------------------------------------------

-- Rate limit: returns true if the call is allowed. key_hash = HMAC(secret, ip|route) computed in the Worker.
CREATE OR REPLACE FUNCTION public.rate_limit_hit(p_bucket text, p_key_hash text, p_window_seconds integer, p_max integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  w timestamptz;
  n integer;
BEGIN
  IF p_bucket IS NULL OR p_key_hash IS NULL OR p_key_hash !~ '^[a-f0-9]{64}$'
     OR p_window_seconds IS NULL OR p_max IS NULL
     OR p_window_seconds NOT BETWEEN 10 AND 86400 OR p_max NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = '22023';
  END IF;
  w := to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);
  INSERT INTO public.rate_limits AS rl (bucket, key_hash, window_start, hits)
  VALUES (p_bucket, p_key_hash, w, 1)
  ON CONFLICT (bucket, key_hash, window_start) DO UPDATE SET hits = rl.hits + 1
  RETURNING hits INTO n;
  RETURN n <= p_max;
END
$$;

-- Subscribe (double opt-in step 1). The Worker generates the token, emails it, and passes only its sha256.
-- Always returns 'ok' so the response never reveals whether an address already exists.
CREATE OR REPLACE FUNCTION public.subscribe(p_email text, p_interests text[], p_consent_version text, p_token_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  e text := lower(btrim(p_email));
BEGIN
  IF e IS NULL OR p_token_hash IS NULL OR length(e) > 254 OR e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     OR p_token_hash !~ '^[a-f0-9]{64}$'
     OR p_consent_version IS NULL OR length(p_consent_version) > 40
     OR coalesce(cardinality(p_interests), 0) > 20 THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.subscribers AS s (email, token_hash, interests, consent_text_version)
  VALUES (e, p_token_hash, coalesce(p_interests, '{}'), p_consent_version)
  ON CONFLICT (lower(email)) WHERE deleted_at IS NULL DO UPDATE
    SET token_hash = EXCLUDED.token_hash,
        token_expires_at = now() + interval '48 hours',
        interests = EXCLUDED.interests,
        consent_text_version = EXCLUDED.consent_text_version,
        consent_at = now(),
        status = CASE WHEN s.status = 'confirmed' THEN 'confirmed' ELSE 'pending' END;
  RETURN 'ok';
END
$$;

CREATE OR REPLACE FUNCTION public.confirm_subscription(p_token_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  UPDATE public.subscribers
     SET status = 'confirmed', confirmed_at = now(), unsubscribed_at = NULL
   WHERE token_hash = p_token_hash AND deleted_at IS NULL
     AND status = 'pending' AND token_expires_at > now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END
$$;

-- One-click unsubscribe. The unsubscribe token is the same hash kept on the row (rotated on resubscribe).
CREATE OR REPLACE FUNCTION public.unsubscribe(p_token_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  UPDATE public.subscribers
     SET status = 'unsubscribed', unsubscribed_at = now()
   WHERE token_hash = p_token_hash AND deleted_at IS NULL AND status <> 'unsubscribed';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END
$$;

-- Report a job. Two distinct open reports pull it from public view until Manzar reviews it.
CREATE OR REPLACE FUNCTION public.report_job(p_job_id uuid, p_reason text, p_details text, p_reporter_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE open_reports integer;
BEGIN
  IF p_job_id IS NULL OR p_reason IS NULL OR p_reporter_hash IS NULL
     OR p_reason NOT IN ('scam','asks_money','expired','wrong_pay','not_remote','other')
     OR p_reporter_hash !~ '^[a-f0-9]{64}$'
     OR (p_details IS NOT NULL AND length(p_details) > 1000) THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.jobs WHERE id = p_job_id AND status = 'approved' AND deleted_at IS NULL) THEN
    RETURN 'ok';  -- do not reveal anything about non-public rows
  END IF;
  INSERT INTO public.job_reports (job_id, reason, details, reporter_hash)
  VALUES (p_job_id, p_reason, nullif(btrim(p_details), ''), p_reporter_hash)
  ON CONFLICT (job_id, reporter_hash) DO NOTHING;
  SELECT count(*) INTO open_reports FROM public.job_reports WHERE job_id = p_job_id AND status = 'open';
  UPDATE public.jobs SET report_count = open_reports WHERE id = p_job_id;
  IF open_reports >= 2 THEN
    UPDATE public.jobs SET status = 'under_review' WHERE id = p_job_id AND status = 'approved';
    INSERT INTO public.review_actions (job_id, actor, action, reason_code, note)
    VALUES (p_job_id, 'system', 'unpublish', 'reports', 'Auto-unpublished after 2 open reports');
    INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, after)
    VALUES ('system', 'auto_unpublish', 'job', p_job_id::text, jsonb_build_object('open_reports', open_reports));
  END IF;
  RETURN 'ok';
END
$$;

-- Log an apply-out or referral-out click. Accepts IDs only, never a URL. Returns the target URL
-- so the Worker can 302 to it; returns NULL if the target is not public.
CREATE OR REPLACE FUNCTION public.log_click(p_kind text, p_target_id uuid, p_channel text, p_country text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target text;
  ch text := CASE WHEN p_channel IN ('web','email','telegram','whatsapp','direct') THEN p_channel ELSE 'other' END;
  cc text := CASE WHEN p_country ~ '^[A-Z]{2}$' THEN p_country ELSE NULL END;
BEGIN
  IF p_kind = 'apply_out' THEN
    SELECT apply_url INTO target FROM public.public_jobs WHERE id = p_target_id;
    IF target IS NULL THEN RETURN NULL; END IF;
    INSERT INTO public.click_events (job_id, kind, channel, country_code) VALUES (p_target_id, 'apply_out', ch, cc);
  ELSIF p_kind = 'referral_out' THEN
    SELECT coalesce(affiliate_url, program_url) INTO target FROM public.public_referral_programs WHERE id = p_target_id;
    IF target IS NULL THEN RETURN NULL; END IF;
    INSERT INTO public.click_events (referral_program_id, kind, channel, country_code) VALUES (p_target_id, 'referral_out', ch, cc);
  ELSE
    RAISE EXCEPTION 'invalid' USING ERRCODE = '22023';
  END IF;
  RETURN target;
END
$$;

-- Worker helper: claim the next queued task (FOR UPDATE SKIP LOCKED).
CREATE OR REPLACE FUNCTION public.claim_task(p_queue text, p_worker text)
RETURNS SETOF public.job_queue LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RETURN QUERY
  UPDATE public.job_queue q
     SET status = 'running', locked_at = now(), locked_by = p_worker, attempts = q.attempts + 1
   WHERE q.id = (SELECT id FROM public.job_queue
                  WHERE queue = p_queue AND status = 'queued' AND run_after <= now()
                  ORDER BY run_after
                  FOR UPDATE SKIP LOCKED
                  LIMIT 1)
  RETURNING q.*;
END
$$;

-- Worker helper: mark a task failed with backoff, or dead after max_attempts.
CREATE OR REPLACE FUNCTION public.fail_task(p_id uuid, p_error text)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.job_queue
     SET status = CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'queued' END,
         run_after = now() + make_interval(secs => least(3600, 30 * power(2, attempts)::int)),
         last_error = left(p_error, 2000), locked_at = NULL, locked_by = NULL
   WHERE id = p_id;
END
$$;

-- Worker helper: atomically count an AI call against the daily budget. Returns false at the cap.
CREATE OR REPLACE FUNCTION public.ai_budget_take(p_provider text, p_daily_cap integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  INSERT INTO public.ai_usage AS u (day, provider, calls) VALUES (current_date, p_provider, 1)
  ON CONFLICT (day, provider) DO UPDATE SET calls = u.calls + 1
  WHERE u.calls < p_daily_cap
  RETURNING calls INTO n;
  RETURN n IS NOT NULL;
END
$$;

-- ---------------------------------------------------------------------------
-- 13. Grants (least privilege)
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

-- Website: views + definer functions only. No table access at all.
GRANT SELECT ON public.public_jobs, public.public_companies, public.public_referral_programs,
                public.public_categories TO rws_public;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, text, integer, integer),
                          public.subscribe(text, text[], text, text),
                          public.confirm_subscription(text),
                          public.unsubscribe(text),
                          public.report_job(uuid, text, text, text),
                          public.log_click(text, uuid, text, text) TO rws_public;

-- Worker: ingest, vet, link-check, digest, purge. No deletes except on purgeable tables.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO rws_worker;
GRANT INSERT, UPDATE ON public.companies, public.sources, public.raw_postings, public.jobs,
                        public.job_queue, public.ai_usage, public.digest_issues, public.channel_posts,
                        public.blocklist, public.categories TO rws_worker;
GRANT INSERT ON public.vetting_runs, public.review_actions, public.admin_audit TO rws_worker;
GRANT UPDATE (provider_contact_id) ON public.subscribers TO rws_worker;
GRANT DELETE ON public.raw_postings, public.click_events, public.rate_limits, public.job_queue,
                public.subscribers TO rws_worker;
GRANT EXECUTE ON FUNCTION public.claim_task(text, text), public.fail_task(uuid, text),
                          public.ai_budget_take(text, integer) TO rws_worker;

-- Admin: read everything, write through the app (soft delete only, audit append-only).
GRANT SELECT ON ALL TABLES IN SCHEMA public TO rws_admin;
GRANT INSERT, UPDATE ON public.companies, public.sources, public.jobs, public.referral_programs,
                        public.categories, public.blocklist, public.digest_issues, public.channel_posts,
                        public.job_reports, public.job_queue TO rws_admin;
GRANT UPDATE (status, unsubscribed_at, deleted_at) ON public.subscribers TO rws_admin;
GRANT INSERT ON public.review_actions, public.admin_audit TO rws_admin;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, text, integer, integer) TO rws_admin;

-- ---------------------------------------------------------------------------
-- 14. Row-Level Security: on for every table, deny by default.
--     The table owner (migrations, SECURITY DEFINER functions, views) bypasses RLS.
--     rws_public has no table grants, so it gets no policies.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['categories','companies','sources','blocklist','raw_postings','jobs',
                           'vetting_runs','review_actions','referral_programs','subscribers',
                           'digest_issues','channel_posts','click_events','job_reports','rate_limits',
                           'ai_usage','job_queue','admin_audit','schema_migrations']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END
$$;

-- Operational tables: worker and admin see all rows (column/verb limits come from grants above).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['categories','companies','sources','blocklist','raw_postings','jobs',
                           'vetting_runs','review_actions','referral_programs','digest_issues',
                           'channel_posts','click_events','job_reports','rate_limits','ai_usage',
                           'job_queue','admin_audit','schema_migrations']
  LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO rws_worker, rws_admin USING (true) WITH CHECK (true)',
                   t || '_staff_all', t);
  END LOOP;
END
$$;

-- Subscribers: the worker sees confirmed, live rows only (to sync the digest audience), and may
-- delete only addresses unsubscribed 30+ days ago. Admin sees all.
CREATE POLICY subscribers_worker_read ON public.subscribers FOR SELECT TO rws_worker
  USING ((status = 'confirmed' AND deleted_at IS NULL)
         OR (status = 'unsubscribed' AND unsubscribed_at < now() - interval '30 days'));
CREATE POLICY subscribers_worker_update ON public.subscribers FOR UPDATE TO rws_worker
  USING (status = 'confirmed' AND deleted_at IS NULL) WITH CHECK (status = 'confirmed');
CREATE POLICY subscribers_worker_purge ON public.subscribers FOR DELETE TO rws_worker
  USING (status = 'unsubscribed' AND unsubscribed_at < now() - interval '30 days');
CREATE POLICY subscribers_admin_all ON public.subscribers FOR ALL TO rws_admin USING (true) WITH CHECK (true);

-- Note: rws_worker has no INSERT/UPDATE on referral_programs, so AI or jobs can never edit referral terms.

INSERT INTO public.schema_migrations (version) VALUES ('0001_init');

COMMIT;
