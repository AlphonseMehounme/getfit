import type { UnitSystem } from '@getfit/domain';
import type { RunLinkPrompt } from '@/server/services/running';
import type { OfflineDb } from './db';

// P4-06b · D33 / D87: what the device needs to log a run with no connection. Today, rendered online, keeps one run kit:
// the user's units and zone, and for each day of last week and this week (late logging, D14), the D33 question the
// server would ask for a new run on that day. It is built by the running service with the same code as the online
// question (`getRunKit`, AGENTS §5.3); the server checks the link again on sync, and a link no longer free is saved
// unlinked and said so (D91, D104).

export interface RunKit {
  units: UnitSystem;
  /** BR-1 / BR-4: the profile's zone when the kit was made. */
  timeZone: string;
  /** By local date, YYYY-MM-DD. */
  prompts: Record<string, RunLinkPrompt>;
}

/** The single kit kept on the device. */
const KEY = 'current';
export type StoredRunKit = RunKit & { key: typeof KEY };

/** Replaces the kit with the server's latest. */
export async function storeRunKit(db: OfflineDb, kit: RunKit): Promise<void> {
  await db.runKit.put({ ...kit, key: KEY });
}

/** The kit; none when there is none, or it can't be read. */
export const readRunKit = (db: OfflineDb): Promise<RunKit | null> =>
  db.runKit.get(KEY).then(
    (stored) => {
      if (!stored) return null;
      const { units, timeZone, prompts } = stored;
      return { units, timeZone, prompts };
    },
    () => null,
  );

/** D33: the kit's question for a run's start ("YYYY-MM-DDTHH:mm"); null for a day outside the kit's weeks. */
export const kitPrompt = (kit: RunKit, startedAt: string): RunLinkPrompt | null =>
  kit.prompts[startedAt.slice(0, 10)] ?? null;
