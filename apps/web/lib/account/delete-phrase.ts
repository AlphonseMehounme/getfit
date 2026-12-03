import { z } from 'zod';
import type { Locale } from '@/lib/i18n/config';

// D88: deleting the account needs a fixed phrase in the UI language, shown on screen above the field. The same check
// runs in the dialog and on the server (AGENTS §2). Case and spacing don't count, so "Delete my account" isn't refused
// for a capital letter; the words do.

export const DELETE_PHRASE: Record<Locale, string> = {
  fr: 'supprimer mon compte',
  en: 'delete my account',
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

export function matchesDeletePhrase(input: string, locale: Locale): boolean {
  return normalize(input) === DELETE_PHRASE[locale];
}

export const deleteAccountSchema = z.strictObject({ phrase: z.string().max(100) });
