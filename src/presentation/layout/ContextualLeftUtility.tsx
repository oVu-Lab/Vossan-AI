import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArrowLeft,
  BarChart3,
  Bell,
  Calendar,
  Camera,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  Dumbbell,
  FileText,
  Filter,
  Globe,
  Palette,
  Play,
  Plus,
  Repeat,
  Settings,
  Shield,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Target,
  Timer,
  User,
  Utensils,
  Wind,
  X,
} from 'lucide-react';
import { useContextualUtility } from '../context/ContextualUtilityContext';
import {
  computeUtilityPanelWidthPx,
  hasRenderableUtilityContent,
  LEFT_UTILITY_DESKTOP_MIN_PX,
  LEFT_UTILITY_WIDE_MIN_PX,
  resolveUtilityPresentationMode,
  selectRailQuickItems,
  type ContextualUtilityConfig,
  type ContextualUtilityItem,
  type ContextualUtilitySection,
  type UtilityIconName,
} from './contextualUtilityModel';
import { playInterfaceSound } from '../design-system/sound';

const ICON_MAP: Record<UtilityIconName, React.ComponentType<{ className?: string }>> = {
  plus: Plus,
  sparkles: Sparkles,
  timer: Timer,
  calendar: Calendar,
  checkSquare: CheckSquare,
  repeat: Repeat,
  target: Target,
  barChart: BarChart3,
  fileText: FileText,
  settings: Settings,
  palette: Palette,
  sliders: Sliders,
  globe: Globe,
  bell: Bell,
  smartphone: Smartphone,
  shield: Shield,
  database: Database,
  user: User,
  dumbbell: Dumbbell,
  utensils: Utensils,
  camera: Camera,
  wind: Wind,
  arrowLeft: ArrowLeft,
  archive: Archive,
  play: Play,
  filter: Filter,
  compass: Compass,
};

function renderUtilityIcon(name?: UtilityIconName, className = 'w-3.5 h-3.5 shrink-0') {
  if (!name) return null;
  const Icon = ICON_MAP[name];
  return Icon ? <Icon className={className} aria-hidden="true" /> : null;
}

function scrollToSectionAnchor(targetId: string, reducedMotion: boolean) {
  const target = document.getElementById(targetId);
  if (!target) return;
  target.scrollIntoView({
    behavior: reducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });
}

function useViewportTier() {
  const readWidth = () => (typeof window === 'undefined' ? LEFT_UTILITY_WIDE_MIN_PX : window.innerWidth);
  const [tierWidth, setTierWidth] = useState<number>(readWidth);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqDesktop = window.matchMedia(`(min-width: ${LEFT_UTILITY_DESKTOP_MIN_PX}px)`);
    const mqWide = window.matchMedia(`(min-width: ${LEFT_UTILITY_WIDE_MIN_PX}px)`);

    const sync = () => setTierWidth(window.innerWidth);
    sync();

    mqDesktop.addEventListener('change', sync);
    mqWide.addEventListener('change', sync);
    return () => {
      mqDesktop.removeEventListener('change', sync);
      mqWide.removeEventListener('change', sync);
    };
  }, []);

  return tierWidth;
}

const SUMMARY_ACCENT_COLOR: Record<string, string> = {
  cyan: 'var(--accent-primary)',
  amber: 'var(--highlight-primary)',
  emerald: 'var(--signal-emerald)',
  coral: 'var(--signal-coral)',
};

const UtilitySectionDisclosure: React.FC<{
  section: ContextualUtilitySection;
  compactTouch?: boolean;
}> = ({ section, compactTouch = false }) => {
  const [open, setOpen] = useState(section.defaultOpen ?? true);

  return (
    <section className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/45">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 px-2 text-left font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)] cursor-pointer ${
          compactTouch ? 'min-h-[36px] py-1.5' : 'min-h-[24px] py-1'
        }`}
      >
        <span className="truncate">{section.title ?? 'Details'}</span>
        <ChevronRight
          className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className={`border-t border-[var(--border-subtle)] px-2 ${compactTouch ? 'py-2' : 'py-1.5'}`}>
          {section.content}
        </div>
      )}
    </section>
  );
};

interface UtilityPanelBodyProps {
  config: ContextualUtilityConfig;
  reducedMotion: boolean;
  compactTouch?: boolean;
  onItemInvoked?: () => void;
}

const UtilityPanelBody: React.FC<UtilityPanelBodyProps> = ({
  config,
  reducedMotion,
  compactTouch = false,
  onItemInvoked,
}) => {
  const handleSelectAction = (item: Extract<ContextualUtilityItem, { kind: 'action' }>) => {
    if (item.disabled) return;
    playInterfaceSound('toggle');
    item.onSelect();
    onItemInvoked?.();
  };

  const handleSelectAnchor = (targetId: string) => {
    playInterfaceSound('toggle');
    scrollToSectionAnchor(targetId, reducedMotion);
    onItemInvoked?.();
  };

  const rowHeightClass = compactTouch ? 'min-h-[38px] py-1.5 px-2.5' : 'min-h-[26px] py-1 px-2';
  const chipHeightClass = compactTouch ? 'min-h-[34px] px-2.5 py-1' : 'min-h-[24px] px-2 py-0.5';

  return (
    <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pr-0.5">
      {config.summary && config.summary.length > 0 && (
        <div
          className={`grid gap-1.5 ${config.summary.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}
          aria-label="Context summary"
        >
          {config.summary.map((stat) => (
            <div
              key={stat.label}
              className="min-w-0 px-2 py-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/75"
            >
              <p className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)] truncate">
                {stat.label}
              </p>
              <p
                className="font-mono text-[11px] font-semibold tabular-nums leading-tight mt-0.5 truncate"
                style={{ color: stat.accent ? SUMMARY_ACCENT_COLOR[stat.accent] : 'var(--ink-primary)' }}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {config.sections && config.sections.length > 0 && (
        <div className="space-y-1.5">
          {config.sections.map((section) => (
            <UtilitySectionDisclosure
              key={section.id}
              section={section}
              compactTouch={compactTouch}
            />
          ))}
        </div>
      )}

      {config.groups.map((group) => {
        if (group.items.length === 0) return null;
        const isChips = group.layout === 'chips';

        return (
          <div key={group.id} className="space-y-1">
            {group.title && (
              <p className="font-mono text-[11px] uppercase tracking-[0.13em] text-[var(--ink-secondary)] px-0.5">
                SYS // {group.title}
              </p>
            )}

            <div className={isChips ? 'flex flex-wrap gap-1' : 'flex flex-col gap-1'}>
              {group.items.map((item) => {
                if (item.kind === 'link') {
                  return (
                    <Link
                      key={item.id}
                      to={item.to}
                      onClick={() => {
                        playInterfaceSound('toggle');
                        onItemInvoked?.();
                      }}
                      aria-current={item.active ? 'page' : undefined}
                      className={`inline-flex items-center gap-1.5 chamfer-xs text-left text-[11px] font-medium leading-tight focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] focus-visible:outline-offset-1 ${
                        isChips ? chipHeightClass : `${rowHeightClass} w-full`
                      } ${item.active ? 'hud-left-utility-item-active font-semibold' : 'hud-left-utility-item'}`}
                    >
                      {renderUtilityIcon(item.icon, 'w-3 h-3 shrink-0 opacity-85')}
                      <span className="truncate">{item.label}</span>
                      {item.hint && !isChips && (
                        <span className="ml-auto font-mono text-[9px] text-[var(--ink-muted)] shrink-0">
                          {item.hint}
                        </span>
                      )}
                    </Link>
                  );
                }

                if (item.kind === 'anchor') {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectAnchor(item.targetId)}
                      className={`inline-flex items-center gap-1.5 chamfer-xs text-left text-[11px] font-medium leading-tight cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] focus-visible:outline-offset-1 ${
                        isChips ? chipHeightClass : `${rowHeightClass} w-full`
                      } hud-left-utility-item`}
                    >
                      {renderUtilityIcon(item.icon, 'w-3 h-3 shrink-0 opacity-80')}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                }

                const isPrimary = item.emphasis === 'primary';
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    aria-pressed={item.active}
                    onClick={() => handleSelectAction(item)}
                    className={`inline-flex items-center gap-1.5 chamfer-xs text-left text-[11px] font-medium leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] focus-visible:outline-offset-1 ${
                      isChips ? chipHeightClass : `${rowHeightClass} w-full`
                    } ${
                      item.disabled
                        ? 'opacity-45 cursor-not-allowed border border-[var(--border-subtle)] text-[var(--ink-muted)]'
                        : isPrimary
                          ? 'cursor-pointer bg-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold hover:bg-[var(--accent-hover)] border border-[var(--accent-primary)]'
                          : item.active
                            ? 'cursor-pointer hud-left-utility-item-active font-semibold'
                            : 'cursor-pointer hud-left-utility-item'
                    }`}
                  >
                    {renderUtilityIcon(item.icon, 'w-3 h-3 shrink-0')}
                    <span className="truncate">{isChips && item.shortLabel ? item.shortLabel : item.label}</span>
                    {item.hint && !isChips && (
                      <span
                        className={`ml-auto font-mono text-[9px] shrink-0 ${
                          isPrimary ? 'text-[var(--accent-ink)]/80' : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {item.hint}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface ContextualLeftUtilityProps {
  dockHeight: number;
  reducedMotion: boolean;
  effectsPanelBoot: boolean;
}

/**
 * Contextual left utility layer for desktop viewports (>= 1024px).
 * - On wide desktop (>= 1536px), docks cleanly in flex flow beside HudViewport
 *   (zero overlap at any width) with a collapse-to-rail toggle.
 * - On standard desktop (1024px–1535px), docks as a slim 38px chamfered icon
 *   rail in flex flow, expanding into an opaque scrim-backed command drawer on
 *   demand (Escape / click-outside dismiss, zero text bleed-through).
 * - Renders nothing when the active route has no contextual utility content.
 */
export const ContextualLeftUtility: React.FC<ContextualLeftUtilityProps> = ({
  dockHeight,
  reducedMotion,
  effectsPanelBoot,
}) => {
  const { config } = useContextualUtility();
  const location = useLocation();
  const viewportWidth = useViewportTier();
  const [wideCollapsed, setWideCollapsed] = useState(false);
  const [compactExpanded, setCompactExpanded] = useState(false);

  const visible = hasRenderableUtilityContent(config, location.pathname);

  useEffect(() => {
    setCompactExpanded(false);
  }, [location.pathname]);

  const mode = resolveUtilityPresentationMode({
    viewportWidth,
    wideCollapsed,
    compactExpanded,
  });

  useEffect(() => {
    if (mode !== 'desktop_overlay') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCompactExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  const quickRailItems = useMemo(() => selectRailQuickItems(config, 5), [config]);

  const handleToggleExpand = useCallback(() => {
    playInterfaceSound('toggle');
    if (viewportWidth >= LEFT_UTILITY_WIDE_MIN_PX) {
      setWideCollapsed((prev) => !prev);
    } else {
      setCompactExpanded((prev) => !prev);
    }
  }, [viewportWidth]);

  if (mode === 'mobile_menu' || !visible || !config) return null;

  const panelWidth = computeUtilityPanelWidthPx(viewportWidth);
  const isOverlayMode = mode === 'desktop_overlay';
  const isDockedPanel = mode === 'desktop_panel';

  const renderExpandedCard = (overlay: boolean) => (
    <div
      className={`pointer-events-auto relative ${
        overlay ? 'hud-left-utility-overlay' : 'hud-left-utility-surface'
      } ${effectsPanelBoot ? 'hud-power-on' : ''} chamfer-sm p-2.5 flex flex-col gap-2 max-h-full min-h-0 overflow-hidden`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-4 h-[2px]"
        style={{
          background: 'linear-gradient(90deg, rgba(235, 242, 255, 0.72) 0%, rgba(235, 242, 255, 0.14) 68%, transparent 100%)',
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-3 bottom-3 w-[2px] bg-[var(--border-strong)] opacity-75"
      />

      <div className="flex shrink-0 items-start justify-between gap-1.5 pb-1.5 border-b border-[var(--border-subtle)]">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-primary)] truncate leading-tight">
            <span aria-hidden="true" className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)] shadow-[0_0_6px_var(--accent-primary)] shrink-0" />
            <span className="truncate">SYS // {config.title}</span>
          </p>
          {config.subtitle && (
            <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5 leading-tight">
              {config.subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleToggleExpand}
          aria-label={overlay ? 'Close contextual tools' : 'Collapse contextual tools'}
          title={overlay ? 'Close' : 'Collapse to rail'}
          className="mecha-keycap shrink-0 flex items-center justify-center w-6 h-6 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
        >
          {overlay ? (
            <X className="w-3 h-3" aria-hidden="true" />
          ) : (
            <ChevronLeft className="w-3 h-3" aria-hidden="true" />
          )}
        </button>
      </div>

      <UtilityPanelBody
        config={config}
        reducedMotion={reducedMotion}
        onItemInvoked={overlay ? () => setCompactExpanded(false) : undefined}
      />
    </div>
  );

  const renderSlimRail = () => (
    <div className={`pointer-events-auto relative hud-left-utility-surface ${effectsPanelBoot ? 'hud-power-on' : ''} chamfer-xs py-2 px-1 flex flex-col items-center gap-1.5`}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-1.5 h-[2px] bg-[var(--ink-secondary)] opacity-85"
      />
      <button
        type="button"
        onClick={handleToggleExpand}
        aria-label={`Expand ${config.title} tools`}
        aria-expanded={false}
        title={`Expand ${config.title}`}
        className="mecha-keycap flex items-center justify-center w-6 h-6 text-[var(--accent-strong)] dark:text-[var(--accent-primary)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
      >
        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {quickRailItems.length > 0 && (
        <span aria-hidden="true" className="w-4 h-[1px] bg-[var(--border-strong)] opacity-60 my-0.5" />
      )}

      {quickRailItems.map((item) => {
        if (item.kind === 'link') {
          return (
            <Link
              key={item.id}
              to={item.to}
              onClick={() => playInterfaceSound('toggle')}
              aria-label={item.label}
              title={item.label}
              className={`mecha-keycap flex items-center justify-center w-6 h-6 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] ${
                item.active ? '!border-[var(--accent-primary)] !text-[var(--accent-primary)]' : ''
              }`}
            >
              {renderUtilityIcon(item.icon, 'w-3.5 h-3.5')}
            </Link>
          );
        }

        if (item.kind === 'anchor') {
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                playInterfaceSound('toggle');
                scrollToSectionAnchor(item.targetId, reducedMotion);
              }}
              aria-label={item.label}
              title={item.label}
              className="mecha-keycap flex items-center justify-center w-6 h-6 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
            >
              {renderUtilityIcon(item.icon, 'w-3.5 h-3.5')}
            </button>
          );
        }

        const isPrimary = item.emphasis === 'primary';
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              playInterfaceSound('toggle');
              item.onSelect();
            }}
            aria-label={item.label}
            title={item.label}
            className={`flex items-center justify-center w-6 h-6 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] ${
              isPrimary
                ? 'chamfer-xs bg-[var(--accent-primary)] text-[#F5F9FF] hover:bg-[var(--accent-hover)] shadow-[0_0_10px_var(--accent-glow)]'
                : item.active
                  ? 'mecha-keycap !border-[var(--accent-primary)] !text-[var(--accent-primary)]'
                  : 'mecha-keycap'
            }`}
          >
            {renderUtilityIcon(item.icon, 'w-3.5 h-3.5')}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      {/* In-flow docked slot: wide desktop panel or slim rail (zero overlap with HudViewport) */}
      <aside
        aria-label={`${config.title} contextual tools`}
        data-testid={isOverlayMode ? 'contextual-left-utility-slot' : 'contextual-left-utility'}
        data-mode={mode}
        style={{ width: isDockedPanel ? `${panelWidth}px` : '36px' }}
        className="hidden lg:flex shrink-0 flex-col justify-center self-stretch min-h-0"
      >
        {isDockedPanel ? renderExpandedCard(false) : !isOverlayMode ? renderSlimRail() : null}
      </aside>

      {/* On-demand opaque command drawer for standard desktop (1024px–1535px) */}
      <AnimatePresence>
        {isOverlayMode && (
          <React.Fragment key={`left-utility-overlay-${config.id}`}>
            <motion.div
              aria-hidden="true"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0.01 : 0.14 }}
              onClick={() => setCompactExpanded(false)}
              className="hidden lg:block fixed inset-0 z-30 bg-black/48"
            />
            <motion.aside
              aria-label={`${config.title} contextual tools`}
              data-testid="contextual-left-utility"
              data-mode={mode}
              initial={reducedMotion ? false : { opacity: 0, x: -12 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
              transition={{ duration: reducedMotion ? 0.01 : 0.16, ease: [0.2, 0.8, 0.2, 1] }}
              style={{
                top: '38px',
                bottom: `calc(${dockHeight}px + 10px)`,
                width: `${panelWidth}px`,
              }}
              className="hidden lg:flex fixed left-2.5 z-40 flex-col justify-center pointer-events-none"
            >
              {renderExpandedCard(true)}
            </motion.aside>
          </React.Fragment>
        )}
      </AnimatePresence>
    </>
  );
};

interface ContextualUtilityHeaderTriggerProps {
  reducedMotion: boolean;
  showOnDesktop?: boolean;
  effectsPanelBoot?: boolean;
}

/**
 * Compact header button + chamfered contextual menu for mobile & tablet (< 1024px),
 * or all viewports when Legacy Navigation replaces the HUD contextual rail.
 */
export const ContextualUtilityHeaderTrigger: React.FC<ContextualUtilityHeaderTriggerProps> = ({
  reducedMotion,
  showOnDesktop = false,
  effectsPanelBoot = true,
}) => {
  const { config, mobileMenuOpen, setMobileMenuOpen } = useContextualUtility();
  const location = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);

  const visible = hasRenderableUtilityContent(config, location.pathname);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, setMobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [mobileMenuOpen, setMobileMenuOpen]);

  if (!visible || !config) return null;

  return (
    <div ref={containerRef} className={showOnDesktop ? 'relative' : 'relative lg:hidden'}>
      <button
        type="button"
        onClick={() => {
          playInterfaceSound('toggle');
          setMobileMenuOpen((prev) => !prev);
        }}
        aria-expanded={mobileMenuOpen}
        aria-haspopup="menu"
        aria-label={`${config.title} contextual tools`}
        data-testid="contextual-utility-mobile-trigger"
        className={`flex h-[22px] items-center gap-1 px-1.5 chamfer-xs border text-[10px] font-mono uppercase tracking-[0.08em] transition-colors cursor-pointer ${
          mobileMenuOpen
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
            : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
        }`}
      >
        <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Tools</span>
      </button>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            role="region"
            aria-label={`${config.title} tools menu`}
            data-testid="contextual-utility-mobile-menu"
            initial={reducedMotion ? false : { opacity: 0, y: -4 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.14 }}
            style={{ position: 'fixed', zIndex: 40, maxHeight: 'calc(100dvh - 46px)' }}
            className={`left-2 right-2 sm:left-auto sm:right-3 top-[44px] sm:w-[280px] flex flex-col hud-left-utility-overlay hud-glass hud-scrim ${effectsPanelBoot ? 'hud-power-on' : ''} chamfer-sm p-3`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--border-subtle)]">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] truncate">
                  {config.title}
                </p>
                {config.subtitle && (
                  <p className="text-[11px] text-[var(--ink-muted)] truncate">{config.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close contextual tools"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="min-h-0 flex-1">
              <UtilityPanelBody
                config={config}
                reducedMotion={reducedMotion}
                compactTouch
                onItemInvoked={() => setMobileMenuOpen(false)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
