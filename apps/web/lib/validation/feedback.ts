import { z } from 'zod';

// D82 / D108: beta feedback, checked with the same schema on the device and the server (AGENTS §2). The ID is the
// device's, so a retried send never duplicates (AGENTS §6).

export const FEEDBACK_SCREENS = [
  'today',
  'programme',
  'workout',
  'run',
  'progress',
  'review',
  'library',
  'profile',
  'onboarding',
  'other',
] as const;

export type FeedbackScreen = (typeof FEEDBACK_SCREENS)[number];

export const FEEDBACK_MAX_LENGTH = 2000;

export const feedbackSchema = z.strictObject({
  id: z.uuid(),
  message: z.string().trim().min(1, 'messageRequired').max(FEEDBACK_MAX_LENGTH, 'messageTooLong'),
  screen: z.enum(FEEDBACK_SCREENS).nullable(),
  rating: z.int().min(1).max(5).nullable(),
});

export type FeedbackInput = z.input<typeof feedbackSchema>;
