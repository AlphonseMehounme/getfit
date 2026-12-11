import type { Clock } from '@getfit/domain';
import type { Track } from '../../apps/web/lib/observability/analytics';
import { joinCommunity } from '../../apps/web/server/services/community';
import { connectDb, createTestUser, type TestUser } from './helpers';

// Community phase 1 test fixtures. The database checks ages and the 24-hour wait against its own clock (now()), so these
// tests use the real clock too.

export const realClock: Clock = { now: () => new Date() };
export const noTrack: Track = async () => undefined;
export const THIS_YEAR = new Date().getUTCFullYear();
/** D112: 19 or more this year. */
export const ADULT_BIRTH_YEAR = THIS_YEAR - 30;
/** D112: 16 this year, so a minor. */
export const MINOR_BIRTH_YEAR = THIS_YEAR - 16;

/** Runs SQL as the database owner (no RLS), for fixtures only. */
export async function asOwner(sql: string, params: unknown[] = []) {
  const db = await connectDb();
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.end();
  }
}

/** D115: makes the account older than the 24-hour wait. */
export const ageAccount = (user: TestUser) =>
  asOwner(`update public.profiles set created_at = now() - interval '2 days' where id = $1`, [
    user.id,
  ]);

/** A signed-in user with a profile, in Paris, whose account is past the 24-hour wait. */
export async function newUser(users: TestUser[], options: { fresh?: boolean } = {}) {
  const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
  users.push(user);
  if (!options.fresh) await ageAccount(user);
  return user;
}

export interface MemberOptions {
  birthYear?: number;
  listed?: boolean;
  acceptsNewConversations?: boolean;
  displayName?: string;
  fresh?: boolean;
}

/** A user who joined Community. Adults are listed and minors hidden by default (D113), unless said otherwise. */
export async function newMember(users: TestUser[], options: MemberOptions = {}) {
  const user = await newUser(users, { fresh: options.fresh });
  const birthYear = options.birthYear ?? ADULT_BIRTH_YEAR;
  const result = await joinCommunity(
    user.client,
    {
      displayName: options.displayName ?? `Member ${user.id.slice(0, 6)}`,
      city: null,
      bio: null,
      birthYear,
      listed: options.listed ?? birthYear === ADULT_BIRTH_YEAR,
      acceptsNewConversations: options.acceptsNewConversations ?? true,
    },
    realClock,
    noTrack,
  );
  if (!result.ok) throw new Error(`join failed: ${result.error}`);
  return user;
}

/** D114: gives a badge, as an admin will in phase 2. */
export const giveBadge = (user: TestUser, kind: 'coach' | 'gym_owner' | 'seller') =>
  asOwner('insert into public.badges (user_id, kind) values ($1, $2)', [user.id, kind]);
