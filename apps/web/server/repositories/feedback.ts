import type { DbClient } from '@/server/db/client';
import type { FeedbackScreen } from '@/lib/validation/feedback';

/** D82: one message, inserted with the user's session (RLS). A retry with the same ID changes nothing. */
export async function insertFeedback(
  client: DbClient,
  row: {
    id: string;
    userId: string;
    message: string;
    screen: FeedbackScreen | null;
    rating: number | null;
    appVersion: string;
  },
) {
  const { error } = await client.from('feedback').upsert(
    {
      id: row.id,
      user_id: row.userId,
      message: row.message,
      screen: row.screen,
      rating: row.rating,
      app_version: row.appVersion,
    },
    { onConflict: 'id', ignoreDuplicates: true },
  );
  if (error) throw new Error(`feedback: ${error.code}`);
}
