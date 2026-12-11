# Landing page · feat(landing): a full public landing page

> Branch `claude/project-thread-r99mvk`. Requested by AL on 11 Dec 2026 ("an excellent landing page for the app").

## Goal

Replace the one-screen landing page (`/`) with a full public page that explains what GetFit does today, for whom,
and how, so that people AL invites to the beta (D100) understand it before they sign up.

## Scope and honesty rules

- Only what is built and merged today is described: the 8-week programme, workout and run logging, recovery rules,
  progress, the weekly review, offline use, FR/EN, export and deletion.
- Nothing planned is shown, not even as "coming soon" (AGENTS §9: no "coming soon" features in merged code). The
  Community features (PR 169) and the beginner programme get their own section once they ship.
- No invented results (AGENTS §7): no user counts, testimonials, ratings, prices or sample progress. The product
  preview shows programme **content** (week 1, Strength A's targets), read from `content/programmes/` and
  `content/exercises/`, never logged history.
- The level is stated as it is: the programme is `intermediate` (content), with strict pull-ups and a long run of up
  to 11 km (BR-15). Age 15+ (D106). Not medical advice (BR-27).

## Files

- `apps/web/app/page.tsx`: composes the sections; keeps the D93 deletion notice and the D100 beta label; adds
  Open Graph metadata.
- `apps/web/components/landing/`: header, hero with the week preview, how it works, features, programme, principles,
  FAQ (native `<details>`, no client JS), final call to action, footer. Server components only.
- `apps/web/lib/landing/programme-preview.ts`: builds the preview and the 8-week list from the content files, so the
  page can't drift from the programme.
- `apps/web/messages/{en,fr}.json`: the `Landing` namespace only (no overlap with PR 169's keys).
- Tests: `lib/landing/programme-preview.test.ts`, `components/landing/landing.test.tsx` (FR and EN, headings, links,
  axe), and the existing E2E specs updated (`landing`, `beta-label`).

## Rules involved

D15 (FR/EN), D16 (cobalt accent, status colours reserved), D85 (legal links), D93 (deletion notice), D95 (PWA),
D100 (beta label), D106 (age), BR-15 (long run is a ceiling), BR-17 (deload), BR-24, BR-27, AGENTS §7 and §9.

## Performance and accessibility

- Server-rendered, no new client component, no images (the preview is HTML), icons are inline SVG: no JavaScript
  added to the page.
- One `h1`, one `h2` per section, landmarks (`header`, `nav`, `main`, `footer`), visible focus, 48 px targets,
  tokens only, reduced motion respected. axe covers `/` in both themes already (`e2e/accessibility.spec.ts`).

## Risks

- `messages/*.json` is also changed by PR 169: only the `Landing` block (top of the file) changes here, so the
  merge is textual-conflict free.
