-- Desktop-only synchronization tables. These never exist in the cloud database.

CREATE TABLE IF NOT EXISTS "_ks_meta" (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- One row per synced/local record: distinguishes snapshot records from
-- records created offline and supports local soft deletes.
CREATE TABLE IF NOT EXISTS "_ks_record_state" (
  resource TEXT NOT NULL,
  record_id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('cloud', 'local')),
  hidden INTEGER NOT NULL DEFAULT 0,
  server_version TEXT,
  last_synced_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (resource, record_id)
);

-- Transactional outbox: every offline mutation is written here in the same
-- local transaction as the record change.
CREATE TABLE IF NOT EXISTS "_ks_outbox" (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  resource TEXT NOT NULL,
  record_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('CREATE', 'UPDATE', 'DELETE')),
  payload TEXT,
  base_version TEXT,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT', 'SYNCED', 'CANCELLED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  last_error TEXT,
  depends_on TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "_ks_outbox_status_idx" ON "_ks_outbox" (status, next_attempt_at, seq);
CREATE INDEX IF NOT EXISTS "_ks_outbox_record_idx" ON "_ks_outbox" (resource, record_id, status);

CREATE TABLE IF NOT EXISTS "_ks_conflict" (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  resource TEXT NOT NULL,
  record_id TEXT NOT NULL,
  server_record TEXT,
  local_payload TEXT,
  detected_at TEXT NOT NULL,
  resolution TEXT,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS "_ks_snapshot" (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('RUNNING', 'COMPLETE', 'FAILED')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  server_time TEXT,
  mode TEXT NOT NULL DEFAULT 'full' CHECK (mode IN ('full', 'incremental')),
  row_count INTEGER NOT NULL DEFAULT 0,
  detail TEXT
);

CREATE TABLE IF NOT EXISTS "_ks_resource_state" (
  resource TEXT PRIMARY KEY,
  version TEXT,
  row_count INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT
);

CREATE TABLE IF NOT EXISTS "_ks_sync_log" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  detail TEXT
);

-- Staging area used to compute full-snapshot deletions without huge NOT IN lists.
CREATE TABLE IF NOT EXISTS "_ks_snapshot_incoming" (
  resource TEXT NOT NULL,
  record_id TEXT NOT NULL,
  PRIMARY KEY (resource, record_id)
);

-- Role membership and role permissions for the desktop administration screens.
-- `UserRole` and `RolePermission` have composite primary keys and therefore no
-- `id`, so they cannot travel through the generic snapshot protocol. They are
-- fed by GET /api/desktop-sync/membership and kept here with a pending flag so
-- an offline edit is not overwritten until its outbox operation is uploaded.
CREATE TABLE IF NOT EXISTS "_ks_user_role" (
  user_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  pending INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS "_ks_role_permission" (
  role_id TEXT NOT NULL,
  permission_id TEXT NOT NULL,
  pending INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (role_id, permission_id)
);
