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
export const DailyAffirmationCard: React.FC = () => {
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

  return (
    <ChamferPanel
      chamfer="md"
      brackets
      accentTop
      accentColor="var(--highlight-primary)"
      className="p-3.5 sm:p-4 relative overflow-hidden"
    >
      {/* Subtle animated ambient shimmer line */}
      {!reduced && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 h-[1.5px] w-32"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, var(--highlight-primary) 50%, transparent 100%)',
          }}
          animate={{ x: ['-20%', '480%'] }}
          transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut', repeatDelay: 2.5 }}
        />
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--highlight-primary)]">
              <Sparkles className="w-3.5 h-3.5" />
              Daily Affirmation · AI Coach
            </span>
            {affirmation?.groundedIn && (
              <span className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                · {affirmation.groundedIn}
              </span>
            )}
          </div>

          {affirmation ? (
            <motion.div
              key={affirmation.generatedAt}
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-1"
            >
              <blockquote className="font-display text-sm sm:text-base font-semibold leading-snug text-[var(--ink-primary)]">
                &ldquo;<InlineMarkdown content={affirmation.affirmation} />&rdquo;
              </blockquote>
              <p className="text-xs text-[var(--ink-secondary)]">
                <span className="font-mono uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mr-1.5">
                  Focus Cue:
                </span>
                <InlineMarkdown content={affirmation.focusCue} />
              </p>
            </motion.div>
          ) : (
            <p className="text-sm text-[var(--ink-secondary)]">
              {refreshing
                ? 'Tuning today’s affirmation to your goals and habits...'
                : 'Ready to craft today’s personal affirmation.'}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'New Affirmation'}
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
              <MessageSquare className="w-3.5 h-3.5" />
              Discuss
            </Button>
          )}
        </div>
      </div>
    </ChamferPanel>
  );
};
