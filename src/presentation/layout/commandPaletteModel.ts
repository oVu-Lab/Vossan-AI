export interface PaletteNavigationItem {
  to: string;
  label: string;
  description?: string;
  groupLabel: string;
}

export interface PaletteNavigationGroup<T extends Omit<PaletteNavigationItem, 'groupLabel'>> {
  label: string;
  items: T[];
}

export const PALETTE_ACTIONS = [
  { id: 'new-task', label: 'New task', route: '/planner' },
  { id: 'focus-25', label: 'Start focus 25 min', route: '/focus?duration=25' },
  { id: 'focus-50', label: 'Start focus 50 min', route: '/focus?duration=50' },
  { id: 'ask-coach', label: 'Ask Coach', route: '/coach' },
  { id: 'toggle-theme', label: 'Toggle theme' },
  { id: 'toggle-sound', label: 'Toggle sound' },
  { id: 'hud-minimal', label: 'HUD Intensity: Minimal' },
  { id: 'hud-standard', label: 'HUD Intensity: Standard' },
  { id: 'hud-max', label: 'HUD Intensity: Max' },
  { id: 'customize-dashboard', label: 'Customize dashboard', route: '/?customize=1' },
  { id: 'export-data', label: 'Export data', route: '/data' },
] as const;

export const NAVIGATION_CHORDS: Readonly<Record<string, string>> = {
  d: '/',
  c: '/coach',
  f: '/focus',
  h: '/habits',
  p: '/planner',
};

export function buildPaletteNavigationItems<
  T extends { to: string; label: string; description?: string },
>(groups: PaletteNavigationGroup<T>[]): PaletteNavigationItem[] {
  return groups.flatMap((group) =>
    group.items.map((item) => ({
      to: item.to,
      label: item.label,
      description: item.description,
      groupLabel: group.label,
    })),
  );
}

export function parseNavigationChord(
  firstKey: string,
  secondKey: string,
  elapsedMs: number,
): string | null {
  if (firstKey.toLowerCase() !== 'g' || elapsedMs < 0 || elapsedMs > 900) return null;
  return NAVIGATION_CHORDS[secondKey.toLowerCase()] ?? null;
}

export interface ShortcutTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

export function shouldIgnoreKeyboardShortcut(target: ShortcutTargetLike | null): boolean {
  if (!target) return false;
  const tagName = target.tagName?.toLowerCase();
  return (
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select' ||
    target.isContentEditable === true ||
    Boolean(target.closest?.('[contenteditable="true"]'))
  );
}
