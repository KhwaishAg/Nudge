-- Nudge schema. Safe to run repeatedly.
CREATE TABLE IF NOT EXISTS workspaces (
  id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  api_key       TEXT NOT NULL UNIQUE,
  sender_name   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invoices (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  workspace_id     TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  number           TEXT NOT NULL,
  client_name      TEXT NOT NULL,
  client_email     TEXT NOT NULL,
  amount_minor     BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency         TEXT NOT NULL DEFAULT 'INR',
  description      TEXT,
  due_date         DATE NOT NULL,
  status           TEXT NOT NULL DEFAULT 'UNPAID'
                   CHECK (status IN ('UNPAID','PAYMENT_REPORTED','EXTENSION_REQUESTED','PAID')),
  public_token     TEXT NOT NULL UNIQUE,
  reminders_paused BOOLEAN NOT NULL DEFAULT false,
  payment_note     TEXT,
  requested_date   DATE,
  extension_note   TEXT,
  reported_at      TIMESTAMPTZ,
  paid_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invoices_ws_status_idx ON invoices (workspace_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_ws_number_idx ON invoices (workspace_id, number);

CREATE TABLE IF NOT EXISTS reminders (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL DEFAULT 0,
  tone       TEXT NOT NULL DEFAULT 'friendly',
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  send_at    TIMESTAMPTZ NOT NULL,
  status     TEXT NOT NULL DEFAULT 'SCHEDULED'
             CHECK (status IN ('SCHEDULED','SENDING','SENT','FAILED','CANCELLED')),
  claimed_at TIMESTAMPTZ,
  sent_at    TIMESTAMPTZ,
  error      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reminders_due_idx ON reminders (status, send_at);
CREATE INDEX IF NOT EXISTS reminders_invoice_idx ON reminders (invoice_id);

CREATE TABLE IF NOT EXISTS invoice_events (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  message    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invoice_events_idx ON invoice_events (invoice_id, created_at);

-- Better Auth integration: each workspace belongs to one Better Auth user.
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE workspaces ALTER COLUMN password_hash DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_user_id_idx ON workspaces (user_id);
