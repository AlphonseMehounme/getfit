import { parseLocalDate } from '@getfit/domain';
import type { RunKit } from '@/lib/offline/run-kit';

// P4-06b: a run kit as Today keeps it, for week 1 (Mon 23 – Sun 29 Nov 2026, Paris). Sunday links; Saturday may take
// the long run; Friday is blocked.
export function runKit(overrides: Partial<RunKit> = {}): RunKit {
  const longRun = { title: 'Long run', date: parseLocalDate('2026-11-29') };
  return {
    units: 'metric',
    timeZone: 'Europe/Paris',
    prompts: {
      '2026-11-27': { kind: 'none', reason: 'blocked', longRun },
      '2026-11-28': {
        kind: 'move_and_link',
        programmeDayId: 'day-7',
        date: parseLocalDate('2026-11-28'),
        longRun,
      },
      '2026-11-29': { kind: 'link', programmeDayId: 'day-7', longRun },
    },
    ...overrides,
  };
}
