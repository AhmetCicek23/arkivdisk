export const SCHEMA_VERSION = 1;

export const MIGRATION_V1 = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drives (
  id TEXT PRIMARY KEY,
  volume_serial TEXT,
  label TEXT,
  letter TEXT,
  root_path TEXT NOT NULL,
  file_system TEXT,
  total_bytes INTEGER,
  free_bytes INTEGER,
  last_seen_at TEXT NOT NULL,
  is_removable INTEGER NOT NULL DEFAULT 0,
  role TEXT CHECK(role IN ('none','source','target')) DEFAULT 'none'
);

CREATE TABLE IF NOT EXISTS scan_sessions (
  id TEXT PRIMARY KEY,
  drive_id TEXT NOT NULL REFERENCES drives(id),
  status TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  progress_pct REAL DEFAULT 0,
  files_seen INTEGER DEFAULT 0,
  error_summary TEXT
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  drive_id TEXT NOT NULL REFERENCES drives(id),
  relative_path TEXT NOT NULL,
  full_path TEXT NOT NULL,
  name TEXT NOT NULL,
  extension TEXT,
  size_bytes INTEGER NOT NULL,
  created_at TEXT,
  modified_at TEXT,
  detected_type TEXT,
  is_hidden INTEGER DEFAULT 0,
  is_system INTEGER DEFAULT 0,
  is_unreadable INTEGER DEFAULT 0,
  scan_status TEXT,
  category TEXT,
  UNIQUE(drive_id, full_path)
);

CREATE TABLE IF NOT EXISTS file_hashes (
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  algorithm TEXT NOT NULL,
  value TEXT NOT NULL,
  computed_at TEXT NOT NULL,
  PRIMARY KEY (file_id, algorithm)
);

CREATE TABLE IF NOT EXISTS duplicate_groups (
  id TEXT PRIMARY KEY,
  size_bytes INTEGER NOT NULL,
  hash_algorithm TEXT NOT NULL,
  hash_value TEXT NOT NULL,
  member_count INTEGER NOT NULL,
  reclaimable_bytes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS duplicate_members (
  group_id TEXT NOT NULL REFERENCES duplicate_groups(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, file_id)
);

CREATE TABLE IF NOT EXISTS similarity_groups (
  id TEXT PRIMARY KEY,
  method TEXT NOT NULL,
  threshold REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS similarity_members (
  group_id TEXT NOT NULL REFERENCES similarity_groups(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  phash TEXT,
  PRIMARY KEY (group_id, file_id)
);

CREATE TABLE IF NOT EXISTS file_versions (
  id TEXT PRIMARY KEY,
  group_key TEXT NOT NULL,
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  folder_template TEXT,
  rules_json TEXT
);

CREATE TABLE IF NOT EXISTS operation_plans (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  approved_at TEXT,
  dry_run INTEGER NOT NULL DEFAULT 1,
  source_drive_ids TEXT,
  target_drive_id TEXT
);

CREATE TABLE IF NOT EXISTS operation_items (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES operation_plans(id) ON DELETE CASCADE,
  source_file_id TEXT,
  source_path TEXT NOT NULL,
  target_path TEXT,
  action TEXT NOT NULL,
  status TEXT NOT NULL,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS operation_history (
  id TEXT PRIMARY KEY,
  plan_id TEXT,
  item_id TEXT,
  event_type TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recycle_items (
  id TEXT PRIMARY KEY,
  original_path TEXT NOT NULL,
  recycle_path TEXT NOT NULL,
  size_bytes INTEGER,
  deleted_at TEXT NOT NULL,
  restored_at TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_files_drive ON files(drive_id);
CREATE INDEX IF NOT EXISTS idx_files_size ON files(size_bytes);
CREATE INDEX IF NOT EXISTS idx_hashes_value ON file_hashes(algorithm, value);
`;
