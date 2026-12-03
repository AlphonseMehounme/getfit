// P4-05b · D90: the device workout page (`/train/device`) is a precached shell that renders with no server, so it
// can't ask who is signed in. The outbox provider notes the signed-in user's ID here, and the page opens that user's
// store (D89). It holds an ID only, nothing personal (AGENTS §12), and signing out removes it.

export const DEVICE_USER_KEY = 'getfit-user';

export function rememberDeviceUser(userId: string): void {
  try {
    localStorage.setItem(DEVICE_USER_KEY, userId);
  } catch {
    // Storage unavailable: the device page then says the workout isn't on this device.
  }
}

export function readDeviceUser(): string | null {
  try {
    return localStorage.getItem(DEVICE_USER_KEY);
  } catch {
    return null;
  }
}

export function forgetDeviceUser(): void {
  try {
    localStorage.removeItem(DEVICE_USER_KEY);
  } catch {
    // Nothing to remove.
  }
}

/** The device workout page for a session started on this device. */
export const DEVICE_WORKOUT_PATH = '/train/device';
export const deviceWorkoutHref = (sessionId: string) =>
  `${DEVICE_WORKOUT_PATH}?session=${encodeURIComponent(sessionId)}`;

/** P4-06b: the device run page, to log a run with no connection; `?date=` pre-fills the day, as on the run form. */
export const DEVICE_RUN_PATH = '/train/run/device';
export const deviceRunHref = (date?: string) =>
  `${DEVICE_RUN_PATH}${date ? `?date=${encodeURIComponent(date)}` : ''}`;
