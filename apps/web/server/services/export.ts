import { type Clock, localDateAt } from '@getfit/domain';
import { buildArchive, exportFilename } from '@/lib/export/archive';
import type { DbClient } from '@/server/db/client';
import { checkRateLimit, RATE_LIMITS } from '@/server/rate-limit';
import { findProfileSettings } from '@/server/repositories/profiles';
import { readUserData } from '@/server/repositories/export';
import { getCurrentUser } from './auth';

// P4-09 · D92 / PRD §6.1: the signed-in user's data as one ZIP, built on request. `GET /api/export` without the
// framework, so it is tested against the database. Read only (BR-25). Rate-limited to 3 an hour per user (D86); the
// error bodies are generic (AGENTS §12).

export type ExportAnswer =
  | { status: 200; filename: string; bytes: Uint8Array }
  | { status: 401 | 429; body: { error: 'not_signed_in' | 'rate_limited' } };

export async function handleExportRequest(
  client: DbClient,
  clock: Clock,
  pageSize?: number,
): Promise<ExportAnswer> {
  const user = await getCurrentUser(client);
  if (!user) return { status: 401, body: { error: 'not_signed_in' } };
  const allowed = await checkRateLimit(
    client,
    [{ scope: 'export-user', subject: user.id }],
    RATE_LIMITS.export,
  );
  if (!allowed) return { status: 429, body: { error: 'rate_limited' } };
  const profile = await findProfileSettings(client, user.id);
  if (!profile) throw new Error('profile missing for signed-in user');
  const now = clock.now();
  const tables = await readUserData(client, user.id, pageSize);
  return {
    status: 200,
    filename: exportFilename(localDateAt(now, profile.timezone)),
    bytes: buildArchive(tables, now),
  };
}
