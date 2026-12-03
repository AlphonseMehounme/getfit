import { describe, expect, it, vi } from 'vitest';
import { warmDevicePage } from './warm-device-page';

describe('warmDevicePage (P4-05b, D90)', () => {
  it('fetches the device page, then each static asset it references, once', async () => {
    const html = `<link rel="stylesheet" href="/_next/static/chunks/a.css"/>
      <script src="/_next/static/chunks/b.js" async></script>
      <script>self.__next_f.push([1,"I:[\\"/_next/static/chunks/c.js\\",\\"/_next/static/chunks/b.js\\"]"])</script>`;
    const fetcher = vi.fn(async (url: string | URL | Request) =>
      url === '/train/device' ? new Response(html) : new Response(''),
    );
    await warmDevicePage(fetcher as typeof fetch);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/train/device',
      '/_next/static/chunks/a.css',
      '/_next/static/chunks/b.js',
      '/_next/static/chunks/c.js',
    ]);
  });

  it('P4-06b: warms another device page when given its path', async () => {
    const fetcher = vi.fn(
      async (_url: string | URL | Request) =>
        new Response('<script src="/_next/static/chunks/r.js"></script>'),
    );
    await warmDevicePage(fetcher as typeof fetch, '/train/run/device');
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/train/run/device',
      '/_next/static/chunks/r.js',
    ]);
  });

  it('never throws, offline or when an asset fails', async () => {
    await expect(
      warmDevicePage(vi.fn(async () => Promise.reject(new TypeError('offline')))),
    ).resolves.toBeUndefined();
  });

  it('a page with no assets fetches nothing more, and a failing asset is skipped', async () => {
    const empty = vi.fn(async () => new Response('<p>nothing</p>'));
    await warmDevicePage(empty as typeof fetch);
    expect(empty).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async (url: string | URL | Request) =>
      url === '/train/device'
        ? new Response('<script src="/_next/static/chunks/x.js"></script>')
        : Promise.reject(new TypeError('offline')),
    );
    await expect(warmDevicePage(failing as typeof fetch)).resolves.toBeUndefined();
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
