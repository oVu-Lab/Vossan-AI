export type EnvZoneId = 'core' | 'practice' | 'growth' | 'workspace' | 'premium';

export interface EnvVisualResponse {
  zone: EnvZoneId;
  /** Vertical focal elevation percentage (0..100) for side alignment brackets & conduits */
  focusYPercent: number;
  /** Highlighted conduit trace index (0..3) linking side environments to the central frame */
  activeConduitIndex: number;
  /** Subtle secondary accent color variable within the restrained cyan/electric-blue spectrum */
  harmonicAccent: string;
  /** Subtle angular offset (deg) applied to the right-side schematic ring on section switch */
  schematicOffsetDeg: number;
}

const ROUTE_TO_ZONE_PREFIXES: Array<{ prefix: string; zone: EnvZoneId }> = [
  { prefix: '/coach', zone: 'core' },
  { prefix: '/planner', zone: 'core' },
  { prefix: '/calendar', zone: 'core' },
  { prefix: '/habits', zone: 'core' },
  { prefix: '/goals', zone: 'core' },

  { prefix: '/focus', zone: 'practice' },
  { prefix: '/workouts', zone: 'practice' },
  { prefix: '/nutrition', zone: 'practice' },
  { prefix: '/social', zone: 'practice' },
  { prefix: '/breathing', zone: 'practice' },
  { prefix: '/wellness', zone: 'practice' },
  { prefix: '/style', zone: 'practice' },

  { prefix: '/analytics', zone: 'growth' },
  { prefix: '/reports', zone: 'growth' },
  { prefix: '/challenges', zone: 'growth' },
  { prefix: '/achievements', zone: 'growth' },

  { prefix: '/leaderboard', zone: 'premium' },
  { prefix: '/community', zone: 'premium' },

  { prefix: '/profile', zone: 'workspace' },
  { prefix: '/ai-setup', zone: 'workspace' },
  { prefix: '/settings', zone: 'workspace' },
  { prefix: '/data', zone: 'workspace' },
  { prefix: '/privacy', zone: 'workspace' },
  { prefix: '/legal', zone: 'workspace' },
  { prefix: '/pricing', zone: 'workspace' },
  { prefix: '/about', zone: 'workspace' },
  { prefix: '/contact', zone: 'workspace' },
];

const ZONE_RESPONSES: Record<EnvZoneId, EnvVisualResponse> = {
  core: {
    zone: 'core',
    focusYPercent: 30,
    activeConduitIndex: 0,
    harmonicAccent: 'var(--accent-primary)',
    schematicOffsetDeg: 0,
  },
  practice: {
    zone: 'practice',
    focusYPercent: 46,
    activeConduitIndex: 1,
    harmonicAccent: 'var(--signal-emerald)',
    schematicOffsetDeg: 36,
  },
  growth: {
    zone: 'growth',
    focusYPercent: 60,
    activeConduitIndex: 2,
    harmonicAccent: 'var(--highlight-primary)',
    schematicOffsetDeg: 72,
  },
  workspace: {
    zone: 'workspace',
    focusYPercent: 72,
    activeConduitIndex: 3,
    harmonicAccent: 'var(--accent-primary)',
    schematicOffsetDeg: 108,
  },
  premium: {
    zone: 'premium',
    focusYPercent: 52,
    activeConduitIndex: 2,
    harmonicAccent: 'var(--signal-magenta)',
    schematicOffsetDeg: 144,
  },
};

export function resolveEnvZoneFromRoute(pathname: string): EnvZoneId {
  if (!pathname || pathname === '/') return 'core';
  const match = ROUTE_TO_ZONE_PREFIXES.find((entry) => pathname.startsWith(entry.prefix));
  return match ? match.zone : 'core';
}

export function resolveEnvVisualResponse(pathname: string): EnvVisualResponse {
  const zone = resolveEnvZoneFromRoute(pathname);
  return ZONE_RESPONSES[zone];
}

export function shouldPauseEnvironmentAnimations(params: {
  reducedMotion: boolean;
  documentHidden: boolean;
}): boolean {
  return params.reducedMotion || params.documentHidden;
}
