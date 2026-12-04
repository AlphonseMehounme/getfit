'use client';

import { useEffect } from 'react';
import { clearUserCaches } from '@/lib/offline/caches';

// AGENTS §12 / D95: a signed-out page clears the pages cached for offline use once more. Signing out clears them before
// it ends the session, but a page the app was still preloading can land in the cache in between; this removes it. It
// is rendered only where nobody is signed in (the auth pages, and the landing page after an account deletion), so it
// never removes a signed-in user's offline copies. It renders nothing.
export function ClearUserCaches() {
  useEffect(() => {
    clearUserCaches().catch(() => undefined);
  }, []);
  return null;
}
