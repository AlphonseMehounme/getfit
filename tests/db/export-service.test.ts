import { randomUUID } from 'node:crypto';
import { fixedClock, prescribedSlots } from '@getfit/domain';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, describe, expect, it } from 'vitest';
import type { Track } from '../../apps/web/lib/observability/analytics';
import { EXPORT_TABLES } from '../../apps/web/server/repositories/export';
import { startProgramme } from '../../apps/web/server/services/enrolment';
import { handleExportRequest } from '../../apps/web/server/services/export';
import { deleteRun, logRun } from '../../apps/web/server/services/running';
import { getToday } from '../../apps/web/server/services/schedule';
import { getWorkout, logSet, startSession } from '../../apps/web/server/services/workout';
import { CONTENT_TABLES } from './content-fixtures';
import {
  anonClient,
  connectDb,
  createTestUser,
  startOfAFreshWindow,
  type TestUser,
} from './helpers';

// P4-09 · the data export against local Supabase (D92, PRD §6.1): every user table, only the user's own rows (RLS),
// soft-deleted rows left out, read in pages, rate-limited (D86). Week 1 starts on Monday 23 Nov 2026 (Paris).

const at = (iso: string) => fixedClock(new Date(iso));
const MONDAY = at('2026-11-23T08:00:00+01:00');
/** 00:30 on Tuesday in Paris, still Monday in UTC: the file is dated in the user's zone. */
const TUESDAY_EARLY = at('2026-11-24T00:30:00+01:00');
const noTrack: Track = async () => undefined;

const users: TestUser[] = [];
afterAll(async () => {
  await Promise.all(users.map((u) => u.remove()));
});

async function enrolled() {
  const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
  users.push(user);
  await startProgramme(
    user.client,
    { mode: 'next_monday' },
    at('2026-11-18T10:00:00+01:00'),
    noTrack,
  );
  return user;
}

const run = (date: string) => ({
  id: randomUUID(),
  startedAt: `${date}T07:00`,
  distance: 5,
  distanceUnit: 'km',
  durationS: 1800,
});

type Tables = Record<string, Record<string, unknown>[]>;

/** The export's ZIP, unzipped: export.json's tables, and the CSV files by name. */
async function exported(user: TestUser, clock = TUESDAY_EARLY, pageSize?: number) {
  const answer = await handleExportRequest(user.client, clock, pageSize);
  if (answer.status !== 200) throw new Error(`export answered ${answer.status}`);
  const files = unzipSync(answer.bytes);
  const json = JSON.parse(strFromU8(files['export.json']!)) as { tables: Tables };
  return { filename: answer.filename, tables: json.tables, files };
}

describe('the data export (P4-09, D92)', () => {
  it('every table with RLS is exported, except the content tables and rate_limits', async () => {
    const db = await connectDb();
    try {
      const { rows } = await db.query<{ tablename: string }>(
        `select tablename from pg_tables where schemaname = 'public' and rowsecurity order by tablename`,
      );
      const notExported = new Set<string>([...Object.keys(CONTENT_TABLES), 'rate_limits']);
      expect(rows.map((r) => r.tablename).filter((t) => !notExported.has(t))).toEqual(
        [...EXPORT_TABLES].sort(),
      );
    } finally {
      await db.end();
    }
  });

  it('holds the user’s own rows only, in database units, with a CSV per table', async () => {
    const user = await enrolled();
    const other = await enrolled();
    const logged = run('2026-11-23');
    expect(await logRun(user.client, logged, MONDAY, noTrack)).toMatchObject({ ok: true });
    expect(await logRun(other.client, run('2026-11-23'), MONDAY, noTrack)).toMatchObject({
      ok: true,
    });

    const { filename, tables, files } = await exported(user);
    expect(filename).toBe('getfit-export-2026-11-24.zip');
    expect(Object.keys(tables)).toEqual([...EXPORT_TABLES]);
    expect(Object.keys(files).sort()).toEqual(
      ['export.json', ...EXPORT_TABLES.map((t) => `${t}.csv`)].sort(),
    );
    expect(tables.profiles!.map((p) => p.id)).toEqual([user.id]);
    expect(tables.user_programmes).toHaveLength(1);
    expect(tables.running_sessions).toEqual([
      expect.objectContaining({ id: logged.id, distance_m: 5000, duration_s: 1800 }),
    ]);
    // RLS: nothing of the other user, in any table.
    const all = JSON.stringify(tables);
    expect(all).not.toContain(other.id);
    expect(strFromU8(files['running_sessions.csv']!)).toContain(`${logged.id},`);
  });

  it('leaves out soft-deleted rows, and the sets of a deleted workout', async () => {
    const user = await enrolled();
    const kept = run('2026-11-23');
    const removed = run('2026-11-22');
    await logRun(user.client, kept, MONDAY, noTrack);
    await logRun(user.client, removed, MONDAY, noTrack);
    expect(await deleteRun(user.client, { id: removed.id }, MONDAY)).toEqual({ ok: true });

    const today = await getToday(user.client, MONDAY);
    if (today?.kind !== 'day') throw new Error('expected a programme day');
    const sessionId = randomUUID();
    const programmeDayId = today.sessions[0]!.programmeDayId;
    await startSession(user.client, { sessionId, programmeDayId }, MONDAY, noTrack);
    const [slot] = prescribedSlots((await getWorkout(user.client, sessionId, MONDAY))!.snapshot);
    const set = { id: randomUUID(), sessionId, ...slot!, actualReps: 6, completed: true };
    expect(await logSet(user.client, set, MONDAY)).toEqual({ ok: true });

    let { tables } = await exported(user);
    expect(tables.running_sessions!.map((r) => r.id)).toEqual([kept.id]);
    expect(tables.workout_sessions!.map((s) => s.id)).toEqual([sessionId]);
    expect(tables.workout_sets!.map((s) => s.id)).toEqual([set.id]);

    // A deleted workout takes its sets with it (users can't delete one yet; the owner marks it, as the purge sees it).
    const db = await connectDb();
    try {
      await db.query('update public.workout_sessions set deleted_at = now() where id = $1', [
        sessionId,
      ]);
    } finally {
      await db.end();
    }
    ({ tables } = await exported(user));
    expect(tables.workout_sessions).toEqual([]);
    expect(tables.workout_sets).toEqual([]);
  });

  it(
    'reads every row past a page, and stops at three exports an hour (D86)',
    { timeout: 30_000 },
    async () => {
      await startOfAFreshWindow(3600);
      const user = await enrolled();
      const runs = ['2026-11-20', '2026-11-21', '2026-11-22'].map(run);
      for (const r of runs) await logRun(user.client, r, MONDAY, noTrack);

      const { tables } = await exported(user, TUESDAY_EARLY, 2);
      expect(tables.running_sessions!.map((r) => r.id).sort()).toEqual(
        runs.map((r) => r.id).sort(),
      );
      await exported(user);
      await exported(user);
      expect(await handleExportRequest(user.client, TUESDAY_EARLY)).toEqual({
        status: 429,
        body: { error: 'rate_limited' },
      });
    },
  );

  it('nobody signed in gets nothing', async () => {
    expect(await handleExportRequest(anonClient(), MONDAY)).toEqual({
      status: 401,
      body: { error: 'not_signed_in' },
    });
  });
});
