'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

// D121: no live connection in phase 1. An open chat refreshes from the server every 10 s while the page is visible,
// and at once when the app comes back to the foreground. Nothing runs while it is hidden.
export const REFRESH_MS = 10_000;

export function AutoRefresh({ everyMs = REFRESH_MS }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    const timer = window.setInterval(refresh, everyMs);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [router, everyMs]);
  return null;
}
