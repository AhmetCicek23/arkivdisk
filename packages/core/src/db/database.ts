import { DatabaseSync } from "node:sqlite";
import { MIGRATION_V1, SCHEMA_VERSION } from "./schema.js";
import { DEFAULT_SETTINGS, type AppSettings } from "../settings.js";

export type AppDatabase = DatabaseSync;

export function openDatabase(dbPath: string): AppDatabase {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  migrate(db);
  ensureDefaultSettings(db);
  return db;
}

export function migrate(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const row = db
    .prepare("SELECT MAX(version) AS v FROM schema_migrations")
    .get() as { v: number | null } | undefined;

  const current = row?.v ?? 0;
  if (current < 1) {
    db.exec(MIGRATION_V1);
    db.prepare(
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)",
    ).run(SCHEMA_VERSION, new Date().toISOString());
  }
}

function ensureDefaultSettings(db: AppDatabase): void {
  const insert = db.prepare(
    "INSERT OR IGNORE INTO app_settings (key, value_json) VALUES (?, ?)",
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insert.run(key, JSON.stringify(value));
  }
}

export function loadSettings(db: AppDatabase): AppSettings {
  const rows = db.prepare("SELECT key, value_json FROM app_settings").all() as {
    key: string;
    value_json: string;
  }[];
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    merged[row.key] = JSON.parse(row.value_json);
  }
  return merged as unknown as AppSettings;
}

export function saveSetting(
  db: AppDatabase,
  key: keyof AppSettings,
  value: AppSettings[keyof AppSettings],
): void {
  db.prepare(
    `INSERT INTO app_settings (key, value_json) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
  ).run(key, JSON.stringify(value));
}
