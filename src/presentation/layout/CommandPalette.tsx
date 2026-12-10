import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command as Cmdk } from 'cmdk';
import type { Habit } from '../../domain/types';
import { isHabitScheduledOnDate } from '../../domain/habits';
import { Dialog } from '../design-system/primitives';
import type { HudIntensityLevel } from '../design-system/useHudIntensity';
import type { HudNavCluster } from './HudCommandDeck';
import {
  buildPaletteNavigationItems,
  getZeroResultsRescue,
  NAVIGATION_CHORDS,
  PALETTE_ACTIONS,
} from './commandPaletteModel';

const RECENT_STORAGE_KEY = 'vossan:command-palette:recent';
const RECENT_LIMIT = 6;
const GROUP_CLASS =
  'mb-2 [&_[cmdk-group-heading]]:mb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.14em] [&_[cmdk-group-heading]]:text-[var(--ink-secondary)]';

function readRecentItems(): string[] {
  try {
    const stored = sessionStorage.getItem(RECENT_STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navigationGroups: HudNavCluster[];
  pathname: string;
  currentTheme: string;
  onToggleTheme: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  hudIntensity: HudIntensityLevel;
  onChangeHudIntensity: (level: HudIntensityLevel) => void;
  habits: Habit[];
  habitLogs: Array<{ habitId: string; date: string; completed: boolean }>;
  dateKey: string;
  onLogHabit: (habit: Habit, dateKey: string, value: number) => Promise<void>;
  announce: (message: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  navigationGroups,
  pathname,
  currentTheme,
  onToggleTheme,
  soundEnabled,
  onToggleSound,
  hudIntensity,
  onChangeHudIntensity,
  habits,
  habitLogs,
  dateKey,
  onLogHabit,
  announce,
}) => {
  const navigate = useNavigate();
  const [recentIds, setRecentIds] = useState(readRecentItems);
  const [search, setSearch] = useState('');
  const navigationItems = useMemo(
    () => buildPaletteNavigationItems(navigationGroups),
    [navigationGroups],
  );
  const scheduledHabits = useMemo(
    () =>
      habits.filter(
        (habit) =>
          !habit.archived &&
          !habit.paused &&
          isHabitScheduledOnDate(habit, dateKey) &&
          !habitLogs.some((log) => log.habitId === habit.id && log.date === dateKey && log.completed),
      ),
    [dateKey, habitLogs, habits],
  );

  const remember = (id: string) => {
    const next = [id, ...recentIds.filter((recentId) => recentId !== id)].slice(0, RECENT_LIMIT);
    setRecentIds(next);
    try {
      sessionStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Session history is a convenience; palette actions remain available when storage is disabled.
    }
  };

  const visit = (id: string, route: string) => {
    remember(id);
    navigate(route);
    announce(`Navigated to ${route === '/' ? 'Dashboard' : route.slice(1)}.`);
    onClose();
  };

  const selectAction = (id: string) => {
    remember(`action:${id}`);
    const action = PALETTE_ACTIONS.find((item) => item.id === id);
    if (!action) return;
    if ('route' in action && action.route) {
      navigate(action.route);
      announce(`Selected ${action.label}.`);
    } else if (id === 'toggle-theme') {
      onToggleTheme();
      announce(`Theme changed to ${currentTheme === 'dark' ? 'light' : 'dark'}.`);
    } else if (id === 'toggle-sound') {
      onToggleSound();
      announce(`Interface sound ${soundEnabled ? 'muted' : 'enabled'}.`);
    } else if (id.startsWith('hud-')) {
      const level = id.slice(4) as HudIntensityLevel;
      onChangeHudIntensity(level);
      announce(`HUD intensity changed to ${level}.`);
    }
    onClose();
  };

  const selectRecent = (id: string) => {
    if (id.startsWith('route:')) {
      const route = navigationItems.find((item) => `route:${item.to}` === id);
      if (route) visit(id, route.to);
      return;
    }
    if (id.startsWith('action:')) {
      selectAction(id.slice('action:'.length));
      return;
    }
    if (id.startsWith('habit:')) {
      const habit = scheduledHabits.find((item) => `habit:${item.id}` === id);
      if (habit) selectHabit(habit);
    }
  };

  const selectHabit = (habit: Habit) => {
    const id = `habit:${habit.id}`;
    remember(id);
    onClose();
    void onLogHabit(habit, dateKey, habit.targetValue).then(
      () => announce(`${habit.name} completed.`),
      () => announce(`Could not log ${habit.name}.`),
    );
  };

  const recentRoutes = recentIds.flatMap((id) => {
    const route = navigationItems.find((item) => `route:${item.to}` === id);
    return route ? [{ id, label: route.label, description: route.description ?? route.groupLabel }] : [];
  });
  const recentActions = recentIds.flatMap((id) => {
    const action = id.startsWith('action:') && PALETTE_ACTIONS.find((item) => `action:${item.id}` === id);
    return action ? [{ id, label: action.label, description: 'Action' }] : [];
  });
  const recentHabits = recentIds.flatMap((id) => {
    const habit = id.startsWith('habit:') && scheduledHabits.find((item) => `habit:${item.id}` === id);
    return habit ? [{ id, label: habit.name, description: 'Habit' }] : [];
  });
  const recentItems = [...recentRoutes, ...recentActions, ...recentHabits].slice(0, RECENT_LIMIT);

  const activeNavItem = navigationItems.find((item) =>
    item.to === '/' ? pathname === '/' : pathname.startsWith(item.to),
  );
  const rescue = useMemo(
    () => (search.trim() ? getZeroResultsRescue(navigationItems, search) : null),
    [navigationItems, search],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Command palette"
      description="Search routes, actions, and today's scheduled habits."
      maxWidthClass="max-w-2xl"
    >
      <div className="hud-glass hud-scrim -mx-4 -mb-4 overflow-hidden p-1">
        <Cmdk label="Command palette" loop className="text-[var(--ink-primary)]">
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3">
            <span aria-hidden="true" className="hud-caret text-lg text-[var(--accent-primary)]">›</span>
            <Cmdk.Input
              autoFocus
              value={search}
              onValueChange={setSearch}
              aria-label="Command palette search"
              placeholder="Search routes, actions, habits…"
              className="min-h-12 w-full bg-transparent text-sm text-[var(--ink-primary)] outline-none placeholder:text-[var(--ink-muted)]"
            />
            <kbd className="shrink-0 font-mono text-[11px] text-[var(--ink-secondary)]">ESC</kbd>
          </div>
          <Cmdk.List aria-label="Command suggestions" className="max-h-[min(60vh,480px)] overflow-y-auto p-2">
            <Cmdk.Empty className="px-3 py-4 text-left text-sm text-[var(--ink-secondary)]">
              <div className="space-y-3" data-testid="cmdk-zero-results-rescue">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-[var(--ink-secondary)]">
                    No exact match for <strong className="text-[var(--ink-primary)]">“{search}”</strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="vossan-quiet-action px-2 py-0.5 chamfer-xs text-[11px] font-medium"
                  >
                    Clear search
                  </button>
                </div>

                {rescue && rescue.fuzzyMatches.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                      Closest Matches
                    </p>
                    <div className="space-y-1">
                      {rescue.fuzzyMatches.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (item.kind === 'route' && item.route) {
                              visit(item.id, item.route);
                            } else if (item.actionId) {
                              selectAction(item.actionId);
                            }
                          }}
                          className="w-full flex items-center justify-between gap-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] px-3 py-2 text-left hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
                        >
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold text-[var(--ink-primary)] truncate">{item.label}</span>
                            <span className="block text-[11px] text-[var(--ink-secondary)] truncate">{item.description}</span>
                          </span>
                          <span className="font-mono text-[10px] uppercase text-[var(--accent-primary)] shrink-0">Open →</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {rescue && rescue.suggestedActions.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      Quick Actions
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      {rescue.suggestedActions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (item.actionId) selectAction(item.actionId);
                          }}
                          className="vossan-switch px-2.5 py-2 text-left cursor-pointer"
                        >
                          <span className="block text-xs font-medium text-[var(--ink-primary)] truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Cmdk.Empty>

            {recentItems.length > 0 && (
              <Cmdk.Group heading="RECENT" className={GROUP_CLASS}>
                {recentItems.map((item) => (
                  <PaletteRow
                    key={item.id}
                    value={item.id}
                    label={item.label}
                    description={item.description}
                    onSelect={() => selectRecent(item.id)}
                  />
                ))}
              </Cmdk.Group>
            )}

            {navigationGroups.map((group) => (
              <Cmdk.Group key={group.label} heading={group.label.toUpperCase()} className={GROUP_CLASS}>
                {group.items.map((item) => {
                  const chordKey = Object.keys(NAVIGATION_CHORDS).find((key) => NAVIGATION_CHORDS[key] === item.to);
                  return (
                    <PaletteRow
                      key={item.to}
                      value={`route:${item.to}`}
                      keywords={[item.label, item.description ?? '', item.to, group.label]}
                      label={item.label}
                      description={item.description ?? group.label}
                      shortcut={chordKey ? `G ${chordKey.toUpperCase()}` : undefined}
                      active={item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)}
                      onSelect={() => visit(`route:${item.to}`, item.to)}
                    />
                  );
                })}
              </Cmdk.Group>
            ))}

            <Cmdk.Group heading="ACTIONS" className={GROUP_CLASS}>
              {PALETTE_ACTIONS.map((action) => (
                <PaletteRow
                  key={action.id}
                  value={`action:${action.id}`}
                  keywords={[action.label]}
                  label={action.label}
                  description={'route' in action ? action.route : 'Workspace action'}
                  shortcut={action.id === 'toggle-theme' ? 'THEME' : action.id === 'toggle-sound' ? 'SOUND' : undefined}
                  onSelect={() => selectAction(action.id)}
                />
              ))}
            </Cmdk.Group>

            {scheduledHabits.length > 0 && (
              <Cmdk.Group heading="HABITS" className={GROUP_CLASS}>
                {scheduledHabits.map((habit) => (
                  <PaletteRow
                    key={habit.id}
                    value={`habit:${habit.id}`}
                    keywords={[habit.name, habit.category]}
                    label={habit.name}
                    description="Log today's progress"
                    onSelect={() => selectHabit(habit)}
                  />
                ))}
              </Cmdk.Group>
            )}
          </Cmdk.List>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-2 font-mono text-[10px] text-[var(--ink-muted)]">
            <span>
              Current: <strong className="text-[var(--ink-primary)]">{activeNavItem?.label ?? 'Workspace'}</strong>
            </span>
            <span className="hidden sm:inline">↑↓ Move · ↵ Select · ESC Close</span>
          </div>
        </Cmdk>
      </div>
    </Dialog>
  );
};

const PaletteRow: React.FC<{
  value: string;
  label: string;
  description: string;
  shortcut?: string;
  keywords?: string[];
  active?: boolean;
  onSelect: () => void;
}> = ({ value, label, description, shortcut, keywords, active = false, onSelect }) => (
  <Cmdk.Item
    value={value}
    keywords={keywords}
    onSelect={onSelect}
    className="hud-command-palette-row group flex min-h-11 cursor-pointer items-center justify-between gap-3 chamfer-xs border border-transparent px-3 py-1.5 text-sm text-[var(--ink-primary)] aria-selected:border-[var(--accent-primary)]/50 aria-selected:bg-[var(--accent-soft)] aria-selected:shadow-[inset_0_0_20px_var(--accent-soft)]"
  >
    <span className="min-w-0">
      <span className="block truncate font-medium">{label}{active ? ' · Current' : ''}</span>
      <span className="block truncate text-xs text-[var(--ink-secondary)]">{description}</span>
    </span>
    {shortcut && <kbd className="shrink-0 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">{shortcut}</kbd>}
  </Cmdk.Item>
);
