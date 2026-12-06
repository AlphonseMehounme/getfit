import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { sendFeedback } from '../../apps/web/server/services/feedback';
import {
  anonClient,
  connectDb,
  createTestUser,
  startOfAFreshWindow,
  type TestUser,
} from './helpers';

// P4-13 · D82 / D108 against local Supabase: feedback is saved with the device's ID and the server's version,
// validated, rate-limited per user, and owner-only (PRD §12 isolation): a user inserts and reads their own, never
// someone else's, and nobody updates or deletes a sent message.

const users: TestUser[] = [];
afterAll(async () => {
  await Promise.all(users.map((u) => u.remove()));
});

async function newUser() {
  const user = await createTestUser();
  users.push(user);
  return user;
}

const message = (extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  message: ' The rest timer is great ',
  screen: 'workout',
  rating: 4,
  ...extra,
});

async function rowsOf(userId: string) {
  const db = await connectDb();
  try {
    return (
      await db.query(
        'select id, message, screen, rating, app_version from public.feedback where user_id = $1 order by created_at',
        [userId],
      )
    ).rows;
  } finally {
    await db.end();
  }
}

describe('sendFeedback (P4-13, D82)', () => {
  it('saves the trimmed message with the server’s version; a retry never duplicates', async () => {
    const user = await newUser();
    const sent = message();
    expect(await sendFeedback(user.client, sent, 'e970f0e')).toEqual({ ok: true });
    expect(await sendFeedback(user.client, sent, 'e970f0e')).toEqual({ ok: true });
    expect(await rowsOf(user.id)).toEqual([
      {
        id: sent.id,
        message: 'The rest timer is great',
        screen: 'workout',
        rating: 4,
        app_version: 'e970f0e',
      },
    ]);
    // Only the message is required; the version defaults to the environment's (`dev` here).
    expect(await sendFeedback(user.client, message({ screen: null, rating: null }))).toEqual({
      ok: true,
    });
    expect((await rowsOf(user.id))[1]).toMatchObject({
      screen: null,
      rating: null,
      app_version: 'dev',
    });
  });

  it('refuses invalid input and a version set by the device', async () => {
    const user = await newUser();
    for (const input of [
      message({ message: '   ' }),
      message({ message: 'x'.repeat(2001) }),
      message({ screen: 'settings' }),
      message({ rating: 0 }),
      message({ rating: 6 }),
      message({ appVersion: 'forged' }),
      { message: 'no id' },
    ]) {
      expect(await sendFeedback(user.client, input)).toEqual({ ok: false, error: 'invalid_input' });
    }
    expect(await sendFeedback(user.client, message({ message: 'x'.repeat(2000) }))).toEqual({
      ok: true,
    });
    expect(await rowsOf(user.id)).toHaveLength(1);
  });

  it(
    'D108: ten messages an hour per user, then a generic refusal',
    { timeout: 30_000 },
    async () => {
      await startOfAFreshWindow(3600);
      const user = await newUser();
      for (let i = 0; i < 10; i++) {
        expect(await sendFeedback(user.client, message())).toEqual({ ok: true });
      }
      expect(await sendFeedback(user.client, message())).toEqual({
        ok: false,
        error: 'rate_limited',
      });
      // Another user has their own count.
      const other = await newUser();
      expect(await sendFeedback(other.client, message())).toEqual({ ok: true });
    },
  );

  it('nobody signed in sends nothing', async () => {
    expect(await sendFeedback(anonClient(), message())).toEqual({
      ok: false,
      error: 'not_signed_in',
    });
  });
});

describe('feedback isolation (PRD §12, D82)', () => {
  it('a user reads and inserts only their own; nobody updates or deletes; anon has no access', async () => {
    const a = await newUser();
    const b = await newUser();
    const sent = message();
    await sendFeedback(a.client, sent);

    expect((await a.client.from('feedback').select('id')).data).toEqual([{ id: sent.id }]);
    expect((await b.client.from('feedback').select('id')).data).toEqual([]);
    const asA = await b.client.from('feedback').insert({
      id: randomUUID(),
      user_id: a.id,
      message: 'as a',
      app_version: 'dev',
    });
    expect(asA.error?.code).toBe('42501');

    // A sent message is final: no update or delete grant, even for its owner.
    const update = await a.client.from('feedback').update({ message: 'edited' }).eq('id', sent.id);
    expect(update.error?.code).toBe('42501');
    const removed = await a.client.from('feedback').delete().eq('id', sent.id);
    expect(removed.error?.code).toBe('42501');
    expect(await rowsOf(a.id)).toMatchObject([{ message: 'The rest timer is great' }]);

    expect((await anonClient().from('feedback').select('id')).error?.code).toBe('42501');
  });

  it('the database checks the message, screen, rating and version as the last line', async () => {
    const user = await newUser();
    const insert = (row: Record<string, unknown>) =>
      user.client.from('feedback').insert({
        id: randomUUID(),
        user_id: user.id,
        message: 'ok',
        app_version: 'dev',
        ...row,
      });
    for (const row of [
      { message: ' ' },
      { message: 'x'.repeat(2001) },
      { screen: 'settings' },
      { rating: 6 },
      { app_version: '' },
    ]) {
      expect((await insert(row)).error?.code).toBe('23514');
    }
  });
});
