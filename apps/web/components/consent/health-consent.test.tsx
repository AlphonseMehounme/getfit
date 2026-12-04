// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { HealthConsent } from './health-consent';

describe('HealthConsent (D105)', () => {
  it('says what it covers, links to the policy, and reports each tick', async () => {
    const onChange = vi.fn();
    const { container } = renderWithIntl(
      <HealthConsent checked={false} onChange={onChange} />,
      'fr',
    );
    expect(screen.getByRole('group', { name: 'Données de santé' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'En savoir plus' }).getAttribute('href')).toBe(
      '/privacy',
    );
    const box = screen.getByRole('checkbox', { name: /J’accepte que GetFit enregistre mon poids/ });
    expect((box as HTMLInputElement).checked).toBe(false);
    await expectNoAxeViolations(container);
    await userEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
