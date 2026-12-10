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

export interface PaletteRescueSuggestion {
  id: string;
  kind: 'route' | 'action';
  label: string;
  description: string;
  route?: string;
  actionId?: (typeof PALETTE_ACTIONS)[number]['id'];
}

export interface PaletteZeroResultsRescue {
  fuzzyMatches: PaletteRescueSuggestion[];
  suggestedActions: PaletteRescueSuggestion[];
}

function boundedLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

function scoreCandidate(query: string, candidateText: string): number {
  const q = query.trim().toLowerCase();
  const c = candidateText.toLowerCase();
  if (!q || !c) return 0;
  if (c.includes(q)) return 100;

  // Check ordered subsequence match (e.g. "plnr" -> "planner")
  let qi = 0;
  for (let ci = 0; ci < c.length && qi < q.length; ci += 1) {
    if (c[ci] === q[qi]) qi += 1;
  }
  if (qi === q.length) return 70;

  // Token-level typo tolerance (e.g. "habts" -> "habits", "planr" -> "planner")
  const tokens = c.split(/[\s/\-·]+/).filter(Boolean);
  let bestDist = Infinity;
  for (const token of tokens) {
    const dist = boundedLevenshtein(q, token);
    if (dist < bestDist) bestDist = dist;
  }
  const maxAllowed = q.length <= 4 ? 1 : 2;
  if (bestDist <= maxAllowed) {
    return 60 - bestDist * 15;
  }
  return 0;
}

/**
 * Computes typo-tolerant fuzzy matches and high-utility fallback actions when
 * Command Palette search returns zero exact matches.
 */
export function getZeroResultsRescue(
  navItems: PaletteNavigationItem[],
  query: string,
): PaletteZeroResultsRescue {
  const candidates: Array<{ item: PaletteRescueSuggestion; searchText: string }> = [
    ...navItems.map((nav) => ({
      item: {
        id: `route:${nav.to}`,
        kind: 'route' as const,
        label: nav.label,
        description: nav.description ?? nav.groupLabel,
        route: nav.to,
      },
      searchText: `${nav.label} ${nav.description ?? ''} ${nav.to} ${nav.groupLabel}`,
    })),
    ...PALETTE_ACTIONS.map((action) => ({
      item: {
        id: `action:${action.id}`,
        kind: 'action' as const,
        label: action.label,
        description: 'route' in action ? action.route : 'Workspace action',
        actionId: action.id,
        route: 'route' in action ? action.route : undefined,
      },
      searchText: action.label,
    })),
  ];

  const scored = candidates
    .map((entry) => ({
      item: entry.item,
      score: scoreCandidate(query, entry.searchText),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => entry.item);

  const defaultActionIds: ReadonlyArray<(typeof PALETTE_ACTIONS)[number]['id']> = [
    'new-task',
    'focus-25',
    'ask-coach',
  ];
  const suggestedActions: PaletteRescueSuggestion[] = defaultActionIds
    .map((id) => PALETTE_ACTIONS.find((a) => a.id === id))
    .filter((a): a is (typeof PALETTE_ACTIONS)[number] => Boolean(a))
    .map((action) => ({
      id: `action:${action.id}`,
      kind: 'action',
      label: action.label,
      description: 'route' in action ? action.route : 'Workspace action',
      actionId: action.id,
      route: 'route' in action ? action.route : undefined,
    }));

  return {
    fuzzyMatches: scored,
    suggestedActions,
  };
}
