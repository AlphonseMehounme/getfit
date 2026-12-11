'use client';

import { useState, useTransition } from 'react';

// D111: Community needs a connection. Every Community action checks it first and treats a failed request as offline,
// so nothing fails silently (as D87 for the other online-only features).

export type ActionResult = { ok: true } | { ok: false; error: string };

export function useCommunityAction<R extends ActionResult>() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<R>, onOk: (result: R & { ok: true }) => void) =>
    startTransition(async () => {
      setError(null);
      if (!navigator.onLine) return setError('offline');
      const result = await action().catch(() => null);
      if (!result) return setError('offline');
      if (!result.ok) return setError(result.error);
      onOk(result as R & { ok: true });
    });
  return { error, setError, pending, run };
}
