import { DEVICE_WORKOUT_PATH } from './device-user';

// P4-05b · D90: the device workout page is precached, but the JavaScript and CSS it loads are only cached once fetched
// (Serwist's runtime caching of `/_next/static`). Today, online, fetches them once, so the page can start offline even
// if it was never opened. P4-06b: the device run page the same way. Best effort: a failure leaves things as they were.

const STATIC_ASSET = /\/_next\/static\/[^"'\s\\)]+\.(?:js|css)/g;

export async function warmDevicePage(
  fetcher: typeof fetch = fetch,
  path: string = DEVICE_WORKOUT_PATH,
): Promise<void> {
  try {
    const html = await (await fetcher(path)).text();
    const assets = new Set(html.match(STATIC_ASSET) ?? []);
    await Promise.all([...assets].map((asset) => fetcher(asset).catch(() => undefined)));
  } catch {
    // Offline or refused: the next online visit to Today tries again.
  }
}
