-- PostgREST 12 no longer sets request.jwt.claim.<name>; it sets one JSON value,
-- request.jwt.claims. auth.uid() read only the old form, so every write made
-- directly from the browser reached the database with no user and was rejected
-- by row-level security.
--
-- Both forms are read, so the server functions (which set the old one) keep working.

CREATE OR REPLACE FUNCTION auth.uid()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
  sub_str text;
BEGIN
  sub_str := COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  );
  IF sub_str ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN sub_str::uuid;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION auth.role()
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    'anon'
  )
$function$;
