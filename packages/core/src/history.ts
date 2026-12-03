import { randomUUID } from "node:crypto";
import type { AppDatabase } from "./db/database.js";

export interface HistoryEvent {
  id: string;
  planId: string | null;
  itemId: string | null;
  eventType: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

/** SQLite işlem geçmişi — yıkıcı işlem kaydı yok; olay günlüğü. */
export function recordHistoryEvent(
  db: AppDatabase,
  options: {
    eventType: string;
    planId?: string | null;
    itemId?: string | null;
    detail?: Record<string, unknown> | null;
  },
): HistoryEvent {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const detailJson = options.detail ? JSON.stringify(options.detail) : null;
  db.prepare(
    `INSERT INTO operation_history (id, plan_id, item_id, event_type, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    options.planId ?? null,
    options.itemId ?? null,
    options.eventType,
    detailJson,
    createdAt,
  );
  return {
    id,
    planId: options.planId ?? null,
    itemId: options.itemId ?? null,
    eventType: options.eventType,
    detail: options.detail ?? null,
    createdAt,
  };
}

export function listHistoryEvents(
  db: AppDatabase,
  options?: { limit?: number },
): HistoryEvent[] {
  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500);
  const rows = db
    .prepare(
      `SELECT id, plan_id AS planId, item_id AS itemId, event_type AS eventType,
              detail_json AS detailJson, created_at AS createdAt
       FROM operation_history
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .all(limit) as Array<{
    id: string;
    planId: string | null;
    itemId: string | null;
    eventType: string;
    detailJson: string | null;
    createdAt: string;
  }>;

  return rows.map((r) => {
    let detail: Record<string, unknown> | null = null;
    if (r.detailJson) {
      try {
        detail = JSON.parse(r.detailJson) as Record<string, unknown>;
      } catch {
        detail = { raw: r.detailJson };
      }
    }
    return {
      id: r.id,
      planId: r.planId,
      itemId: r.itemId,
      eventType: r.eventType,
      detail,
      createdAt: r.createdAt,
    };
  });
}
