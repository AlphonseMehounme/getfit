# Delivery package

What GetFit ships, what it doesn't, and what was still open at handover (PRD §15). Written at the end of Phase 4,
6 Dec 2026. Each feature names the business rules (BR) and decisions (D) in the [PRD](PRD.md) that define it, so it
can be checked against the spec.

## 1. The package

| Item (PRD §15) | Where |
|---|---|
| Source | `apps/web/` (the Next.js app), `packages/domain/` (the business rules) |
| Migrations | `supabase/migrations/` (schema, RLS, indexes, the purge job) |
| Seed | `content/` (source, FR and EN) → `supabase/seed.sql` (`pnpm seed:generate`) |
| Tests | Next to the code (Vitest), `tests/db/` (database), `e2e/` (Playwright), `perf/` (Lighthouse) |
| PWA config | `apps/web/app/manifest.ts`, `apps/web/app/sw.ts`, `apps/web/public/icons/` |
| Environment variables | [`.env.example`](../.env.example), every variable documented |
| Local setup | [docs/local-setup.md](local-setup.md) |
| Deployment guide | [Production](runbooks/production-deployment.md) and [previews](runbooks/preview-deployment.md) |
| Architecture | [docs/architecture.md](architecture.md) and the [ADRs](decisions/) |
| README | [README.md](../README.md) |
| Operations | Runbooks for [alerts](runbooks/alerts.md), [performance](runbooks/performance.md), [accessibility](runbooks/accessibility-audit.md), [security](runbooks/security-review.md) and [account deletion](runbooks/account-deletion.md) |
| Features and limitations | This document |

## 2. Implemented features

Every screen works at 360 px and 1440 px, in light and dark themes, in French and English. Each has loading, empty
and error states.

### Authentication and account (PRD §6.1)

- Email and password sign-up with email confirmation, login, logout, password reset by email, and session refresh
  (D8).
- Every app route needs a session, except the landing page, the auth pages and the legal pages.
- Rate limits on sign-up, login and password reset (D86).
- Data export: a ZIP of JSON and one CSV per table (D92).
- Account deletion behind a typed phrase. It deletes every user row and the user's analytics events (D88, D93).
- Privacy policy and terms at `/privacy` and `/terms`, in both languages (D85). Minimum age 15 (D106).
- Explicit consent before any health data is entered, and its withdrawal (D105, D107).

### Onboarding (PRD §6.2)

- **Six steps:** profile, goals, experience, equipment, availability and baselines. Every step after the first can be
  skipped.
- **Resuming:** onboarding resumes where it was left (D55) and completes once (D53, D54).
- **Baselines** are dated and kept as the starting reference (BR-26, D51, D52).
- **Availability** is stored but never moves sessions (D36).
- **The end:** a programme recommendation, with "Start Monday" or "Start this week" (BR-2).

### Today (PRD §6.3)

- **Header:** greeting, week and its label, and the programme progress ring (D37).
- **Today card:** the primary action (start, resume, log the run or view the workout); recovery guidance on rest days.
- **Week strip and "This week":** sessions done, running distance and adherence, with true values from day one
  (D63).
- **Recent activity:** the last 5 workouts and runs.
- **One attention card:** a missed session with its options, or a weekly review ready.
- **The performance overview.**

### Programme and calendar (PRD §6.4)

- **Overview:** the programme, its 8-week timeline and its safety notes.
- **Week view:** navigation from week to week. Past days show their status, never prescriptions (D58).
- **Session detail:** why the session is there, and its targets after deload (BR-17).
- **Rescheduling within the week:** blocked dates name their rule (BR-9 … BR-13, D22). A move or skip can be changed
  or undone (D38).
- **Skipping:** with an optional reason (D57).
- **Labels:** "Moved from …" and "Skipped".

### Workout (PRD §6.5)

- **The screen:** one exercise per screen, with a drawer listing them all. Media and three cues for each exercise.
  Targets are pre-filled.
- **Logging a set:** one tap for "done as planned", or adjust reps or seconds. Load and RIR are optional (D41).
- **The rest timer:** it starts from the end time and survives a screen lock and a reload (D39, D43, D47, D48).
  Timed holds count down too (D46).
- **Skip and substitute:** substitutes come from the same category and the user's equipment (D40, D42, D44, D49).
- **Pause and resume:** both are persisted, and no set can be logged while paused (D34, D45, D50).
- **Finish:** a summary, RPE and notes. "Completed" only when every set is logged, otherwise "partial" (BR-5,
  D31). A partial workout can be reopened within its window (D32).
- **Wake lock** while the workout is open, and tap targets of 48 px or more.

### Running log (PRD §6.6)

- **Manual entry:** pace and speed are computed live (BR-20 … BR-23). An unusual pace asks for confirmation
  (BR-21).
- **Linking to the long run:** offered on its day, or as "move the long run here and link" within the week (D33,
  D59, D61).
- **Editing and deleting:** a run can be edited, and changing its date unlinks it (D60). Deleting asks first.

### Exercise library (PRD §6.7)

- **19 exercises:** search in French and English, including alternative names. Filters by category, equipment,
  muscle group and difficulty.
- **Detail page:** media, description, steps, common mistakes, variations, muscles, equipment and the user's own
  history.
- **Media:** resolved by slug through the manifest only, with the category fallback (AGENTS §8).
- **Links:** every exercise mention links to the library, except on the workout screen (D62).

### Progress (PRD §6.8)

- **Strength:** best set over time, weekly sets and reps, and personal records.
- **Running:** distance, run count, longest run, best pace (D66), pace over time and the long-run progression.
- **Consistency:** weekly adherence, the streak (D70), the calendar heatmap, and missed and skipped sessions.
- **Ranges:** 4 weeks, 8 weeks, the programme and all time, kept in the address (D74).
- **Week-8 re-tests** compared with the baselines (D73).
- **Text alternatives:** every chart has one, and baselines are labelled. Before the first log there are empty
  states, never zeros (BR-24).

### Weekly review (PRD §6.9)

- **Timing:** opens Sunday at 18:00 and closes Wednesday at 23:59:59 (D68).
- **The review:**
  - a summary;
  - a check-in (fatigue, soreness, sleep, motivation and pain), with an optional weight (D67, D77);
  - insights, each showing its rule (D69);
  - one recommendation, caution first (D64).
- **Progression suggestions:** offered on the BR-19 conditions (D65, D71, D76). The answer is final (D79).
- **Pain:** reporting it switches to the cautious, non-diagnostic message, suppresses progression and withdraws an
  accepted change (BR-27, D72, D80).

### Settings (PRD §6.1, D35)

- Every onboarding answer can be edited.
- Units, language, time zone (BR-4) and theme (D56).
- Install the app, send feedback (D82, D108), download data, delete the account, and health-data consent.

### PWA and offline (PRD §12)

- **Installable:** manifest and icons (D95).
- **Offline:** the app shell, the current week's pages and the programme's exercise media work offline.
- **Workouts and runs** can be started, logged and finished offline, then synced once without duplicates (D87,
  D89, D90, D102).
- **Conflicts** are kept, never dropped (D91, D103, D104).
- **The sync indicator** says "Saved on this device", "Synced" or "Not synced — retry".

### Production readiness

- **Monitoring:** Sentry errors and alert tags (D97); Sentry web vitals.
- **Analytics:** PostHog EU, server-side only, IDs and counts only.
- **Security headers and the security review** (D99).
- **Performance budget in CI** (D96, D110).
- **axe in CI** on every main screen at both sizes and in both themes (D98).
- **Beta:** release mode and the "Beta" label (D81, D100). The nightly purge job (D94).

## 3. Known limitations

These are deliberate in this release. Changing any of them is a product decision, with a D-number in the PRD.

| Limitation | Why, or where it's decided |
|---|---|
| Exercise images are the 10 prototype placeholders, and the category fallback for the other 9. The public launch is blocked until the commissioned set arrives. | D18, D81 |
| Offline covers workouts and runs only. Moves, skips, the weekly review, re-tests, settings, onboarding, feedback, export and deletion need a connection, and say so. | D87 |
| There are no push notifications. The rest timer alerts only while the page is visible, or when the user comes back to it, because a suspended browser can't alert. | D39 |
| After week 8, Today says the programme is finished. There is no next programme or restart. The enrolment isn't marked `completed`, so the `programme_completed` event (PRD §12) is defined but never sent, and "programme completion" (PRD §2) can't be read from it yet. | PRD §2, §12; needs a decision on when a programme counts as completed |
| One programme, one enrolment at a time. | PRD §3 |
| No ad-hoc workouts outside the programme. | Phases 2 and 3 plans |
| Insights and recommendations are rule-based; there is no AI. | PRD §3 |
| The prototype's `localStorage` data is not imported. | PRD §4 |
| Lighthouse doesn't scroll, so the cost of drawing a chart below the fold isn't measured. | [ci-stability plan](plans/ci-stability.md) |
| Previews and production share one Supabase project, so preview test accounts and beta users live in one database. | D83 |
| Out of the MVP: GPS, wearables and health integrations, social features, coach accounts, subscriptions, nutrition. | PRD §3 |

## 4. Open at handover

Each item belongs to AL. Tick it off here once it's done. Status confirmed by AL on 11 Dec 2026.

- [x] **Production deploy** at `usegetfit.xyz`, following the [production runbook](runbooks/production-deployment.md),
      including Brevo for auth email (D84). This closes #134.
- [x] **Pushing the migrations** to the hosted project (`pnpm exec supabase db push --remote`), with the
      [production runbook](runbooks/production-deployment.md) §5.
- [ ] **The Sentry alert rules and the PostHog abandonment funnel** ([alerts runbook](runbooks/alerts.md), D97,
      D109).
- [ ] **The Sentry source-map upload,** checked in the Vercel build log.
- [x] **The manual VoiceOver and TalkBack pass,** recorded in the [accessibility audit](runbooks/accessibility-audit.md),
      with no open blocker. This closes #132.
- [x] **The security review's dashboard checks** (hosted Auth settings and the like),
      [security runbook](runbooks/security-review.md).
- [x] **The Phase 2 real-phone week:** a full programme week logged on a phone.
- [x] **The Phase 3 phone check** of Progress and a weekly review.
- [ ] **The beta (P4-20, #136):** invite the users. Each finishes onboarding and starts the programme (D100), and
      feedback arrives through the form. *In progress: the invites are sent (11 Dec 2026).*
