// @vitest-environment jsdom
import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearUserCaches } from '@/lib/offline/caches';
import { ClearUserCaches } from './clear-user-caches';

vi.mock('@/lib/offline/caches', () => ({ clearUserCaches: vi.fn(async () => undefined) }));

afterEach(() => vi.clearAllMocks());

describe('ClearUserCaches (AGENTS §12, D95)', () => {
  it('clears the user’s cached pages once, and renders nothing', async () => {
    const { container, rerender } = render(<ClearUserCaches />);
    await waitFor(() => expect(clearUserCaches).toHaveBeenCalledOnce());
    rerender(<ClearUserCaches />);
    expect(clearUserCaches).toHaveBeenCalledOnce();
    expect(container.innerHTML).toBe('');
  });

  it('a failure to clear is ignored: the page still works', async () => {
    vi.mocked(clearUserCaches).mockRejectedValueOnce(new Error('no cache API'));
    const { container } = render(<ClearUserCaches />);
    await waitFor(() => expect(clearUserCaches).toHaveBeenCalledOnce());
    expect(container.innerHTML).toBe('');
  });
});
