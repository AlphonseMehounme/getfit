# P4-12b · Explicit consent for health data (D105)

## Goal

Make the app do what the privacy policy (P4-12) says: weight and the weekly check-in are health data (GDPR art. 9).
They are processed only with explicit consent, asked with an unticked checkbox before the first entry. Without
consent, those fields stay empty and everything else works. This must merge before the beta (D100).

## Rules involved

- **D105:** the consent and what it covers.
- **D85:** the policy's "Your health data" section.
- **BR-27, D64, D72:** pain and the cautious path.
- **BR-19, D13:** progression needs fatigue ≤ 3. An unanswered fatigue already blocks a suggestion
  (`packages/domain/src/review/progression.ts`), so the review stays cautious without consent.
- **AGENTS §6:** RLS on `profiles` already applies, and the types are regenerated.
- **AGENTS §12:** nothing about consent or health goes to analytics.

## What is covered (D105)

| Covered (needs consent) | Not covered |
|---|---|
| Weight: onboarding step 6, Settings → Baselines, and the review's weight | Strength tests (pull-ups, push-ups, squats), the reference run |
| Review check-in: fatigue, soreness, sleep, motivation, pain (yes / no, area, note) | Workout and run effort (RPE), the review's free notes, logged sessions |

## Behaviour

- **Before consent:**
  - Step 6 shows the strength tests and the reference run as now.
  - The weight field is replaced by a short explanation and an **unticked** checkbox: "I agree that GetFit
    stores my weight and my weekly check-in answers, which are health data, to show my progress and adapt my
    recommendations. I can withdraw this at any time in Profile."
  - Ticking it shows the weight field. Saving the step with the box ticked records the consent.
- **The review, before consent:**
  - The check-in section shows the same checkbox, and its scales, pain question and weight appear once it's ticked.
  - Without it, the review can still be saved, with notes only. The summary and insights come from logged data
    only.
  - The recommendation follows the usual order: "maintain" or "reduce" from logged data, and never a progression,
    because fatigue is unanswered.
- **After consent:** the checkbox isn't shown again. Profile gets a "Health data" line: "Consent given on
  4 Dec 2026", with "Withdraw".
- **Withdrawing (question 1):** a confirmation dialog, then:
  - `health_data_consent_at` is set back to null;
  - every weight measurement is soft-deleted, so the 30-day purge (D94) removes it;
  - in every review, the scales and pain fields are set to null or false, and the weight link to null.
  - Strength tests, runs, workouts and the notes are kept.
- **Enforced on the server, not only in the UI:**
  - `saveOnboardingStep('baselines')` and `saveReview` refuse health fields (`consent_required`) unless consent is
    already recorded, or the same request carries `healthConsent: true`, in which case they record it first.
  - Stored data from before this change (preview test accounts only, since there's no beta yet) is kept and shown;
    the next entry asks for consent (question 2).

## Files

- `supabase/migrations/<ts>_health_data_consent.sql`:
  - adds `profiles.health_data_consent_at timestamptz` (null);
  - adds `withdraw_health_consent()`, a security-invoker function, so RLS applies, that does the withdrawal in one
    transaction.
- `apps/web/server/db/types.ts`: regenerated.
- `lib/validation/onboarding.ts`, `lib/validation/review.ts`: an optional `healthConsent: true`.
- `server/services/onboarding.ts`, `server/services/review.ts`: the check, and recording the consent.
- `server/services/health-consent.ts`: `getHealthConsent`, `recordHealthConsent`, `withdrawHealthConsent`.
- `components/consent/health-consent.tsx`: the checkbox and explanation, shared by both forms.
- `components/onboarding/baselines-step.tsx`, `components/review/check-in-form.tsx`: gate the health fields.
- `components/profile/health-data.tsx` plus the Profile page and action: the status and "Withdraw", with a dialog.
- `messages/{fr,en}.json`.
- `docs/PRD.md`: D107 (withdrawal), if approved.

## Tests

- **`test:db`:**
  - each service refuses health fields without consent, and accepts them with `healthConsent: true`, recording
    the date once;
  - withdrawal soft-deletes weights, clears the check-ins, and keeps tests, runs and notes;
  - user A can't withdraw for user B (RLS).
- **Components:** the box is unticked by default; the fields are hidden until it's ticked; it isn't shown once
  consent is given; axe.
- **E2E:**
  - onboarding with no consent, then no weight saved;
  - consent, then weight saved;
  - a review without consent, then no scales and no progression;
  - withdrawing from Profile, then the weight is gone and the scales are cleared.
- The whole suite: `lint`, `typecheck`, `test` (100%), `test:db`, `test:e2e`, since the core loop is touched
  (onboarding and review).

## Risks

- **Existing E2E specs** fill in weight and the check-in (onboarding, review, phase-3 exit). They'll need to tick
  the box. That's test setup, not weakening.
- **Size:** about 400 lines with the tests. If it runs over, split the Profile withdrawal into P4-12c.

## Answers (AL, 4 Dec 2026)

1. Withdrawal from Profile erases the health entries, after a confirmation (D107).
2. Data stored before this change is kept; consent is asked at the next entry (D107).
3. Tracked as #153.
