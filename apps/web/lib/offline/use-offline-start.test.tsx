// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { localDateAt } from '@getfit/domain';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startKit } from '@/test/start-kit';
import { deleteOfflineDb } from './db';
import { openPage } from './navigate';
import type { Send } from './sync-client';
import { SyncProvider } from './sync-provider';
import { refusalKey, useOfflineStart } from './use-offline-start';

vi.mock('./navigate', () => ({ openPage: vi.fn(), replacePage: vi.fn() }));
const offline = vi.fn<Send>(async () => {
  throw new TypeError('Failed to fetch');
});
let user = 0;
afterEach(async () => {
  vi.mocked(openPage).mockReset();
  await deleteOfflineDb(`hook-${user}`);
});

const inProvider = () => {
  const userId = `hook-${++user}`;
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SyncProvider userId={userId} send={offline}>
        {children}
      </SyncProvider>
    );
  };
};

describe('useOfflineStart (P4-05b, D90)', () => {
  it('is null outside the outbox provider', () => {
    expect(renderHook(() => useOfflineStart()).result.current).toBeNull();
  });

  it('D32: an open workout the server has opens its own page', async () => {
    const { result } = renderHook(() => useOfflineStart(), { wrapper: inProvider() });
    await waitFor(() => expect(result.current).not.toBeNull());
    const today = localDateAt(new Date(), 'Europe/Paris');
    const kit = startKit({ date: today, status: 'in_progress', workoutSessionId: 'open-1' });
    expect(await result.current!(kit)).toBeNull();
    expect(openPage).toHaveBeenCalledWith('/train/open-1');
  });

  it('names each refusal’s message', () => {
    expect(refusalKey('too_early')).toBe('tooEarly');
    expect(refusalKey('window_closed')).toBe('windowClosed');
    expect(refusalKey('needs_connection')).toBe('needsConnection');
    expect(refusalKey('already_logged')).toBe('refused');
  });
});
