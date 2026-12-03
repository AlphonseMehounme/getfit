import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getRequestClock } from '@/server/request-clock';
import { handleExportRequest } from '@/server/services/export';

// P4-09 · D92 / PRD §6.1: the user's data export, as a download. The work is in server/services/export.ts; RLS applies
// to every query, through the user's own session (AGENTS §5.5). Never cached: it is personal data.

export async function GET() {
  const answer = await handleExportRequest(
    await createSupabaseServerClient(),
    await getRequestClock(),
  );
  if (answer.status !== 200) {
    return Response.json(answer.body, {
      status: answer.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  return new Response(answer.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${answer.filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
