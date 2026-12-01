// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openPage, replacePage } from './navigate';

afterEach(() => vi.restoreAllMocks());

describe('full page loads (P4-05b)', () => {
  it('assigns or replaces the address', () => {
    const location = { assign: vi.fn(), replace: vi.fn() };
    vi.spyOn(window, 'location', 'get').mockReturnValue(location as unknown as Location);
    openPage('/train/device?session=a');
    replacePage('/train/a');
    expect(location.assign).toHaveBeenCalledWith('/train/device?session=a');
    expect(location.replace).toHaveBeenCalledWith('/train/a');
  });
});
