'use server';

import { reportAlert, withAlert } from '@/lib/observability/alerts';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getRequestClock } from '@/server/request-clock';
import {
  deleteRun,
  type DeleteRunResult,
  editRun,
  type EditRunResult,
  getRunLinkOption,
  logRun,
  type LogRunResult,
} from '@/server/services/running';

// PRD §6.6: log, edit and delete runs (P2-13 wires the form). The service validates and applies every rule. D97: an
// unexpected error is reported as `workout_save_failed`; a refusal is not.

export const logRunAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'run_log' }),
  async (input: unknown): Promise<LogRunResult> =>
    logRun(await createSupabaseServerClient(), input, await getRequestClock()),
);

export const editRunAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'run_edit' }),
  async (input: unknown): Promise<EditRunResult> =>
    editRun(await createSupabaseServerClient(), input, await getRequestClock()),
);

export const deleteRunAction = withAlert(
  () => reportAlert('workout_save_failed', { operation: 'run_delete' }),
  async (input: unknown): Promise<DeleteRunResult> =>
    deleteRun(await createSupabaseServerClient(), input, await getRequestClock()),
);

export async function runLinkOptionAction(input: unknown) {
  return getRunLinkOption(await createSupabaseServerClient(), input, await getRequestClock());
}
