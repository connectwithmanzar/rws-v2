-- RWS v2 · run ONCE by Manzar in the Neon SQL editor (branch main, database rws), after the migrations.
--
-- Why SQL and not the Neon "Roles" UI: roles created in the Neon console/API are made members of
-- neon_superuser (which can bypass RLS). Roles created with SQL are not, so least privilege holds.
--
-- Before running: replace each <PASTE_FROM_PASSWORD_MANAGER> with a long random password that YOU
-- generate in your password manager (60+ bits of entropy; Neon rejects weak ones). Then build each
-- connection string yourself (see SECRETS.md) and store it straight in the secret store.
-- Never paste these passwords into chat, a file, a commit, an issue or the Grok Build prompt.
-- After running, clear the SQL editor tab and its history entry.

CREATE ROLE rws_web          LOGIN PASSWORD '<PASTE_FROM_PASSWORD_MANAGER>' IN ROLE rws_public;
CREATE ROLE rws_worker_login LOGIN PASSWORD '<PASTE_FROM_PASSWORD_MANAGER>' IN ROLE rws_worker;
CREATE ROLE rws_admin_login  LOGIN PASSWORD '<PASTE_FROM_PASSWORD_MANAGER>' IN ROLE rws_admin;

ALTER ROLE rws_web          SET statement_timeout = '3s';
ALTER ROLE rws_admin_login  SET statement_timeout = '10s';
ALTER ROLE rws_worker_login SET statement_timeout = '60s';

-- Verify: expected values are in the column names.
SELECT has_table_privilege('rws_web', 'public.jobs', 'select')                       AS web_reads_jobs_false,
       has_table_privilege('rws_web', 'public.public_jobs', 'select')                AS web_reads_view_true,
       has_table_privilege('rws_worker_login', 'public.referral_programs', 'update') AS worker_edits_referrals_false,
       has_table_privilege('rws_admin_login', 'public.jobs', 'delete')               AS admin_hard_deletes_false,
       pg_has_role('rws_web', 'neon_superuser', 'member')                            AS web_is_superuser_false;
