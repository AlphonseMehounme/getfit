import { z } from 'zod';

// Community phase 1 (D112–D120): the same schemas check the forms on the device and the actions on the server
// (AGENTS §2). IDs of what members create (conversations, messages, reports) are made on the device, so a retry never
// duplicates (AGENTS §6).

export const DISPLAY_NAME_MAX = 40;
export const CITY_MAX = 60;
export const BIO_MAX = 280;
export const MESSAGE_MAX = 2000;
export const REPORT_NOTE_MAX = 1000;

export const REPORT_REASONS = [
  'spam',
  'harassment',
  'inappropriate',
  'minor_safety',
  'scam',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const DIRECTORY_FILTERS = ['everyone', 'coaches'] as const;
export type DirectoryFilter = (typeof DIRECTORY_FILTERS)[number];

/** Empty optional text becomes null. */
const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .max(max, tooLong)
    .nullable()
    .transform((value) => (value ? value : null));

/** D114: what other members see. */
export const publicProfileSchema = z.strictObject({
  displayName: z
    .string()
    .trim()
    .min(2, 'displayNameTooShort')
    .max(DISPLAY_NAME_MAX, 'displayNameTooLong'),
  city: optionalText(CITY_MAX, 'cityTooLong'),
  bio: optionalText(BIO_MAX, 'bioTooLong'),
  /** D113: in the directory or not. */
  listed: z.boolean(),
  /** D120: who can message me: everyone (true) or nobody (false). */
  acceptsNewConversations: z.boolean(),
});
export type PublicProfileInput = z.input<typeof publicProfileSchema>;

/** D112: joining asks the birth year once; the age itself is checked by the domain and the database. */
export const joinCommunitySchema = publicProfileSchema.extend({
  birthYear: z.int('birthYearRequired').min(1900, 'birthYearInvalid').max(2100, 'birthYearInvalid'),
});
export type JoinCommunityInput = z.input<typeof joinCommunitySchema>;

const messageBody = z.string().trim().min(1, 'messageRequired').max(MESSAGE_MAX, 'messageTooLong');

/** D115: "Say hi", the first message of a new conversation. */
export const sayHiSchema = z.strictObject({
  conversationId: z.uuid(),
  messageId: z.uuid(),
  recipientId: z.uuid(),
  body: messageBody,
});
export type SayHiInput = z.input<typeof sayHiSchema>;

export const sendMessageSchema = z.strictObject({
  conversationId: z.uuid(),
  messageId: z.uuid(),
  body: messageBody,
});
export type SendMessageInput = z.input<typeof sendMessageSchema>;

/** D118: a report about a member, or about one of their messages. */
export const reportSchema = z.strictObject({
  id: z.uuid(),
  memberId: z.uuid(),
  messageId: z.uuid().nullable(),
  reason: z.enum(REPORT_REASONS),
  note: optionalText(REPORT_NOTE_MAX, 'noteTooLong'),
});
export type ReportInput = z.input<typeof reportSchema>;

/** D117. */
export const blockSchema = z.strictObject({ memberId: z.uuid(), blocked: z.boolean() });

export const conversationIdSchema = z.strictObject({ conversationId: z.uuid() });

/** The directory's search and filter, from the address (so it works without JavaScript). */
export const directoryQuerySchema = z.object({
  q: z.string().trim().max(DISPLAY_NAME_MAX).catch('').default(''),
  filter: z.enum(DIRECTORY_FILTERS).catch('everyone').default('everyone'),
});
export type DirectoryQuery = z.output<typeof directoryQuerySchema>;
