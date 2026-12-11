import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/domain',
      'apps/web',
      // ADR 0005: content schema and seed generator (Node scripts, no package of their own).
      {
        test: {
          name: 'content',
          // P4-17: the performance budget's pure logic.
          include: ['content/**/*.test.ts', 'supabase/seed/**/*.test.ts', 'perf/**/*.test.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      // Domain rules are fully covered (plan P1-05 exit). New domain folders join this list as they land.
      include: [
        'packages/domain/src/time/**/*.ts',
        'packages/domain/src/schedule/**/*.ts',
        'packages/domain/src/status/**/*.ts',
        'packages/domain/src/metrics/**/*.ts',
        'packages/domain/src/recovery/**/*.ts',
        'packages/domain/src/prescription/**/*.ts',
        'packages/domain/src/units/**/*.ts',
        'packages/domain/src/running/**/*.ts',
        'packages/domain/src/workout/**/*.ts',
        'packages/domain/src/onboarding/**/*.ts',
        'packages/domain/src/library/**/*.ts',
        'packages/domain/src/progress/**/*.ts',
        'packages/domain/src/review/**/*.ts',
        'packages/domain/src/sync/**/*.ts',
        // Community phase 1: the Friends rules (D112–D119).
        'packages/domain/src/community/**/*.ts',
        'content/schema/**/*.ts',
        // P4-17: the performance budget (D96).
        'perf/budget.ts',
        'supabase/seed/**/*.ts',
        'apps/web/lib/design/**/*.ts',
        'apps/web/lib/observability/**/*.ts',
        'apps/web/server/clock.ts',
        // P4-08: rate limits (D86, D101).
        'apps/web/server/rate-limit.ts',
        // P4-09: the data export's files (D92).
        'apps/web/lib/export/**/*.ts',
        // P4-10: account deletion (D88, D93).
        'apps/web/lib/account/**/*.ts',
        'apps/web/server/services/posthog-deletion.ts',
        // P4-12: the legal texts (D85).
        'apps/web/lib/legal/**/*.ts',
        'apps/web/components/legal/**/*.tsx',
        // P4-12b: consent to health data (D105).
        'apps/web/components/consent/**/*.tsx',
        // P1-14: design-system components, tested with Testing Library and axe.
        'apps/web/components/ui/{card,skeleton,empty-state,error-state,week-strip}.tsx',
        'apps/web/components/ui/{dialog,sheet,toast,number-stepper,app-nav}.tsx',
        'apps/web/components/exercise/**/*.tsx',
        // P1-16b: Today and Start components, the nav wrapper and target formatting.
        'apps/web/components/today/**/*.tsx',
        'apps/web/components/layout/**/*.tsx',
        'apps/web/components/workout/**/*.tsx',
        'apps/web/lib/hooks/**/*.ts',
        // P2-04: timer state and alerts on the device (D39, D48).
        'apps/web/lib/workout/**/*.ts',
        'apps/web/components/ui/timer.tsx',
        'apps/web/server/config/app-origin.ts',
        // P4-13: the version sent with feedback (D108).
        'apps/web/server/config/app-version.ts',
        // P4-14: the security headers and cookie options (D99).
        'apps/web/server/config/security-headers.ts',
        'apps/web/lib/supabase/cookie-options.ts',
        'apps/web/lib/format/**/*.ts',
        'apps/web/lib/validation/**/*.ts',
        // P2-07: onboarding flow.
        'apps/web/lib/onboarding/**/*.ts',
        'apps/web/components/onboarding/**/*.tsx',
        'apps/web/components/ui/{selector,select,notice,date-picker,progress-ring}.tsx',
        // P3-05: chart components (PRD §6.8, §12).
        'apps/web/components/ui/charts/**/*.{ts,tsx}',
        // P3-06: the Progress page's sections.
        'apps/web/components/progress/**/*.{ts,tsx}',
        // P3-09: the weekly review.
        'apps/web/components/review/**/*.tsx',
        'apps/web/components/ui/scale.tsx',
        // P4-02: the PWA (D95).
        'apps/web/lib/offline/**/*.{ts,tsx}',
        'apps/web/components/profile/{install-app,sign-out-button}.tsx',
        // The signed-out pages' cache clearing (AGENTS §12).
        'apps/web/components/auth/clear-user-caches.tsx',
        // P4-03: the sync indicator (D89).
        'apps/web/components/ui/sync-status.tsx',
        'apps/web/app/manifest.ts',
        // P2-08: Profile and settings (D35, D56).
        'apps/web/components/profile/**/*.tsx',
        'apps/web/lib/profile/**/*.ts',
        'apps/web/lib/theme.ts',
        // P2-10: programme screens (PRD §6.4).
        'apps/web/components/programme/**/*.tsx',
        'apps/web/lib/programme/**/*.ts',
        // P2-13: the run log (PRD §6.6).
        'apps/web/components/running/**/*.tsx',
        'apps/web/lib/running/**/*.ts',
        // P2-15: Train hub and history.
        'apps/web/components/train/**/*.tsx',
        // P2-14: exercise library.
        'apps/web/components/library/**/*.tsx',
        'apps/web/lib/library/**/*.ts',
        // Community phase 1: the Friends screens (D111–D121).
        'apps/web/components/community/**/*.{ts,tsx}',
      ],
      // generate.ts is the thin CLI around the tested builder (ADR 0005).
      exclude: ['**/*.test.{ts,tsx}', 'supabase/seed/generate.ts'],
      thresholds: { branches: 100, functions: 100, lines: 100, statements: 100 },
    },
  },
});
