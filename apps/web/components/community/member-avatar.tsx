import { cn } from '@/lib/utils/cn';

// D114: no photos in phase 1, so a member shows as their initials. Decorative: the name is always written next to it.
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1 ? [words[0]![0], words.at(-1)![0]] : [...(words[0] ?? '?')].slice(0, 2);
  return letters.join('').toUpperCase();
}

export function MemberAvatar({ name, size = 'md' }: { name: string | null; size?: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'bg-surface text-muted border-border inline-flex shrink-0 items-center justify-center rounded-full border font-semibold',
        size === 'lg' ? 'size-16 text-xl' : 'size-11 text-sm',
      )}
    >
      {name ? initialsOf(name) : '?'}
    </span>
  );
}
