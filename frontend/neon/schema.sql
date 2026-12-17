CREATE TABLE IF NOT EXISTS remote_guards (
  id SERIAL PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'GUARD' CHECK (role IN ('ADMIN', 'GUARD')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE remote_guards
  ADD COLUMN IF NOT EXISTS role VARCHAR(10) NOT NULL DEFAULT 'GUARD'
  CHECK (role IN ('ADMIN', 'GUARD'));

CREATE TABLE IF NOT EXISTS remote_guests (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(160) NOT NULL,
  gender CHAR(1) NOT NULL CHECK (gender IN ('M', 'F')),
  who VARCHAR(160) NOT NULL,
  checked_in BOOLEAN NOT NULL DEFAULT FALSE,
  checked_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT remote_guests_check_in_time_ck
    CHECK (checked_in = (checked_in_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS remote_guests_identity_uq
  ON remote_guests (
    lower(regexp_replace(btrim(normalize(full_name, NFKC)), '\s+', ' ', 'g')),
    upper(gender),
    lower(regexp_replace(btrim(normalize(who, NFKC)), '\s+', ' ', 'g'))
  );

CREATE INDEX IF NOT EXISTS remote_guests_checked_in_idx
  ON remote_guests (checked_in, id);

CREATE TABLE IF NOT EXISTS guard_login_attempts (
  ip_hash CHAR(64) PRIMARY KEY,
  attempts INTEGER NOT NULL CHECK (attempts > 0),
  window_started_at TIMESTAMPTZ NOT NULL
);
