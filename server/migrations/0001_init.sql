-- Migration number: 0001 	 2026-09-16T17:16:25.336Z
--
-- Accounts, self-service portal, team seats, and cloud sync. Additive to the
-- existing KV-based licensing/bank-transfer-approval flow, which is
-- untouched — customers who never log in keep working exactly as before.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  google_sub TEXT UNIQUE,
  display_name TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- An org is the unit a license/seat belongs to — an org of one for a solo
-- customer, or a shared team once members are invited.
CREATE TABLE orgs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE org_members (
  org_id TEXT NOT NULL REFERENCES orgs(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL DEFAULT 'member', -- 'owner' | 'member'
  created_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX idx_org_members_user ON org_members(user_id);

-- Shareable invite links — no outbound email dependency to add a teammate.
CREATE TABLE org_invites (
  token TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted' | 'revoked'
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Mirrors an issued license key's signed payload (kid/maxDevices — see
-- electron/license.cjs) so the portal/device tracking has something to join
-- against without re-parsing the key string server-side each time.
CREATE TABLE licenses (
  kid TEXT PRIMARY KEY,
  org_id TEXT REFERENCES orgs(id),
  customer_email TEXT NOT NULL,
  max_devices INTEGER NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' -- 'active' | 'expired' | 'revoked'
);
CREATE INDEX idx_licenses_org ON licenses(org_id);

-- Replaces the KV `devices:<kid>` array used by handleActivate — same idea,
-- now queryable and individually revocable from the portal.
CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  license_kid TEXT NOT NULL REFERENCES licenses(kid),
  device_id TEXT NOT NULL,
  label TEXT,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE UNIQUE INDEX idx_devices_license_device ON devices(license_kid, device_id);

-- Web portal sessions (httpOnly cookie holds the raw token; only its hash
-- is stored here, same pattern as never storing the license private key).
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Desktop app access/refresh tokens (no cookies available in Electron).
CREATE TABLE auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL, -- 'access' | 'refresh'
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX idx_auth_tokens_user ON auth_tokens(user_id);

-- One-time email login codes (6-digit), hashed + short TTL + single-use.
CREATE TABLE login_codes (
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX idx_login_codes_email ON login_codes(email);

-- Cloud-synced campaigns/templates/contacts, mirroring the local JSON shape
-- in electron/campaignStore.cjs as a JSON blob per row rather than fully
-- normalizing — campaignStore.cjs stays the reference implementation for
-- what the shape means; this table is just its synced transport.
CREATE TABLE sync_templates (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by_device_id TEXT,
  deleted_at INTEGER,
  data TEXT NOT NULL -- JSON
);
CREATE INDEX idx_sync_templates_org ON sync_templates(org_id, rev);

CREATE TABLE sync_campaigns (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by_device_id TEXT,
  deleted_at INTEGER,
  data TEXT NOT NULL -- JSON
);
CREATE INDEX idx_sync_campaigns_org ON sync_campaigns(org_id, rev);

CREATE TABLE sync_contacts (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  campaign_id TEXT NOT NULL REFERENCES sync_campaigns(id),
  email TEXT NOT NULL,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by_device_id TEXT,
  deleted_at INTEGER,
  data TEXT NOT NULL -- JSON
);
CREATE INDEX idx_sync_contacts_org ON sync_contacts(org_id, rev);
CREATE INDEX idx_sync_contacts_campaign ON sync_contacts(campaign_id);
CREATE INDEX idx_sync_contacts_email ON sync_contacts(org_id, email);

-- Per-org monotonic revision counter, so `rev` is strictly ordered across
-- all three sync_* tables for sinceRev pulls, not just within one table.
CREATE TABLE org_rev_counters (
  org_id TEXT PRIMARY KEY REFERENCES orgs(id),
  next_rev INTEGER NOT NULL DEFAULT 1
);
