-- In-app authentication (replaces Keycloak).
--
-- These tables live in `auth`, NOT `public`: PostgREST exposes every table in `public`. Only the app
-- server (DATABASE_URL) reads them. auth.users stays the identity table all foreign keys point to;
-- a person can sign in only if they also have an auth.credentials row.
-- Additive and idempotent: Keycloak keeps working next to it until cutover.

CREATE TABLE IF NOT EXISTS auth.credentials (
  user_id             uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Login name. Always stored trimmed and lower-case, so lookups are exact and unique.
  email               text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  -- pbkdf2-sha512$<iterations>$<salt b64>$<hash b64>. NULL = invited, no password chosen yet.
  password_hash       text,
  email_verified_at   timestamptz,
  password_changed_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- One row per signed-in browser/device. Deleting the row signs that device out.
CREATE TABLE IF NOT EXISTS auth.sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.credentials(user_id) ON DELETE CASCADE,
  token_hash   bytea NOT NULL UNIQUE, -- SHA-256 of the cookie value; the value itself is never stored
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  user_agent   text,
  ip           text
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON auth.sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON auth.sessions (expires_at);

-- Single-use links: password reset and invite.
CREATE TABLE IF NOT EXISTS auth.one_time_tokens (
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.credentials(user_id) ON DELETE CASCADE,
  purpose    text NOT NULL CHECK (purpose IN ('reset', 'invite')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX IF NOT EXISTS one_time_tokens_user_id_idx ON auth.one_time_tokens (user_id, created_at);

-- Brute-force protection. Rows older than a day are removed by the app.
CREATE TABLE IF NOT EXISTS auth.login_attempts (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email   text NOT NULL,
  ip      text,
  outcome text NOT NULL DEFAULT 'failed' CHECK (outcome IN ('failed', 'ok', 'blocked')),
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_email_at_idx ON auth.login_attempts (email, at);
CREATE INDEX IF NOT EXISTS login_attempts_ip_at_idx ON auth.login_attempts (ip, at) WHERE ip IS NOT NULL;
CREATE INDEX IF NOT EXISTS login_attempts_at_idx ON auth.login_attempts (at);

-- Defence in depth: no API role may touch these, even if `auth` were ever exposed by mistake.
ALTER TABLE auth.credentials     ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.sessions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.one_time_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.login_attempts  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON auth.credentials, auth.sessions, auth.one_time_tokens, auth.login_attempts
  FROM PUBLIC, anon, authenticated, service_role;
