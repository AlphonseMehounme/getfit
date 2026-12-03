import { describe, expect, it } from 'vitest';
import { DELETE_PHRASE, deleteAccountSchema, matchesDeletePhrase } from './delete-phrase';

describe('the deletion phrase (D88)', () => {
  it('is fixed per UI language', () => {
    expect(DELETE_PHRASE).toEqual({ fr: 'supprimer mon compte', en: 'delete my account' });
  });

  it('matches whatever the case and spacing, in the UI language only', () => {
    expect(matchesDeletePhrase('delete my account', 'en')).toBe(true);
    expect(matchesDeletePhrase('  Delete   MY account ', 'en')).toBe(true);
    expect(matchesDeletePhrase('Supprimer mon compte', 'fr')).toBe(true);
    expect(matchesDeletePhrase('supprimer mon compte', 'en')).toBe(false);
    expect(matchesDeletePhrase('delete my account', 'fr')).toBe(false);
  });

  it('refuses anything else', () => {
    for (const input of [
      '',
      'delete',
      'delete my acount',
      'delete my account now',
      'deletemyaccount',
    ]) {
      expect(matchesDeletePhrase(input, 'en')).toBe(false);
    }
  });

  it('the server takes the phrase only, and not an essay', () => {
    expect(deleteAccountSchema.safeParse({ phrase: 'delete my account' }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ phrase: 'x'.repeat(101) }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ phrase: 'x', userId: 'someone' }).success).toBe(false);
  });
});
