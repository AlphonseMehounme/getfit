# Accessibility audit (D98)

GetFit targets WCAG 2.2 AA (PRD §12). The audit has two parts: axe in CI on every main screen, and a manual pass with a
screen reader on a real phone by AL, recorded here. **Blockers are fixed before the beta.**

## 1. Automated (CI, every pull request)

`e2e/accessibility.spec.ts` runs axe with the WCAG 2.0–2.2 A and AA rules and best practices. Every main screen is
loaded fresh in light and in dark, at 360 px (mobile project) and 1440 px (desktop project):

- **Signed out:** landing, log in, sign up, password reset, privacy, terms, offline page.
- **Signed in:**
  - Today;
  - the programme overview, week 1, the deload week 5, and a session detail;
  - Train, and a new run;
  - the library and an exercise page;
  - Progress;
  - Profile, update password, and every settings page;
  - the workout screen;
  - a run's record and edit pages;
  - the weekly review.
- **Elsewhere:**
  - the onboarding steps (`onboarding.spec.ts`);
  - the device workout and run pages, offline (`workout-offline-start.spec.ts`, `running-offline.spec.ts`);
  - dialogs and states inside their feature specs.

**Result on 4 Dec 2026 (P4-16): no violations.** A first exploratory run reported colour-contrast failures. All of
them were measured just after the theme was switched on an already-loaded page, before the browser repainted. Loaded
fresh in each theme, every page passes. Contrast of the design tokens is also unit-tested
(`lib/design/tokens.test.ts`).

axe can't judge everything: reading order, whether names make sense, focus after an action, and announcements. That
is the manual pass's job.

## 2. Manual pass with a screen reader (AL)

Do it once on each of:
- **iPhone:** Safari with **VoiceOver** (Settings → Accessibility → VoiceOver, or triple-click the side button if
  the shortcut is set);
- **Android:** Chrome with **TalkBack** (Settings → Accessibility → TalkBack).

Use the production deployment, or the latest preview, with a new account. Leave dark or light as the phone is set.
Swipe right and left to move, and double-tap to activate.

### What makes a finding a blocker

A **blocker** is anything that stops a screen-reader user from completing one of the tasks below, alone:
- a control with no name, or the wrong one ("button" alone, an icon read as its file name);
- an action that can't be reached or activated;
- focus that is lost or trapped (for example, behind a dialog);
- a timer or a result that is never announced;
- an error that isn't read out.

Anything else (a clumsy name, a verbose reading order) is a **finding**: record it, and it's fixed after the beta.

### The tasks (the core loop, PRD §13)

For each task, check that every control is announced with a clear name and role, that the order makes sense, and that
what changed is announced.

1. **Sign up and confirm:** the email and password fields are named, an error such as a short password is read out,
   and "check your inbox" is announced.
2. **Onboarding:** each step's title and "Step n of 6" are read. The choices (goals, equipment) say whether they're
   selected. Skip and Next are named. The health-data checkbox (D105) is read with its whole sentence and as
   unchecked.
3. **Start the programme:** "Start Monday" and "Start this week" are named.
4. **Today:** the greeting, "Week 1 of 8", the progress ring as a value (not a picture), and the session card with
   its action ("Start").
5. **The workout:**
   - each exercise's name and target ("3 × 6") are read, and the image's alt text names the exercise;
   - "Done as planned" logs a set and **the set is announced as done**;
   - the **rest timer is announced** when it starts and when it ends (live region, PRD §12);
   - pause and resume are named;
   - the exercise list (drawer) opens, can be read, and closes, with focus back on its button;
   - leaving asks to save as partial, and the dialog takes focus.
6. **Finish:** the summary is read, RPE 1–10 can be chosen, and "Save as completed" or "Save as partial" works.
7. **Log a run:** distance and the time fields are named, **pace and speed are announced** as they're typed, and the
   "count this run as the long run" question is read as a group.
8. **The programme:** the week strip's days are read with their status ("Monday, completed"), and a blocked
   reschedule date says why (BR-9 to BR-13).
9. **Progress:** each chart has its text alternative or table (PRD §12), and the empty states say what to do.
10. **The weekly review (on a Sunday evening):** the 1–5 scales are read as groups with their ends' meaning, and pain
    yes / no and the area are named.
11. **Profile:** language and theme can be changed. "Download my data", "Withdraw consent" and "Delete account" are
    named, and their dialogs take and return focus.
12. **Sign out**, and **sign in** again.

### Also check, on desktop (keyboard only, about 10 minutes)

With no mouse:
- Tab through Today, the workout screen and Profile, and check the **focus outline is always visible**;
- check every action works with Enter or Space;
- check Escape closes a dialog;
- check focus never jumps to the top of the page after an action.

## 3. Results (AL fills in)

| Date | Device and reader | Task | Finding | Blocker? | Fixed in |
|---|---|---|---|---|---|
| | iPhone, VoiceOver | | | | |
| | Android, TalkBack | | | | |
| | Desktop, keyboard | | | | |

When the pass is done, add the date, the devices and "no open blocker" here. That closes P4-16 (#132).
