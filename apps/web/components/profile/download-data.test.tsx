// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { DownloadData } from './download-data';

const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
const button = (name = 'Download my data') => screen.getByRole('button', { name });
let clicked: { href: string; download: string }[] = [];

beforeEach(() => {
  clicked = [];
  URL.createObjectURL = vi.fn(() => 'blob:export');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push({ href: this.getAttribute('href')!, download: this.download });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setOnline(true);
});

const answering = (response: Response | Promise<Response>) => {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('DownloadData (P4-09, D92)', () => {
  it('fetches the export and saves it under the server’s file name', async () => {
    const fetchMock = answering(
      new Response(new Blob(['zip']), {
        headers: { 'content-disposition': 'attachment; filename="getfit-export-2026-11-29.zip"' },
      }),
    );
    const { container } = renderWithIntl(<DownloadData />);
    await waitFor(() => expect((button() as HTMLButtonElement).disabled).toBe(false));
    await expectNoAxeViolations(container);
    await userEvent.click(button());
    expect(await screen.findByText('Download started')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/export', { cache: 'no-store' });
    expect(clicked).toEqual([{ href: 'blob:export', download: 'getfit-export-2026-11-29.zip' }]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:export');
  });

  it('a response with no file name is still saved, as getfit-export.zip', async () => {
    answering(new Response(new Blob(['zip'])));
    renderWithIntl(<DownloadData />);
    await userEvent.click(button());
    await screen.findByText('Download started');
    expect(clicked[0]?.download).toBe('getfit-export.zip');
  });

  it('shows "Preparing…" while the server builds the file', async () => {
    let resolve: (r: Response) => void = () => {};
    answering(new Promise<Response>((r) => (resolve = r)));
    renderWithIntl(<DownloadData />);
    await userEvent.click(button());
    expect((button('Preparing your data…') as HTMLButtonElement).disabled).toBe(true);
    resolve(new Response(new Blob(['zip'])));
    expect(await screen.findByText('Download started')).toBeTruthy();
  });

  it('D87: offline, it says a connection is needed, without asking the server', async () => {
    const fetchMock = answering(new Response(''));
    setOnline(false);
    renderWithIntl(<DownloadData />);
    await userEvent.click(button());
    expect(await screen.findByText(/needs a connection/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a network failure says the same', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    renderWithIntl(<DownloadData />);
    await userEvent.click(button());
    expect(await screen.findByText(/needs a connection/)).toBeTruthy();
  });

  it('D86: over the limit, it says to try again later', async () => {
    answering(new Response('{}', { status: 429 }));
    renderWithIntl(<DownloadData />);
    await userEvent.click(button());
    expect(await screen.findByText(/several times in the last hour/)).toBeTruthy();
    expect(clicked).toEqual([]);
  });

  it('any other failure is a generic error, and nothing is saved', async () => {
    answering(new Response('', { status: 500 }));
    renderWithIntl(<DownloadData />);
    await userEvent.click(button());
    expect(
      await screen.findByText('Something went wrong. Please try again in a moment.'),
    ).toBeTruthy();
    expect(clicked).toEqual([]);
  });

  it('a failure while saving the file is a generic error too', async () => {
    answering(new Response(new Blob(['zip'])));
    URL.createObjectURL = vi.fn(() => {
      throw new Error('no blob URLs');
    });
    renderWithIntl(<DownloadData />);
    await userEvent.click(button());
    expect(
      await screen.findByText('Something went wrong. Please try again in a moment.'),
    ).toBeTruthy();
  });

  it('FR: the section is translated', async () => {
    answering(new Response(''));
    renderWithIntl(<DownloadData />, 'fr');
    expect(screen.getByRole('button', { name: 'Télécharger mes données' })).toBeTruthy();
  });
});
