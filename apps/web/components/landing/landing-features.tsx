import {
  BatteryCharging,
  ClipboardCheck,
  Dumbbell,
  Footprints,
  Hand,
  HeartHandshake,
  LineChart,
  Lock,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IconGrid, type IconItem, LandingSection } from './section';

// What the app does today (PRD §3, phases 1–4 shipped), and the product's principles (PRD §1). Nothing planned is
// listed (AGENTS §9).

const FEATURES = {
  workouts: Dumbbell,
  running: Footprints,
  recovery: BatteryCharging,
  progress: LineChart,
  review: ClipboardCheck,
  offline: WifiOff,
} as const;

const PRINCIPLES = {
  noInvention: ShieldCheck,
  youDecide: Hand,
  notMedical: HeartHandshake,
  yourData: Lock,
} as const;

export function LandingFeatures() {
  const t = useTranslations('Landing.features');
  const items: IconItem[] = Object.entries(FEATURES).map(([key, icon]) => ({
    key,
    icon,
    title: t(`items.${key as keyof typeof FEATURES}.title`),
    body: t(`items.${key as keyof typeof FEATURES}.body`),
  }));
  return (
    <LandingSection id="features" title={t('title')} intro={t('intro')}>
      <IconGrid items={items} />
    </LandingSection>
  );
}

export function LandingPrinciples() {
  const t = useTranslations('Landing.principles');
  const items: IconItem[] = Object.entries(PRINCIPLES).map(([key, icon]) => ({
    key,
    icon,
    title: t(`items.${key as keyof typeof PRINCIPLES}.title`),
    body: t(`items.${key as keyof typeof PRINCIPLES}.body`),
  }));
  return (
    <LandingSection id="principles" title={t('title')} tinted>
      <IconGrid items={items} columns={2} />
    </LandingSection>
  );
}
