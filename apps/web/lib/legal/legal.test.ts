import { describe, expect, it } from 'vitest';
import { LEGAL, legalValues } from './legal';

// P4-12 · D85: AL's details are filled in before merge; the texts never ship with a blank.
describe('the legal details (D85)', () => {
  it('names the controller with a contact email', () => {
    expect(LEGAL.controller.name.trim()).not.toBe('');
    expect(LEGAL.controller.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  });

  it('D106: the minimum age is 15', () => {
    expect(LEGAL.minimumAge).toBe(15);
  });

  it('is dated with a real ISO date', () => {
    expect(new Date(`${LEGAL.updatedOn}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
      LEGAL.updatedOn,
    );
  });

  it('gives the texts their values', () => {
    expect(legalValues()).toEqual({
      name: LEGAL.controller.name,
      email: LEGAL.controller.email,
      director: LEGAL.director,
      hostName: LEGAL.host.name,
      hostAddress: LEGAL.host.address,
      age: 15,
    });
  });
});
