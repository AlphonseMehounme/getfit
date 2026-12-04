import { describe, expect, it, vi } from 'vitest';
import { reportAlert, withAlert } from './alerts';

const ID = '00000000-0000-4000-8000-000000000001';

describe('reportAlert (P4-15, D97)', () => {
  it('sends a fixed tag, a fingerprint per kind and only the allowed details', () => {
    const capture = vi.fn();
    reportAlert(
      'sync_conflict',
      { outcome: 'refused', write_kind: 'set.upsert', write_id: ID },
      capture,
    );
    expect(capture).toHaveBeenCalledWith('alert: sync_conflict', {
      level: 'error',
      tags: { alert: 'sync_conflict', outcome: 'refused', write_kind: 'set.upsert', write_id: ID },
      fingerprint: ['alert', 'sync_conflict'],
    });
    reportAlert('auth_error', { operation: 'sign-in' }, capture);
    expect(capture).toHaveBeenLastCalledWith('alert: auth_error', {
      level: 'error',
      tags: { alert: 'auth_error', operation: 'sign-in' },
      fingerprint: ['alert', 'auth_error'],
    });
  });

  it('AGENTS §12: free text never leaves; the alert is still sent without its details', () => {
    const capture = vi.fn();
    for (const details of [
      { operation: 'sign-in', code: 'User jane@example.test not found' },
      { operation: 'sign-in', email: 'jane@example.test' },
    ]) {
      reportAlert('auth_error', details as never, capture);
    }
    reportAlert('media_missing', { reason: 'load_failed', slug: '../../etc/passwd' }, capture);
    const sent = JSON.stringify(capture.mock.calls);
    expect(sent).not.toContain('jane');
    expect(sent).not.toContain('passwd');
    for (const [, context] of capture.mock.calls) {
      expect(context.tags.details).toBe('dropped');
    }
  });

  it('a detail given as undefined is left out', () => {
    const capture = vi.fn();
    reportAlert('auth_error', { operation: 'sign-up', code: undefined }, capture);
    expect(capture.mock.calls[0]![1].tags).toEqual({ alert: 'auth_error', operation: 'sign-up' });
  });

  it('uses Sentry by default', () => {
    expect(() =>
      reportAlert('media_missing', { reason: 'not_in_manifest', slug: 'pull-up' }),
    ).not.toThrow();
  });
});

describe('withAlert', () => {
  it('reports a thrown error and rethrows it; a returned refusal is not an alert', async () => {
    const report = vi.fn();
    const failing = withAlert(report, async (x: number) => {
      throw new Error(`db down ${x}`);
    });
    await expect(failing(1)).rejects.toThrow('db down 1');
    expect(report).toHaveBeenCalledOnce();

    const refusing = withAlert(report, async (x: number) => ({ ok: false as const, error: x }));
    expect(await refusing(2)).toEqual({ ok: false, error: 2 });
    expect(report).toHaveBeenCalledOnce();
  });
});
