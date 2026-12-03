import { fixedClock, instantAtLocalTime, parseLocalDate } from '@getfit/domain';
import { afterAll, describe, expect, it } from 'vitest';
import type { Track } from '../../apps/web/lib/observability/analytics';
import { startProgramme } from '../../apps/web/server/services/enrolment';
import { skipSession } from '../../apps/web/server/services/programme';
import { getWeek } from '../../apps/web/server/services/programme-week';
import { getRunKit, getRunLinkOption } from '../../apps/web/server/services/running';
import { anonClient, createTestUser, type TestUser } from './helpers';

// P4-06b · the run kit Today keeps on the device (D33, D87): for every day of last week and this week, the question
// the server asks a new run on that day, built by the same code (AGENTS §5.3). Week 1 starts on Monday 23 Nov 2026
// (Paris): Mon A, Tue recovery, Wed B, Thu rest, Fri C, Sat rest, Sun long run.

/** 20:00 in Paris on a date. */
const on = (date: string) => fixedClock(new Date(`${date}T20:00:00+01:00`));
const noTrack: Track = async () => undefined;

const users: TestUser[] = [];
afterAll(async () => {
  await Promise.all(users.map((u) => u.remove()));
});

async function enrolled() {
  const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
  users.push(user);
  await startProgramme(user.client, { mode: 'next_monday' }, on('2026-11-18'), noTrack);
  return user;
}

/** Noon in Paris on a date. */
const noon = (date: string) =>
  fixedClock(instantAtLocalTime(parseLocalDate(date), 12, 0, 'Europe/Paris'));

/**
 * Every day of the kit matches the online question for a run on that day, asked on that day: now for today and
 * earlier days, at noon on a later day.
 */
async function expectSameAsOnline(user: TestUser, date: string) {
  const kit = (await getRunKit(user.client, on(date)))!;
  for (const [day, prompt] of Object.entries(kit.prompts)) {
    const askedOn = day > date ? noon(day) : on(date);
    expect(prompt, day).toEqual(
      await getRunLinkOption(user.client, { startedAt: `${day}T12:00` }, askedOn),
    );
  }
  return kit;
}

describe('getRunKit (P4-06b)', () => {
  it('covers last week and this week (D14), with the user’s units and zone, as the online question', async () => {
    const user = await enrolled();
    const kit = await expectSameAsOnline(user, '2026-11-26');
    expect(kit.units).toBe('metric');
    expect(kit.timeZone).toBe('Europe/Paris');
    expect(Object.keys(kit.prompts)).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ]);
    // Asked on Thursday: Sunday links on its day; Saturday may take the long run; Friday can't, it holds Strength C
    // (BR-11); Thursday can, since Wednesday's missed session no longer blocks (D22); before the programme there is
    // no long run.
    expect(kit.prompts['2026-11-29']).toMatchObject({
      kind: 'link',
      longRun: { title: 'Long run', date: '2026-11-29' },
    });
    expect(kit.prompts['2026-11-28']).toMatchObject({ kind: 'move_and_link' });
    expect(kit.prompts['2026-11-27']).toMatchObject({ kind: 'none', reason: 'blocked' });
    expect(kit.prompts['2026-11-26']).toMatchObject({ kind: 'move_and_link' });
    expect(kit.prompts['2026-11-20']).toMatchObject({ kind: 'none', reason: 'no_long_run' });
  });

  it('D61: a skipped long run is still offered, as online', async () => {
    const user = await enrolled();
    const week = await getWeek(user.client, 1, on('2026-11-24'));
    if (week?.kind !== 'week') throw new Error('expected week 1');
    const { programmeDayId } = week.days
      .flatMap((d) => d.sessions)
      .find((s) => s.sessionType === 'run')!;
    await skipSession(user.client, { programmeDayId }, on('2026-11-24'), noTrack);
    const kit = await expectSameAsOnline(user, '2026-11-29');
    expect(kit.prompts['2026-11-29']).toMatchObject({ kind: 'link' });
  });

  it('nobody signed in has no kit', async () => {
    expect(await getRunKit(anonClient(), on('2026-11-26'))).toBeNull();
  });
});
