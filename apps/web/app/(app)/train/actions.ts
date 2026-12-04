'use server';

import { reportAlert, withAlert } from '@/lib/observability/alerts';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getRequestClock } from '@/server/request-clock';
import {
  type FinishSessionResult,
  finishSession,
  type LogSetResult,
  logSet,
  type PauseResult,
  pauseSession,
  resumeSession,
  type StartSessionResult,
  startSession,
} from '@/server/services/workout';

// PRD §6.5: the workout screen's writes (P1-17b). Each action is a thin call into the service with the request
// clock (D20, D30). Results carry error codes only; the screen turns them into generic, translated messages
// (AGENTS §12). D97: an unexpected error is reported as `workout_save_failed`; a refusal is not.

export const startSessionAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'start' }),
  async (input: unknown): Promise<StartSessionResult> =>
    startSession(await createSupabaseServerClient(), input, await getRequestClock()),
);

export const logSetAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'log_set' }),
  async (input: unknown): Promise<LogSetResult> =>
    logSet(await createSupabaseServerClient(), input, await getRequestClock()),
);

export const finishSessionAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'finish' }),
  async (input: unknown): Promise<FinishSessionResult> =>
    finishSession(await createSupabaseServerClient(), input, await getRequestClock()),
);

export const pauseSessionAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'pause' }),
  async (input: unknown): Promise<PauseResult> =>
    pauseSession(await createSupabaseServerClient(), input, await getRequestClock()),
);

export const resumeSessionAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'resume' }),
  async (input: unknown): Promise<PauseResult> =>
    resumeSession(await createSupabaseServerClient(), input, await getRequestClock()),
);
