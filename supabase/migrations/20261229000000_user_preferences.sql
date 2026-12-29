-- Per-user display preferences. First use: the interface theme (Settings > Appearance).
-- Separate from profiles (readable by everyone) and notification_prefs (readable by managers):
-- only the person themselves can read or change this row.
-- Additive and idempotent.

-- The policy below needs req_uid() (the caller's id, on both the API and the server path). No earlier migration
-- creates it, only docs/proposals/rls-role-scoping-v2.sql, so add the same function where it is missing.
DO $do$
BEGIN
  IF to_regprocedure('public.req_uid()') IS NULL THEN
    CREATE FUNCTION public.req_uid()
    RETURNS uuid LANGUAGE sql STABLE SET search_path = public, pg_temp AS $fn$
      SELECT COALESCE(
        auth.uid(),
        (SELECT x.s::uuid
           FROM (SELECT NULLIF(CASE WHEN COALESCE(current_setting('request.jwt.claims', true), '') ~ '^\s*\{'
                                    THEN current_setting('request.jwt.claims', true)::jsonb ->> 'sub' END, '') AS s) x
          WHERE x.s ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
      );
    $fn$;
    REVOKE ALL ON FUNCTION public.req_uid() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.req_uid() TO authenticated, service_role;
  END IF;
END
$do$;

CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id    uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- { mode, light, dark, custom: { base, accent } }, see src/lib/theme.ts. The app validates it when reading.
  theme      jsonb CHECK (jsonb_typeof(theme) = 'object' AND length(theme::text) < 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

-- req_uid(), not auth.uid(): the browser saves through PostgREST 12, where auth.uid() is NULL.
DROP POLICY IF EXISTS user_preferences_own ON public.user_preferences;
CREATE POLICY user_preferences_own ON public.user_preferences
  FOR ALL TO authenticated
  USING (user_id = (SELECT public.req_uid()))
  WITH CHECK (user_id = (SELECT public.req_uid()));

REVOKE ALL ON public.user_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_preferences TO authenticated;
GRANT ALL ON public.user_preferences TO service_role;

DROP TRIGGER IF EXISTS trg_user_preferences_updated ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated
BEFORE UPDATE ON public.user_preferences
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Let PostgREST see the new table without a restart.
NOTIFY pgrst, 'reload schema';
