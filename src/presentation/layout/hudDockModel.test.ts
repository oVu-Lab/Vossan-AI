import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDefaultDockPins,
  isDockSpaceActivationKey,
  isHudRouteActive,
  resolveDesktopDockItems,
  resolveDockModuleGroups,
  resolveDockPins,
  resolveMobileDockItems,
  resolveActiveClusterLabel,
  resolveHudInfoDisplay,
  splitClustersIntoWings,
} from './hudDockModel';

const SAMPLE_CLUSTERS = [
  {
    label: 'Daily Core',
    items: [
      { to: '/', label: 'Dashboard', description: 'Daily overview and next action' },
      { to: '/coach', label: 'AI Coach', description: 'Guided coaching and critique' },
      { to: '/planner', label: 'Daily Planner', description: 'Tasks, blocks, and reflections' },
      { to: '/calendar', label: 'Calendar', description: 'Schedule and time blocks' },
      { to: '/habits', label: 'Habits', description: 'Recurring routines and streaks' },
      { to: '/goals', label: 'Goals', description: 'Long-term targets and milestones' },
    ],
  },
  {
    label: 'Practice & Wellbeing',
    items: [
      { to: '/focus', label: 'Focus', description: 'Deep work timer sessions' },
      { to: '/workouts', label: 'Workouts', description: 'Training sessions and library' },
      { to: '/nutrition', label: 'Nutrition', description: 'Meal journal and food scan' },
      { to: '/social', label: 'Social Practice', description: 'Communication drills' },
      { to: '/breathing', label: 'Breathing', description: 'Paced breathwork reset' },
      { to: '/wellness', label: 'Posture & Ergonomics', description: 'Desk posture and mobility' },
      { to: '/style', label: 'Style Feedback', description: 'Wardrobe and outfit critique' },
    ],
  },
  {
    label: 'Growth & Review',
    items: [
      { to: '/analytics', label: 'Analytics', description: 'Consistency and trend metrics' },
      { to: '/reports/weekly', label: 'Weekly Report', description: '7-day review summary' },
      { to: '/challenges', label: 'Challenges', description: 'Time-boxed personal quests' },
      { to: '/achievements', label: 'Achievements', description: 'XP ledger and rank crests' },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/profile', label: 'Profile', description: 'Identity and calibration details' },
      { to: '/ai-setup', label: 'AI Setup', description: 'Provider credentials and routing' },
      { to: '/settings', label: 'Settings', description: 'Appearance, audio, and consent' },
      { to: '/data', label: 'Data Management', description: 'Export, backup, and storage' },
      { to: '/privacy', label: 'Privacy', description: 'Local-first privacy controls' },
      { to: '/legal', label: 'Policies', description: 'Terms and legal documentation' },
      { to: '/pricing', label: 'Pricing', description: 'Free and planned tiers' },
      { to: '/about', label: 'About', description: 'Independent workspace overview' },
      { to: '/contact', label: 'Contact', description: 'Support and feedback channels' },
    ],
  },
];

test('splitClustersIntoWings balances 26 sections evenly into symmetric 2-row left and right banks', () => {
  const split = splitClustersIntoWings(SAMPLE_CLUSTERS);
  const leftCount = split.leftRows[0].length + split.leftRows[1].length;
  const rightCount = split.rightRows[0].length + split.rightRows[1].length;

  assert.equal(leftCount, 13);
  assert.equal(rightCount, 13);
  assert.equal(split.leftRows[0].length, 6);
  assert.equal(split.leftRows[1].length, 7);
  assert.equal(split.rightRows[0].length, 7);
  assert.equal(split.rightRows[1].length, 6);
  assert.equal(split.columnsPerWing, 7);
});

test('splitClustersIntoWings handles premium clusters without dropping items', () => {
  const withPremium = [
    ...SAMPLE_CLUSTERS,
    {
      label: 'Premium',
      items: [
        { to: '/leaderboard', label: 'Leaderboard', description: 'Community rankings' },
        { to: '/community', label: 'Community', description: 'Peer discussions' },
      ],
    },
  ];
  const split = splitClustersIntoWings(withPremium);
  const total =
    split.leftRows[0].length +
    split.leftRows[1].length +
    split.rightRows[0].length +
    split.rightRows[1].length;

  assert.equal(total, 28);
  assert.equal(split.columnsPerWing, 7);
});

test('resolveHudInfoDisplay prioritizes hover, then focus, then active route, then neutral', () => {
  const items = SAMPLE_CLUSTERS.flatMap((c) => c.items.map((item) => ({ ...item, groupLabel: c.label })));

  const activeState = resolveHudInfoDisplay({
    items,
    pathname: '/habits',
    hoveredTo: null,
    focusedTo: null,
  });
  assert.equal(activeState.mode, 'active');
  assert.equal(activeState.label, 'Habits');
  assert.equal(activeState.groupLabel, 'Daily Core');

  const focusedState = resolveHudInfoDisplay({
    items,
    pathname: '/habits',
    hoveredTo: null,
    focusedTo: '/focus',
  });
  assert.equal(focusedState.mode, 'focus');
  assert.equal(focusedState.label, 'Focus');
  assert.equal(focusedState.description, 'Deep work timer sessions');

  const hoveredState = resolveHudInfoDisplay({
    items,
    pathname: '/habits',
    hoveredTo: '/settings',
    focusedTo: '/focus',
  });
  assert.equal(hoveredState.mode, 'hover');
  assert.equal(hoveredState.label, 'Settings');
  assert.equal(hoveredState.groupLabel, 'Workspace');

  const neutralState = resolveHudInfoDisplay({
    items,
    pathname: '/unknown-path',
    hoveredTo: null,
    focusedTo: null,
  });
  assert.equal(neutralState.mode, 'neutral');
  assert.equal(neutralState.label, 'Vossan Operating Center');
});

test('isHudRouteActive matches root strictly and nested routes by prefix', () => {
  assert.equal(isHudRouteActive('/', '/'), true);
  assert.equal(isHudRouteActive('/habits', '/'), false);
  assert.equal(isHudRouteActive('/habits/abc-123', '/habits'), true);
  assert.equal(isHudRouteActive('/reports/weekly', '/reports/weekly'), true);
  assert.equal(isHudRouteActive('/coach/settings', '/coach'), true);
  assert.equal(isHudRouteActive('/coaching', '/coach'), false);
});

test('dock model defaults to Daily Core plus Focus and respects valid custom pins', () => {
  assert.deepEqual(getDefaultDockPins(SAMPLE_CLUSTERS), [
    '/',
    '/coach',
    '/planner',
    '/calendar',
    '/habits',
    '/goals',
    '/focus',
  ]);
  assert.deepEqual(resolveDockPins(SAMPLE_CLUSTERS, ['/settings', '/missing', '/settings']), ['/settings']);
  assert.deepEqual(
    resolveDesktopDockItems(SAMPLE_CLUSTERS, ['/focus', '/coach']).map((item) => item.to),
    ['/coach', '/focus'],
  );
});

test('mobile dock keeps its fixed keys and Modules groups include only non-fixed routes', () => {
  assert.deepEqual(
    resolveMobileDockItems(SAMPLE_CLUSTERS).map((item) => item.to),
    ['/', '/coach', '/habits'],
  );
  const modules = resolveDockModuleGroups(SAMPLE_CLUSTERS, ['/', '/coach', '/habits']);
  assert.equal(modules.flatMap((group) => group.items).length, 23);
  assert.equal(modules[0]?.items[0]?.to, '/planner');
});

test('resolveHudInfoDisplay returns active mode when hovering or focusing the currently active route', () => {
  const items = SAMPLE_CLUSTERS.flatMap((c) => c.items.map((item) => ({ ...item, groupLabel: c.label })));
  const hoverSame = resolveHudInfoDisplay({
    items,
    pathname: '/habits',
    hoveredTo: '/habits',
    focusedTo: null,
  });
  assert.equal(hoverSame.mode, 'active');

  const focusSame = resolveHudInfoDisplay({
    items,
    pathname: '/habits',
    hoveredTo: null,
    focusedTo: '/habits',
  });
  assert.equal(focusSame.mode, 'active');
});

test('resolveActiveClusterLabel identifies which cluster owns the active route', () => {
  assert.equal(resolveActiveClusterLabel(SAMPLE_CLUSTERS, '/'), 'Daily Core');
  assert.equal(resolveActiveClusterLabel(SAMPLE_CLUSTERS, '/focus'), 'Practice & Wellbeing');
  assert.equal(resolveActiveClusterLabel(SAMPLE_CLUSTERS, '/analytics'), 'Growth & Review');
  assert.equal(resolveActiveClusterLabel(SAMPLE_CLUSTERS, '/settings'), 'Workspace');
  assert.equal(resolveActiveClusterLabel(SAMPLE_CLUSTERS, '/missing'), null);
});

test('isDockSpaceActivationKey detects Spacebar activation cleanly', () => {
  assert.equal(isDockSpaceActivationKey(' '), true);
  assert.equal(isDockSpaceActivationKey('Spacebar'), true);
  assert.equal(isDockSpaceActivationKey('Enter'), false);
});
