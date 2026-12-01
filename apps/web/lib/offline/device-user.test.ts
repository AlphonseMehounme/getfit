// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEVICE_USER_KEY,
  deviceWorkoutHref,
  forgetDeviceUser,
  readDeviceUser,
  rememberDeviceUser,
} from './device-user';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('the device user key (P4-05b, D90, AGENTS §12)', () => {
  it('remembers, reads and forgets the signed-in user’s ID', () => {
    rememberDeviceUser('user-1');
    expect(localStorage.getItem(DEVICE_USER_KEY)).toBe('user-1');
    expect(readDeviceUser()).toBe('user-1');
    forgetDeviceUser();
    expect(readDeviceUser()).toBeNull();
  });

  it('never throws where storage is unavailable', () => {
    for (const method of ['setItem', 'getItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('denied', 'SecurityError');
      });
    }
    expect(() => rememberDeviceUser('user-1')).not.toThrow();
    expect(readDeviceUser()).toBeNull();
    expect(() => forgetDeviceUser()).not.toThrow();
  });

  it('builds the device page’s address', () => {
    expect(deviceWorkoutHref('abc')).toBe('/train/device?session=abc');
  });
});
