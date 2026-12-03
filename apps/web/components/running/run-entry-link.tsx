'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { deviceRunHref } from '@/lib/offline/device-user';
import { openPage } from '@/lib/offline/navigate';
import { newRunPath } from '@/lib/running/paths';

// P4-06b · D87: a way into the run form. Online, the server's form (`/train/run/new`). When the browser reports being
// offline, the device run page instead, as a full page load the service worker answers from its precache.

export function RunEntryLink({
  date,
  className,
  children,
}: {
  /** Pre-fills the day (YYYY-MM-DD). */
  date?: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={newRunPath(date)}
      className={className}
      onClick={(event) => {
        if (navigator.onLine !== false) return;
        event.preventDefault();
        openPage(deviceRunHref(date));
      }}
    >
      {children}
    </Link>
  );
}
