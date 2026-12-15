-- RWS v2 · 0002_seed_reference.sql
-- Categories and the three non-ATS sources. Source terms come from BLUEPRINT.md §10 (checked 11 Dec 2026).
-- Greenhouse/Lever/Ashby boards are added per hand-picked company from /admin (each needs a company row).
-- No source is allow-listed for auto-approve until the calibration gate passes.
BEGIN;

INSERT INTO public.categories (slug, name, sort_order) VALUES
  ('software-engineering', 'Software engineering', 10),
  ('ai-training-data',     'AI training and data work', 20),
  ('data-analytics',       'Data and analytics', 30),
  ('design',               'Design', 40),
  ('product',              'Product', 50),
  ('marketing',            'Marketing', 60),
  ('sales',                'Sales and business development', 70),
  ('customer-support',     'Customer support', 80),
  ('writing-content',      'Writing and content', 90),
  ('operations-admin',     'Operations and admin', 100),
  ('finance-legal',        'Finance and legal', 110),
  ('research-participant', 'Paid research studies', 120),
  ('other',                'Other', 999);

INSERT INTO public.sources (name, kind, base_url, terms_checked_at, terms_notes, license_mode,
                            attribution_text, trust, allow_listed, poll_hours, max_fetches_per_day, min_delay_hours)
VALUES
  ('Remotive', 'remotive_api', 'https://remotive.com/api/remote-jobs', DATE '2026-12-11',
   'Link to the Remotive job URL and name Remotive; 24 h delay; max 4 fetches a day; never pass to Google Jobs; never gate listings behind signup. RECHECK terms before launch.',
   'link_only', 'Found on Remotive', 3, false, 6, 4, 24),
  ('Remote OK', 'remoteok_api', 'https://remoteok.com/api', DATE '2026-12-11',
   'Followed link back to the Remote OK URL plus a visible mention; no logo. RECHECK terms before launch.',
   'summary_link', 'Found on Remote OK', 2, false, 6, NULL, 0),
  ('Manual add', 'manual', NULL, DATE '2026-12-11',
   'Added by Manzar from the employer''s own page; source URL recorded on every role.',
   'manual', NULL, 3, false, 168, NULL, 0);

INSERT INTO public.blocklist (kind, value, reason) VALUES
  ('url_host', 'bit.ly',      'URL shortener apply link (hard reject)'),
  ('url_host', 'tinyurl.com', 'URL shortener apply link (hard reject)'),
  ('url_host', 't.me',        'Telegram-only apply link (hard reject)'),
  ('url_host', 'wa.me',       'WhatsApp-only apply link (hard reject)'),
  ('url_host', 'chat.whatsapp.com', 'WhatsApp-only apply link (hard reject)');

INSERT INTO public.schema_migrations (version) VALUES ('0002_seed_reference');
COMMIT;
