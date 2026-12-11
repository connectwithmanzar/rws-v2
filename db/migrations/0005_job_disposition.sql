-- RWS v2 · 0005_job_disposition.sql
-- Read-only SECURITY DEFINER lookup for rws_public so /jobs/[slug] can distinguish
-- live roles (200), expired/withdrawn/rejected roles (410 Gone), and unknown/unvetted slugs (404)
-- without exposing any private tables or unvetted/pending listings.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_job_slug_disposition(p_slug text)
RETURNS TABLE(
  outcome text,
  title text,
  category_slug text,
  category_name text,
  work_type text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_slug IS NULL OR length(btrim(p_slug)) = 0 OR length(p_slug) > 140 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    CASE
      WHEN j.status = 'approved'
           AND j.link_status <> 'dead'
           AND (j.valid_through IS NULL OR j.valid_through > now())
        THEN 'live'
      WHEN j.status IN ('expired', 'withdrawn', 'rejected')
           OR (
             j.status = 'approved'
             AND (
               j.link_status = 'dead'
               OR (j.valid_through IS NOT NULL AND j.valid_through <= now())
             )
           )
        THEN 'gone'
      ELSE NULL
    END AS outcome,
    CASE
      WHEN j.status IN ('approved', 'expired', 'withdrawn', 'rejected')
        THEN j.title
      ELSE NULL
    END AS title,
    cat.slug AS category_slug,
    cat.name AS category_name,
    j.work_type
  FROM public.jobs j
  JOIN public.companies c
    ON c.id = j.company_id
   AND c.deleted_at IS NULL
   AND NOT c.blocked
  LEFT JOIN public.categories cat
    ON cat.id = j.category_id
   AND cat.deleted_at IS NULL
  WHERE j.slug = p_slug
    AND j.deleted_at IS NULL
    AND (
      j.status IN ('approved', 'expired', 'withdrawn', 'rejected')
    )
  LIMIT 1;
END
$$;

REVOKE ALL ON FUNCTION public.get_job_slug_disposition(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_job_slug_disposition(text) TO rws_public;

INSERT INTO public.schema_migrations (version)
VALUES ('0005_job_disposition')
ON CONFLICT (version) DO NOTHING;

COMMIT;
