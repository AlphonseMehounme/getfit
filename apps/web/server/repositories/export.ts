import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExportRow } from '@/lib/export/csv';
import type { DbClient } from '@/server/db/client';
import type { Database } from '@/server/db/types';

// P4-09 · D92: every user table, read with the user's own session, so RLS returns only their rows (AGENTS §5.5).
// Soft-deleted rows are left out, and so are the sets of a deleted workout. Each table is read in pages, because the
// API returns at most `max_rows` (1,000) rows a response, so a long history is never cut short; rows come in primary
// key order, so the same data exports the same way.

/**
 * The tables exported, in this order. Left out: the content tables (the same for everyone) and `rate_limits` (its keys
 * are HMACs linked to no user, D86). tests/db/export-service.test.ts fails when a table with RLS is in neither list.
 */
export const EXPORT_TABLES = [
  'profiles',
  'user_goals',
  'user_equipment',
  'user_availability',
  'user_programmes',
  'schedule_overrides',
  'prescription_overrides',
  'workout_sessions',
  'workout_sets',
  'running_sessions',
  'body_measurements',
  'fitness_tests',
  'weekly_reviews',
  // D103: writes the server kept apart, with their payloads, and the sync ledger.
  'sync_conflicts',
  'sync_writes',
  // P4-13 · D82: beta feedback.
  'feedback',
  // Community phase 1 (D122): the member's profile, birth year and badges, the conversations they are in, their own
  // read state and messages, and the blocks and reports they made.
  'community_members',
  'community_ages',
  'badges',
  'conversations',
  'conversation_members',
  'messages',
  'blocks',
  'reports',
] as const satisfies readonly (keyof Database['public']['Tables'])[];

export type ExportTable = (typeof EXPORT_TABLES)[number];

/** Each table's primary key, for a stable order. */
const KEY: Partial<Record<ExportTable, readonly string[]>> = {
  user_equipment: ['equipment'],
  user_availability: ['day_of_week'],
  community_members: ['user_id'],
  community_ages: ['user_id'],
  badges: ['kind'],
  conversation_members: ['conversation_id'],
  blocks: ['blocked_id'],
};

/**
 * D122: tables that other members can read too (the policies let a member see listed profiles, badges and both sides of
 * a chat), so the export keeps the user's own rows by this column. Messages are those the user sent: the other
 * member's words are theirs to export.
 */
const OWN_COLUMN: Partial<Record<ExportTable, string>> = {
  community_members: 'user_id',
  badges: 'user_id',
  conversation_members: 'user_id',
  messages: 'sender_id',
};

/** Tables with a soft delete (`deleted_at`, AGENTS §6). */
const SOFT_DELETED: ReadonlySet<ExportTable> = new Set([
  'workout_sessions',
  'running_sessions',
  'body_measurements',
  'fitness_tests',
]);

/** The API's `max_rows` (supabase/config.toml). */
export const PAGE_SIZE = 1000;

async function readTable(client: DbClient, userId: string, table: ExportTable, pageSize: number) {
  // The table is a variable, so the typed builder can't name its columns; rows are read as plain records.
  const db = client as unknown as SupabaseClient;
  const rows: ExportRow[] = [];
  for (let from = 0; ; from += pageSize) {
    let query = db.from(table).select('*');
    if (SOFT_DELETED.has(table)) query = query.is('deleted_at', null);
    const own = OWN_COLUMN[table];
    if (own) query = query.eq(own, userId);
    for (const column of KEY[table] ?? ['id']) query = query.order(column);
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.code ?? 'unknown'}`);
    const page = data as ExportRow[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

/** Every exported table's rows for the signed-in user. */
export async function readUserData(
  client: DbClient,
  userId: string,
  pageSize: number = PAGE_SIZE,
): Promise<Record<ExportTable, ExportRow[]>> {
  const tables = {} as Record<ExportTable, ExportRow[]>;
  for (const table of EXPORT_TABLES)
    tables[table] = await readTable(client, userId, table, pageSize);
  // A deleted workout's sets go with it.
  const sessions = new Set(tables.workout_sessions.map((s) => s.id));
  tables.workout_sets = tables.workout_sets.filter((set) => sessions.has(set.workout_session_id));
  return tables;
}
