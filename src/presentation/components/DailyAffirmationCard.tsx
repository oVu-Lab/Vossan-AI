import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { MessageSquare, RefreshCw, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toDateKey } from '../../domain/dates';
import { useApp } from '../context/AppContext';
import { ChamferPanel } from '../design-system/hud';
import { useReducedMotionSafe } from '../design-system/motion';
import { Button, InlineMarkdown } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';

/**
 * Daily Affirmation telemetry card powered by Meridian's AI Coach.
 * Automatically generates and caches one grounded affirmation per local date,
 * with tactile refresh and a direct reflection launch into AI Coach.
 */
export const DailyAffirmationCard: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { data, refreshDailyAffirmation } = useApp();
  const navigate = useNavigate();
  const reduced = useReducedMotionSafe();
  const [refreshing, setRefreshing] = useState(false);
  const autoLoadedRef = useRef(false);

  const today = toDateKey();
  const affirmation = data?.dailyAffirmation && data.dailyAffirmation.date === today ? data.dailyAffirmation : null;

  useEffect(() => {
    if (!data || affirmation || autoLoadedRef.current) return;
    autoLoadedRef.current = true;
    setRefreshing(true);
    refreshDailyAffirmation(false)
      .catch(() => {
        // Fallback already handled inside CalibrationService
      })
      .finally(() => setRefreshing(false));
  }, [data, affirmation, refreshDailyAffirmation]);

  const handleRefresh = async () => {
    if (refreshing) return;
    playInterfaceSound('toggle');
    setRefreshing(true);
    try {
      await refreshDailyAffirmation(true);
      playInterfaceSound('complete');
    } finally {
      setRefreshing(false);
    }
  };

  if (compact) {
    return (
      <div className="relative w-full space-y-2 pt-0.5">
        <div className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--highlight-primary)]">
          <Sparkles className="w-3 h-3 shrink-0" />
          <span>Today&apos;s Cue</span>
        </div>

        {affirmation ? (
          <motion.p
            key={affirmation.generatedAt}
            initial={reduced ? false : { opacity: 0, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="font-display text-[11.5px] font-semibold text-[var(--ink-primary)] leading-relaxed break-words"
          >
            &ldquo;<InlineMarkdown content={affirmation.affirmation} />&rdquo;
          </motion.p>
        ) : (
          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
            {refreshing ? 'Tuning today’s affirmation...' : 'Ready to craft today’s personal affirmation.'}
          </p>
        )}

        {affirmation && (
          <p className="text-[10.5px] text-[var(--ink-secondary)] leading-snug break-words">
            <span className="font-mono uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mr-1">
              Focus:
            </span>
            <InlineMarkdown content={affirmation.focusCue} />
          </p>
        )}

        <div className="flex items-center gap-1.5 pt-1.5 border-t border-[var(--border-subtle)]">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="flex-1 !min-h-[26px] !px-2 !text-[10.5px]"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Tuning...' : 'Refresh'}
          </Button>
          {affirmation && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="flex-1 !min-h-[26px] !px-2 !text-[10.5px]"
              onClick={() =>
                navigate('/coach', {
                  state: {
                    initialPrompt: `Help me apply today's affirmation to my day: "${affirmation.affirmation}" (Focus cue: ${affirmation.focusCue})`,
                  },
                })
              }
            >
              <MessageSquare className="w-3 h-3" />
              Discuss
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <ChamferPanel
      chamfer="sm"
      accentTop
      accentColor="var(--highlight-primary)"
      className="w-full px-3 py-2 relative overflow-hidden"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--highlight-primary)] shrink-0">
              <Sparkles className="w-3 h-3" />
              Daily Affirmation
            </span>
            {affirmation ? (
              <motion.span
                key={affirmation.generatedAt}
                initial={reduced ? false : { opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="font-display text-xs font-semibold text-[var(--ink-primary)] leading-snug"
              >
                &ldquo;<InlineMarkdown content={affirmation.affirmation} />&rdquo;
              </motion.span>
            ) : (
              <span className="text-xs text-[var(--ink-secondary)]">
                {refreshing ? 'Tuning today’s affirmation...' : 'Ready to craft today’s personal affirmation.'}
              </span>
            )}
          </div>
          {affirmation && (
            <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 truncate">
              <span className="font-mono uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mr-1">
                Focus:
              </span>
              <InlineMarkdown content={affirmation.focusCue} />
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
          {affirmation && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                navigate('/coach', {
                  state: {
                    initialPrompt: `Help me apply today's affirmation to my day: "${affirmation.affirmation}" (Focus cue: ${affirmation.focusCue})`,
                  },
                })
              }
            >
              <MessageSquare className="w-3 h-3" />
              Discuss
            </Button>
          )}
        </div>
      </div>
    </ChamferPanel>
  );
};
