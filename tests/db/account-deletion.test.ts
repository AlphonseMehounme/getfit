import { randomUUID } from 'node:crypto';
import { fixedClock, prescribedSlots } from '@getfit/domain';
import { afterAll, afterEach, describe, expect, inject, it, vi } from 'vitest';
import type { Track } from '../../apps/web/lib/observability/analytics';
import { EXPORT_TABLES, type ExportTable } from '../../apps/web/server/repositories/export';
import { deleteAccount } from '../../apps/web/server/services/account';
import { startProgramme } from '../../apps/web/server/services/enrolment';
import { sendFeedback } from '../../apps/web/server/services/feedback';
import { saveOnboardingStep } from '../../apps/web/server/services/onboarding';
import { skipSession } from '../../apps/web/server/services/programme';
import { decideSuggestion } from '../../apps/web/server/services/progression';
import { saveReview } from '../../apps/web/server/services/review';
import { logRun } from '../../apps/web/server/services/running';
import { getToday } from '../../apps/web/server/services/schedule';
import { applySyncBatch } from '../../apps/web/server/services/sync';
import {
  finishSession,
  getWorkout,
  logSet,
  startSession,
} from '../../apps/web/server/services/workout';
import {
  joinCommunity,
  reportMember,
  sayHi,
  sendMessage,
  setMemberBlocked,
} from '../../apps/web/server/services/community';
import { ageAccount, giveBadge, newMember, realClock } from './community-support';
import { anonClient, connectDb, createTestUser, type TestUser, giveHealthConsent } from './helpers';

// P4-10 · account deletion against local Supabase (PRD §6.1 AC, D88, D93): a user with rows in every user table is
// deleted with the real service-role client; afterwards no row of theirs is left in any table, nor their auth user,
// and another user's rows are untouched. Week 1 starts on Monday 23 Nov 2026 (Paris).

const at = (iso: string) => fixedClock(new Date(iso));
const noTrack: Track = async () => undefined;
const REVIEW_OPEN = at('2026-11-29T19:00:00+01:00');
const PHRASE = { phrase: 'delete my account' };
const noAnalytics = async () => 'skipped' as const;

const users: TestUser[] = [];
afterAll(async () => {
  await Promise.all(users.map((u) => u.remove()));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function newUser(keep: boolean) {
  const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
  await giveHealthConsent(user);
  if (keep) users.push(user);
  return user;
}

/** Logs every set of the day's strength workout and saves it as completed. */
async function logStrength(user: TestUser, iso: string) {
  const clock = at(iso);
  const today = await getToday(user.client, clock);
  if (today?.kind !== 'day') throw new Error('expected a programme day');
  const sessionId = randomUUID();
  const programmeDayId = today.sessions[0]!.programmeDayId;
  await startSession(user.client, { sessionId, programmeDayId }, clock, noTrack);
  for (const slot of prescribedSlots((await getWorkout(user.client, sessionId, clock))!.snapshot)) {
    await logSet(
      user.client,
      { id: randomUUID(), sessionId, ...slot, actualReps: 20, completed: true },
      clock,
    );
  }
  await finishSession(
    user.client,
    { sessionId, save: 'completed', confirm: true, rpe: 6 },
    clock,
    noTrack,
  );
}

/** A user with at least one row in every user table (P4-09's list). */
async function userWithEverything(keep: boolean) {
  const user = await newUser(keep);
  const onboarding = at('2026-11-18T09:00:00+01:00');
  await saveOnboardingStep(
    user.client,
    'profile',
    { firstName: 'Alex', units: 'metric', timezone: 'Europe/Paris' },
    onboarding,
  );
  await saveOnboardingStep(user.client, 'goals', { goals: ['improve_running'] }, onboarding);
  await saveOnboardingStep(user.client, 'equipment', { equipment: ['pull_up_bar'] }, onboarding);
  await saveOnboardingStep(
    user.client,
    'availability',
    { days: { '1': 'training', '7': 'running' } },
    onboarding,
  );
  await saveOnboardingStep(
    user.client,
    'baselines',
    {
      weight: { id: randomUUID(), value: 55, unit: 'kg' },
      maxPullUps: { id: randomUUID(), value: 10 },
    },
    onboarding,
  );
  await startProgramme(user.client, { mode: 'next_monday' }, onboarding, noTrack);
  for (const day of ['23', '25', '27']) await logStrength(user, `2026-11-${day}T08:00:00+01:00`);
  await logRun(
    user.client,
    {
      id: randomUUID(),
      startedAt: '2026-11-29T09:00',
      distance: 11,
      distanceUnit: 'km',
      durationS: 4730,
      link: 'link',
      effort: 5,
    },
    at('2026-11-29T12:00:00+01:00'),
    noTrack,
  );
  // A weekly review with an accepted progression (prescription_overrides).
  await saveReview(
    user.client,
    {
      id: randomUUID(),
      weekStart: '2026-11-23',
      fatigue: 3,
      soreness: 2,
      sleep: 4,
      motivation: 4,
      pain: false,
      painArea: null,
      painNote: null,
      notes: null,
      weight: null,
    },
    REVIEW_OPEN,
    noTrack,
  );
  expect(
    await decideSuggestion(
      user.client,
      { weekStart: '2026-11-23', decision: 'accepted' },
      REVIEW_OPEN,
    ),
  ).toEqual({ ok: true });
  // A skipped session next week (schedule_overrides).
  const monday2 = at('2026-11-30T07:00:00+01:00');
  const week2 = await getToday(user.client, monday2);
  if (week2?.kind !== 'day') throw new Error('expected a programme day');
  await skipSession(
    user.client,
    { programmeDayId: week2.sessions[0]!.programmeDayId },
    monday2,
    noTrack,
  );
  // A synced write the server kept apart (sync_writes and sync_conflicts).
  await applySyncBatch(
    user.client,
    user.id,
    {
      writes: [
        {
          id: randomUUID(),
          kind: 'run.delete',
          payload: { id: randomUUID() },
          clientUpdatedAt: '2026-11-29T12:00:00+01:00',
        },
      ],
    },
    at('2026-11-29T12:00:00+01:00'),
    noTrack,
  );
  // P4-13: a feedback message.
  expect(
    await sendFeedback(user.client, {
      id: randomUUID(),
      message: 'Love it',
      screen: 'today',
      rating: 5,
    }),
  ).toEqual({ ok: true });
  // Community phase 1 (D122): a profile, a badge, a conversation with a reply, a block and a report. The partner is
  // the user's own, so deleting the user never touches the other test user's rows.
  await ageAccount(user);
  expect(
    await joinCommunity(
      user.client,
      {
        displayName: 'Alex',
        city: null,
        bio: null,
        birthYear: 1990,
        listed: true,
        acceptsNewConversations: true,
      },
      realClock,
      noTrack,
    ),
  ).toEqual({ ok: true });
  await giveBadge(user, 'coach');
  const partner = await newMember(partners);
  const hi = {
    conversationId: randomUUID(),
    messageId: randomUUID(),
    recipientId: partner.id,
    body: 'Hi',
  };
  expect(await sayHi(user.client, hi, noTrack)).toMatchObject({ ok: true });
  expect(
    await sendMessage(
      partner.client,
      { conversationId: hi.conversationId, messageId: randomUUID(), body: 'Hey' },
      noTrack,
    ),
  ).toEqual({ ok: true });
  expect(
    await reportMember(
      user.client,
      { id: randomUUID(), memberId: partner.id, messageId: null, reason: 'spam', note: null },
      noTrack,
    ),
  ).toEqual({ ok: true });
  expect(await setMemberBlocked(user.client, { memberId: partner.id, blocked: true })).toEqual({
    ok: true,
  });
  return user;
}

/** Community partners, removed after the users (one at a time: they share conversations). */
const partners: TestUser[] = [];
afterAll(async () => {
  for (const partner of partners) await partner.remove();
});

/** How each table's rows belong to a user: by their ID, their enrolments or their workouts. */
const OWNED_BY: Record<
  ExportTable,
  'user' | 'enrolments' | 'sessions' | 'conversations' | 'sender' | 'blocker' | 'reporter'
> = {
  profiles: 'user',
  user_goals: 'user',
  user_equipment: 'user',
  user_availability: 'user',
  user_programmes: 'user',
  schedule_overrides: 'enrolments',
  prescription_overrides: 'enrolments',
  workout_sessions: 'user',
  workout_sets: 'sessions',
  running_sessions: 'user',
  body_measurements: 'user',
  fitness_tests: 'user',
  weekly_reviews: 'user',
  sync_conflicts: 'user',
  sync_writes: 'user',
  feedback: 'user',
  community_members: 'user',
  community_ages: 'user',
  badges: 'user',
  conversations: 'conversations',
  conversation_members: 'user',
  messages: 'sender',
  blocks: 'blocker',
  reports: 'reporter',
};

const WHERE = {
  user: (table: ExportTable) => (table === 'profiles' ? 'id = $1' : 'user_id = $1'),
  enrolments: () => 'user_programme_id = any($1::uuid[])',
  sessions: () => 'workout_session_id = any($1::uuid[])',
  // D122: the conversation stays for the other member, without the deleted one.
  conversations: () => '$1 in (initiator_id, recipient_id)',
  sender: () => 'sender_id = $1',
  blocker: () => 'blocker_id = $1',
  reporter: () => 'reporter_id = $1',
};

/** The user's rows in every user table, counted as the database owner (no RLS), with their auth user. */
async function rowsOf(userId: string, owned: { enrolments: string[]; sessions: string[] }) {
  const db = await connectDb();
  try {
    const counts: Record<string, number> = {};
    for (const table of EXPORT_TABLES) {
      const by = OWNED_BY[table];
      const param = by === 'enrolments' || by === 'sessions' ? owned[by] : userId;
      const { rows } = await db.query<{ n: number }>(
        `select count(*)::int as n from public.${table} where ${WHERE[by](table)}`,
        [param],
      );
      counts[table] = rows[0]!.n;
    }
    const auth = await db.query<{ n: number }>(
      'select count(*)::int as n from auth.users where id = $1',
      [userId],
    );
    counts['auth.users'] = auth.rows[0]!.n;
    return counts;
  } finally {
    await db.end();
  }
}

async function idsOf(user: TestUser) {
  const enrolments = (await user.client.from('user_programmes').select('id')).data!.map(
    (r) => r.id,
  );
  const sessions = (await user.client.from('workout_sessions').select('id')).data!.map((r) => r.id);
  return { enrolments, sessions };
}

describe('deleteAccount (P4-10, D93, PRD §6.1 AC)', () => {
  it('the rows checked are those of every exported user table', () => {
    expect(Object.keys(OWNED_BY)).toEqual([...EXPORT_TABLES]);
  });

  it('deletes every row of the user in every table, and their auth user; another user is untouched', async () => {
    const other = await userWithEverything(true);
    const user = await userWithEverything(false);
    const owned = await idsOf(user);
    const otherOwned = await idsOf(other);
    const before = await rowsOf(user.id, owned);
    for (const [table, n] of Object.entries(before)) expect(n, table).toBeGreaterThan(0);
    const otherBefore = await rowsOf(other.id, otherOwned);

    // The real service-role client (server/db/admin.ts), from the environment as the app reads it.
    const { apiUrl, secretKey } = inject('supabase');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', apiUrl);
    vi.stubEnv('SUPABASE_SECRET_KEY', secretKey);
    const analytics = vi.fn(noAnalytics);
    expect(await deleteAccount(user.client, PHRASE, 'en', { analytics })).toEqual({ ok: true });
    expect(analytics).toHaveBeenCalledWith(user.id);

    const after = await rowsOf(user.id, owned);
    expect(Object.values(after).every((n) => n === 0)).toBe(true);
    expect(await rowsOf(other.id, otherOwned)).toEqual(otherBefore);
    // Signed out: the session no longer reads anything.
    expect((await user.client.auth.getUser()).data.user).toBeNull();
  });

  it('D88: the phrase is the UI language’s; a wrong one, or none, deletes nothing', async () => {
    const user = await newUser(true);
    const admin = vi.fn();
    const analytics = vi.fn(noAnalytics);
    for (const [input, locale] of [
      [{ phrase: 'supprimer mon compte' }, 'en'],
      [{ phrase: 'delete my account' }, 'fr'],
      [{ phrase: 'delete' }, 'en'],
      [{}, 'en'],
      ['delete my account', 'en'],
    ] as const) {
      expect(await deleteAccount(user.client, input, locale, { admin, analytics })).toEqual({
        ok: false,
        error: 'invalid_phrase',
      });
    }
    expect(admin).not.toHaveBeenCalled();
    expect(analytics).not.toHaveBeenCalled();
    expect((await user.client.from('profiles').select('id')).data).toHaveLength(1);
  });

  it('a failed deletion leaves the account whole, and says so generically', async () => {
    const user = await newUser(true);
    const admin = () =>
      ({
        auth: { admin: { deleteUser: async () => ({ error: { code: 'unexpected_failure' } }) } },
      }) as never;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(
      await deleteAccount(user.client, PHRASE, 'en', { admin, analytics: noAnalytics }),
    ).toEqual({ ok: false, error: 'failed' });
    expect(console.error).toHaveBeenCalledWith('[account] deletion failed', 'unexpected_failure');
    expect((await user.client.from('profiles').select('id')).data).toHaveLength(1);
  });

  it('nobody signed in deletes nothing', async () => {
    const admin = vi.fn();
    expect(await deleteAccount(anonClient(), PHRASE, 'en', { admin })).toEqual({
      ok: false,
      error: 'not_signed_in',
    });
    expect(admin).not.toHaveBeenCalled();
  });

  it('without the secret key, the admin client refuses to start', async () => {
    const user = await newUser(true);
    vi.stubEnv('SUPABASE_SECRET_KEY', '');
    await expect(
      deleteAccount(user.client, PHRASE, 'en', { analytics: noAnalytics }),
    ).rejects.toThrow('SUPABASE_SECRET_KEY must be set');
  });
});
