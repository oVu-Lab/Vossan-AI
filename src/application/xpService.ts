import { getDateKeyInTimezone, getDefaultTimezone, resolveTimezone } from '../domain/dates';
import { calculateLevelInfo, getXpForAction, type LevelInfo } from '../domain/gamification';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
import type {
  AchievementDefinition,
  BreathingSession,
  DaySessionRecord,
  FocusSession,
  Goal,
  HabitLog,
  MealEntry,
  Reflection,
  RewardSourceType,
  SocialSession,
  Task,
  UserAchievement,
  WorkoutSession,
  XPRewardRecord,
  XPSystemMeta,
} from '../domain/types';
import {
  applyImmediateCommitActivation,
  applyReversibleXpReversal,
  buildHabitRewardEntityKey,
  buildLegacyMigrationRecords,
  buildRewardId,
  buildRewardIdempotencyKey,
  computeCommittedXp,
  computeXPProgressionSummary,
  evaluateCommittedAchievements,
  evaluateCommittedStreakMilestones,
  isRewardStillValid,
  type LiveEntitiesForValidation,
  type StreakMilestoneAward,
} from '../domain/xpLedger';
import type {
  AtomicXpTx,
  DayCloseResult,
  ReconcileSessionsResult,
  XPLedgerRepositoryPort,
  XPMutationOutcome,
  XPMutationResult,
  XPServicePort,
  XPSyncServicePort,
} from './ports';

export interface XPServiceOptions {
  /** Optional clock provider for deterministic timezone / DST / midnight testing */
  nowProvider?: () => Date;
  /** Optional hook executed between Phase 1 ('closing') and Phase 2 ('closed') to test crash recovery */
  onBeforePhase2Commit?: (dayId: string, closingRunId: string) => Promise<void> | void;
  /** Optional cross-tab invalidation publisher (BroadcastChannel adapter) */
  syncService?: XPSyncServicePort;
}

/**
 * Optional cross-tab Web Lock coordination helper for two-phase day settlement.
 * IndexedDB atomic transactions remain the authoritative serialization boundary;
 * this lock simply reduces redundant concurrent Phase 1/2 work when supported.
 */
async function withOptionalCrossTabLock<T>(lockName: string, fn: () => Promise<T>): Promise<T> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const locks = (nav as { locks?: { request?: <R>(name: string, cb: () => Promise<R>) => Promise<R> } } | undefined)
    ?.locks;
  if (locks && typeof locks.request === 'function') {
    try {
      return await locks.request(lockName, fn);
    } catch {
      // Fall back cleanly if Web Locks are unavailable or restricted in the context
    }
  }
  return fn();
}

export class XPService implements XPServicePort {
  private readonly repo: XPLedgerRepositoryPort;
  private readonly options: XPServiceOptions;
  private readonly syncService?: XPSyncServicePort;
  /** In-process FIFO async queue layered over atomic IndexedDB transactions */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(repo: XPLedgerRepositoryPort, options: XPServiceOptions = {}) {
    this.repo = repo;
    this.options = options;
    this.syncService = options.syncService;
  }

  private now(explicitNow?: Date): Date {
    return explicitNow ?? (this.options.nowProvider ? this.options.nowProvider() : new Date());
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async resolveContext(tx: AtomicXpTx, nowDate: Date) {
    const prefs = await tx.getPreferences();
    const timeZone = resolveTimezone(prefs.timeZone ?? getDefaultTimezone());
    const activeDayId = getDateKeyInTimezone(nowDate, timeZone);
    return { prefs, timeZone, activeDayId, nowIso: nowDate.toISOString() };
  }

  private async loadLiveEntities(tx: AtomicXpTx): Promise<LiveEntitiesForValidation> {
    const [
      habits,
      habitLogs,
      tasks,
      goals,
      milestones,
      challenges,
      focusSessions,
      workoutSessions,
      reflections,
      socialSessions,
      breathingSessions,
      meals,
    ] = await Promise.all([
      tx.getAllHabits(),
      tx.getAllHabitLogs(),
      tx.getAllTasks(),
      tx.getAllGoals(),
      tx.getAllMilestones(),
      tx.getAllChallenges(),
      tx.getAllFocusSessions(),
      tx.getAllWorkoutSessions(),
      tx.getAllReflections(),
      tx.getAllSocialSessions(),
      tx.getAllBreathingSessions(),
      tx.getAllMeals(),
    ]);

    return {
      habits,
      habitLogs,
      tasks,
      goals,
      milestones,
      challenges,
      focusSessions,
      workoutSessions,
      reflections,
      socialSessions,
      breathingSessions,
      meals,
    };
  }

  /**
   * Option B XP Minting Policy:
   * - Same-day completions ALWAYS earn real-time committed XP, even after Daily Debrief
   *   (`daySession.status === 'closed'` is a non-blocking ceremony marker).
   * - Historical backfill (`sessionDayId < activeDayId`) still saves the entity cleanly
   *   without minting retroactive XP.
   * - Transient mid-settlement (`status === 'closing'`) defers minting until settled.
   */
  private async isSessionOpenForXp(
    tx: AtomicXpTx,
    sessionDayId: string,
    activeDayId: string,
  ): Promise<boolean> {
    if (sessionDayId < activeDayId) {
      return false;
    }
    const daySession = await tx.getDaySession(sessionDayId);
    if (daySession && daySession.status === 'closing') {
      return false;
    }
    return true;
  }

  private async syncProfileCommittedXpInTx(tx: AtomicXpTx, nowIso: string): Promise<number> {
    const [allRewards, profile] = await Promise.all([tx.getAllRewards(), tx.getProfile()]);
    const committedXp = computeCommittedXp(allRewards);
    if (profile.xp !== committedXp) {
      await tx.putProfile({
        ...profile,
        xp: committedXp,
        updatedAt: nowIso,
      });
    }
    return committedXp;
  }

  private async activateRewardInTx(
    tx: AtomicXpTx,
    params: {
      sourceType: RewardSourceType;
      sourceEntityId: string;
      sessionDayId: string;
      activeDayId: string;
      xpAmount: number;
      label: string;
      nowIso: string;
    },
  ): Promise<{ outcome: XPMutationOutcome; xpDelta: number; reward: XPRewardRecord | null }> {
    const idempotencyKey = buildRewardIdempotencyKey(params.sourceType, params.sourceEntityId);
    const existing = await tx.getRewardByKey(idempotencyKey);

    if (existing?.status === 'committed') {
      return { outcome: 'already_committed', xpDelta: 0, reward: existing };
    }

    const canMint = await this.isSessionOpenForXp(tx, params.sessionDayId, params.activeDayId);
    if (!canMint) {
      return { outcome: 'closed_day_no_xp', xpDelta: 0, reward: existing ?? null };
    }

    const result = applyImmediateCommitActivation(existing, {
      sourceType: params.sourceType,
      sourceEntityId: params.sourceEntityId,
      idempotencyKey,
      sessionDayId: params.sessionDayId,
      xpAmount: params.xpAmount,
      label: params.label,
      nowIso: params.nowIso,
    });

    if (result.changed && result.record) {
      await tx.putReward(result.record);
      await this.syncProfileCommittedXpInTx(tx, params.nowIso);
    }

    const outcomeMap: Record<typeof result.reason, XPMutationOutcome> = {
      created: 'committed_created',
      reactivated: 'committed_reactivated',
      already_pending: 'already_pending',
      already_committed: 'already_committed',
      zero_amount: 'no_xp_change',
    };

    return {
      outcome: outcomeMap[result.reason],
      xpDelta: result.xpDelta,
      reward: result.record,
    };
  }

  private async reverseRewardInTx(
    tx: AtomicXpTx,
    sourceType: RewardSourceType,
    sourceEntityId: string,
    nowIso: string,
  ): Promise<{ outcome: XPMutationOutcome; xpDelta: number; reward: XPRewardRecord | null }> {
    const idempotencyKey = buildRewardIdempotencyKey(sourceType, sourceEntityId);
    const existing = await tx.getRewardByKey(idempotencyKey);
    const result = applyReversibleXpReversal(existing, nowIso);

    if (result.changed && result.record) {
      await tx.putReward(result.record);
      await this.syncProfileCommittedXpInTx(tx, nowIso);
    }

    if (result.reason === 'reversed') {
      return { outcome: 'committed_reversed', xpDelta: result.xpDelta, reward: result.record };
    }
    if (result.reason === 'already_committed') {
      return { outcome: 'already_committed', xpDelta: 0, reward: result.record };
    }
    return { outcome: 'no_xp_change', xpDelta: 0, reward: result.record };
  }

  private async buildMutationResult(
    txResult: { outcome: XPMutationOutcome; xpDelta: number; reward: XPRewardRecord | null },
    nowDate: Date,
  ): Promise<XPMutationResult> {
    const snapshot = await this.repo.loadAll();
    const tz = resolveTimezone(snapshot.preferences.timeZone ?? getDefaultTimezone());
    const activeDayId = getDateKeyInTimezone(nowDate, tz);
    const summary = computeXPProgressionSummary({
      ledger: snapshot.xpLedger,
      daySessions: snapshot.daySessions,
      activeDayId,
      timeZone: tz,
      fallbackProfileXp: snapshot.profile.xp,
    });

    // Publish lightweight invalidation notification strictly AFTER committed IndexedDB tx
    if (this.syncService) {
      const affectedDayId = txResult.reward?.sessionDayId ?? activeDayId;
      const ledgerRevision = txResult.reward?.updatedAt ?? nowDate.toISOString();
      if (
        txResult.outcome === 'committed_created' ||
        txResult.outcome === 'committed_reactivated' ||
        txResult.outcome === 'pending_created' ||
        txResult.outcome === 'pending_reactivated'
      ) {
        this.syncService.publish({
          eventType: 'XP_REWARD_ACTIVATED',
          affectedDayId,
          entityId: txResult.reward?.sourceEntityId,
          rewardId: txResult.reward?.id,
          ledgerRevision,
        });
      } else if (txResult.outcome === 'committed_reversed' || txResult.outcome === 'pending_reversed') {
        this.syncService.publish({
          eventType: 'XP_REWARD_REVERSED',
          affectedDayId,
          entityId: txResult.reward?.sourceEntityId,
          rewardId: txResult.reward?.id,
          ledgerRevision,
        });
      }
    }

    return {
      outcome: txResult.outcome,
      xpDelta: txResult.xpDelta,
      reward: txResult.reward,
      summary,
      snapshot,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* Session Reconciliation & Two-Phase Durable Day Closure                   */
  /* ------------------------------------------------------------------------ */

  async reconcileSessions(explicitNow?: Date): Promise<ReconcileSessionsResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const nowIso = nowDate.toISOString();

      // Step 1: Ensure legacy migration & inspect pending/interrupted days atomically
      const prep = await this.repo.runAtomicXpMutation(async (tx) => {
        const { timeZone, activeDayId } = await this.resolveContext(tx, nowDate);
        const existingMeta = await tx.getXpMeta();
        let migratedLegacy = false;

        if (!existingMeta) {
          const [profile, existingLedger, userAchievements, entities] = await Promise.all([
            tx.getProfile(),
            tx.getAllRewards(),
            tx.getUserAchievements(),
            this.loadLiveEntities(tx),
          ]);
          const migration = buildLegacyMigrationRecords({
            profileXp: profile.xp,
            entities,
            userAchievements,
            existingLedger,
            existingMeta: null,
            timeZone,
            nowIso,
          });
          if (migration.newRecords.length > 0) {
            await tx.bulkPutRewards(migration.newRecords);
          }
          await tx.putXpMeta(migration.meta);
          if (profile.xp !== migration.authoritativeCommittedXp) {
            await tx.putProfile({
              ...profile,
              xp: migration.authoritativeCommittedXp,
              updatedAt: nowIso,
            });
          }
          migratedLegacy = migration.newRecords.length > 0;
        } else if (existingMeta.lastActiveDayId !== activeDayId || existingMeta.lastTimeZone !== timeZone) {
          await tx.putXpMeta({
            ...existingMeta,
            lastActiveDayId: activeDayId,
            lastTimeZone: timeZone,
            updatedAt: nowIso,
          });
        }

        const [allRewards, allSessions] = await Promise.all([
          tx.getAllRewards(),
          tx.getAllDaySessions(),
        ]);

        const interruptedDayIds = allSessions
          .filter((s) => s.status === 'closing')
          .map((s) => s.dayId);

        const unclosedPastDays = new Set<string>(interruptedDayIds);
        for (const r of allRewards) {
          if (r.status === 'pending' && r.sessionDayId < activeDayId) {
            unclosedPastDays.add(r.sessionDayId);
          }
        }

        return {
          timeZone,
          activeDayId,
          migratedLegacy,
          interruptedDayIds,
          daysToClose: Array.from(unclosedPastDays).sort(),
        };
      });

      // Step 2: Close interrupted and missed past days chronologically
      const closedDays: DayCloseResult[] = [];
      let leveledUp = false;
      let newPermanentLevel: LevelInfo | null = null;

      for (const dayId of prep.daysToClose) {
        const res = await this.closeDaySessionInternal(dayId, nowDate, { includeDebriefBonus: false });
        closedDays.push(res);
        if (res.leveledUp) {
          leveledUp = true;
          newPermanentLevel = res.newPermanentLevel;
        }
      }

      const snapshot = await this.repo.loadAll();
      const summary = computeXPProgressionSummary({
        ledger: snapshot.xpLedger,
        daySessions: snapshot.daySessions,
        activeDayId: prep.activeDayId,
        timeZone: prep.timeZone,
        fallbackProfileXp: snapshot.profile.xp,
      });

      const settledDuringReconcile = closedDays.some((d) => !d.alreadyClosed);
      if (this.syncService && (settledDuringReconcile || prep.migratedLegacy)) {
        this.syncService.publish({
          eventType: 'XP_RECONCILIATION_COMPLETED',
          affectedDayId: prep.activeDayId,
          ledgerRevision: snapshot.xpMeta?.updatedAt ?? nowIso,
        });
      }

      return {
        closedDays,
        recoveredInterruptedDays: prep.interruptedDayIds,
        migratedLegacy: prep.migratedLegacy,
        activeDayId: prep.activeDayId,
        timeZone: prep.timeZone,
        leveledUp,
        newPermanentLevel,
        summary,
        snapshot,
      };
    });
  }

  async closeDaySession(targetDayId?: string, explicitNow?: Date): Promise<DayCloseResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      let resolvedDayId = targetDayId;

      if (!resolvedDayId) {
        resolvedDayId = await this.repo.runAtomicXpMutation(async (tx) => {
          const { activeDayId } = await this.resolveContext(tx, nowDate);
          return activeDayId;
        });
      }

      return this.closeDaySessionInternal(resolvedDayId, nowDate, { includeDebriefBonus: true });
    });
  }

  /**
   * Two-phase durable, idempotent day closure:
   * - Phase 1 atomically records `status: 'closing'` with a unique `closingRunId`.
   * - Phase 2 atomically validates every pending reward for `dayId`, commits valid rewards,
   *   reverses invalid ones, evaluates committed-only achievements & streak milestones,
   *   recomputes `profile.xp` strictly from committed ledger totals, updates `lastCelebratedLevel`,
   *   and marks the day session `status: 'closed'`.
   */
  private async closeDaySessionInternal(
    dayId: string,
    nowDate: Date,
    options: { includeDebriefBonus?: boolean } = {},
  ): Promise<DayCloseResult> {
    return withOptionalCrossTabLock(`meridian-xp-close-${dayId}`, () =>
      this.executeCloseDaySessionTwoPhase(dayId, nowDate, options),
    );
  }

  private async executeCloseDaySessionTwoPhase(
    dayId: string,
    nowDate: Date,
    options: { includeDebriefBonus?: boolean } = {},
  ): Promise<DayCloseResult> {
    const nowIso = nowDate.toISOString();

    // PHASE 1: Mark day session as 'closing' (or short-circuit if already 'closed')
    const phase1 = await this.repo.runAtomicXpMutation(async (tx) => {
      const { timeZone } = await this.resolveContext(tx, nowDate);
      const existingSession = await tx.getDaySession(dayId);
      const allRewards = await tx.getAllRewards();
      const committedBefore = computeCommittedXp(allRewards);
      const levelBefore = calculateLevelInfo(committedBefore).level;

      if (existingSession?.status === 'closed') {
        return {
          alreadyClosed: true,
          recoveredFromCrash: false,
          closingRunId: existingSession.closingRunId ?? '',
          timeZone,
          levelBefore: existingSession.levelBefore,
          levelAfter: existingSession.levelAfter,
        };
      }

      const recoveredFromCrash = existingSession?.status === 'closing';
      const closingRunId = existingSession?.closingRunId || makeId('close');

      const closingRecord: DaySessionRecord = {
        dayId,
        timeZone,
        status: 'closing',
        closingRunId,
        startedClosingAt: existingSession?.startedClosingAt ?? nowIso,
        committedRewardCount: existingSession?.committedRewardCount ?? 0,
        committedXpTotal: existingSession?.committedXpTotal ?? 0,
        invalidatedRewardCount: existingSession?.invalidatedRewardCount ?? 0,
        achievementsUnlocked: existingSession?.achievementsUnlocked ?? [],
        levelBefore: existingSession?.levelBefore ?? levelBefore,
        levelAfter: existingSession?.levelAfter ?? levelBefore,
        updatedAt: nowIso,
      };
      await tx.putDaySession(closingRecord);

      return {
        alreadyClosed: false,
        recoveredFromCrash,
        closingRunId,
        timeZone,
        levelBefore: closingRecord.levelBefore,
        levelAfter: closingRecord.levelBefore,
      };
    });

    if (phase1.alreadyClosed) {
      const snapshot = await this.repo.loadAll();
      const activeDayId = getDateKeyInTimezone(nowDate, phase1.timeZone);
      const summary = computeXPProgressionSummary({
        ledger: snapshot.xpLedger,
        daySessions: snapshot.daySessions,
        activeDayId,
        timeZone: phase1.timeZone,
        fallbackProfileXp: snapshot.profile.xp,
      });
      return {
        dayId,
        alreadyClosed: true,
        recoveredFromCrash: false,
        committedCount: 0,
        committedXp: 0,
        invalidatedCount: 0,
        achievementsUnlocked: [],
        streakMilestonesUnlocked: [],
        levelBefore: summary.permanentLevel.level,
        levelAfter: summary.permanentLevel.level,
        leveledUp: false,
        newPermanentLevel: summary.permanentLevel,
        summary,
        snapshot,
      };
    }

    // Optional deterministic crash-simulation hook between Phase 1 and Phase 2
    if (this.options.onBeforePhase2Commit) {
      await this.options.onBeforePhase2Commit(dayId, phase1.closingRunId);
    }

    // PHASE 2: Validate, commit eligible pending rewards, evaluate committed-only achievements & streaks, mark 'closed'
    const phase2 = await this.repo.runAtomicXpMutation(async (tx) => {
      const session = await tx.getDaySession(dayId);
      if (session?.status === 'closed') {
        const rewards = await tx.getAllRewards();
        const level = calculateLevelInfo(computeCommittedXp(rewards));
        return {
          alreadyClosed: true,
          committedCount: 0,
          committedXp: 0,
          invalidatedCount: 0,
          achievementsUnlocked: [] as AchievementDefinition[],
          streakMilestonesUnlocked: [] as StreakMilestoneAward[],
          levelBefore: level.level,
          levelAfter: level.level,
          leveledUp: false,
          newPermanentLevel: level,
        };
      }

      const [profile, allRewards, existingAchievements, existingMeta, liveEntities] = await Promise.all([
        tx.getProfile(),
        tx.getAllRewards(),
        tx.getUserAchievements(),
        tx.getXpMeta(),
        this.loadLiveEntities(tx),
      ]);

      const committedBefore = computeCommittedXp(allRewards);
      const levelBefore = calculateLevelInfo(committedBefore).level;

      const updatedById = new Map<string, XPRewardRecord>(allRewards.map((r) => [r.id, r]));
      const changedRecords: XPRewardRecord[] = [];
      let committedCount = 0;
      let committedXp = 0;
      let invalidatedCount = 0;

      // 1. Validate & commit/reverse pending rewards for `dayId`
      for (const record of allRewards) {
        if (record.status !== 'pending' || record.sessionDayId !== dayId) continue;

        if (isRewardStillValid(record, liveEntities)) {
          const committed: XPRewardRecord = {
            ...record,
            status: 'committed',
            committedAt: nowIso,
            updatedAt: nowIso,
            closingRunId: phase1.closingRunId,
          };
          updatedById.set(committed.id, committed);
          changedRecords.push(committed);
          committedCount += 1;
          committedXp += committed.xpAmount;
        } else {
          const reversed: XPRewardRecord = {
            ...record,
            status: 'reversed',
            reversedAt: nowIso,
            updatedAt: nowIso,
            closingRunId: phase1.closingRunId,
          };
          updatedById.set(reversed.id, reversed);
          changedRecords.push(reversed);
          invalidatedCount += 1;
        }
      }

      // 1b. Option B Daily Debrief Ceremony Bonus (+20 XP once per day, idempotent & non-blocking)
      if (options.includeDebriefBonus !== false) {
        const debriefKey = buildRewardIdempotencyKey('daily_debrief', dayId);
        const debriefRewardId = buildRewardId(debriefKey);
        if (!updatedById.has(debriefRewardId)) {
          const debriefAmount = getXpForAction('dailyDebriefComplete');
          const debriefRecord: XPRewardRecord = {
            id: debriefRewardId,
            idempotencyKey: debriefKey,
            sourceType: 'daily_debrief',
            sourceEntityId: dayId,
            sessionDayId: dayId,
            xpAmount: debriefAmount,
            status: 'committed',
            label: `Daily Debrief (${dayId})`,
            reversible: false,
            createdAt: nowIso,
            updatedAt: nowIso,
            committedAt: nowIso,
            closingRunId: phase1.closingRunId,
          };
          updatedById.set(debriefRecord.id, debriefRecord);
          changedRecords.push(debriefRecord);
          committedCount += 1;
          committedXp += debriefRecord.xpAmount;
        }
      }

      const ledgerAfterBase = Array.from(updatedById.values());

      // 2. Evaluate permanent achievements strictly on committed evidence
      const achievementsUnlocked = evaluateCommittedAchievements(
        liveEntities,
        ledgerAfterBase,
        existingAchievements,
      );
      const newUserAchievements: UserAchievement[] = [];
      for (const def of achievementsUnlocked) {
        const idempotencyKey = buildRewardIdempotencyKey('achievement_unlock', def.id);
        if (updatedById.has(buildRewardId(idempotencyKey))) continue;
        const achRecord: XPRewardRecord = {
          id: buildRewardId(idempotencyKey),
          idempotencyKey,
          sourceType: 'achievement_unlock',
          sourceEntityId: def.id,
          sessionDayId: dayId,
          xpAmount: def.xpReward,
          status: 'committed',
          label: `Achievement: ${def.title}`,
          reversible: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          committedAt: nowIso,
          closingRunId: phase1.closingRunId,
        };
        updatedById.set(achRecord.id, achRecord);
        changedRecords.push(achRecord);
        newUserAchievements.push({ id: def.id, unlockedAt: nowIso });
        committedCount += 1;
        committedXp += achRecord.xpAmount;
      }

      // 3. Evaluate deterministic streak milestones strictly on committed habit logs up to `dayId`
      const streakMilestonesUnlocked = evaluateCommittedStreakMilestones(
        liveEntities.habits,
        liveEntities.habitLogs,
        Array.from(updatedById.values()),
        dayId,
      );
      for (const ms of streakMilestonesUnlocked) {
        const rewardId = buildRewardId(ms.idempotencyKey);
        if (updatedById.has(rewardId)) continue;
        const streakRecord: XPRewardRecord = {
          id: rewardId,
          idempotencyKey: ms.idempotencyKey,
          sourceType: 'streak_milestone',
          sourceEntityId: ms.sourceEntityId,
          sessionDayId: dayId,
          xpAmount: ms.xpReward,
          status: 'committed',
          label: ms.label,
          reversible: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          committedAt: nowIso,
          closingRunId: phase1.closingRunId,
        };
        updatedById.set(streakRecord.id, streakRecord);
        changedRecords.push(streakRecord);
        committedCount += 1;
        committedXp += streakRecord.xpAmount;
      }

      // 4. Persist changed ledger records & achievements atomically
      if (changedRecords.length > 0) {
        await tx.bulkPutRewards(changedRecords);
      }
      if (newUserAchievements.length > 0) {
        await tx.unlockAchievements(newUserAchievements);
      }

      // 5. Recompute authoritative permanent XP & level strictly from committed ledger records
      const finalCommittedXp = computeCommittedXp(Array.from(updatedById.values()));
      const newPermanentLevel = calculateLevelInfo(finalCommittedXp);

      await tx.putProfile({
        ...profile,
        xp: finalCommittedXp,
        updatedAt: nowIso,
      });

      const prevCelebratedLevel = existingMeta?.lastCelebratedLevel ?? levelBefore;
      const leveledUp = newPermanentLevel.level > prevCelebratedLevel;

      const updatedMeta: XPSystemMeta = {
        id: 'primary',
        schemaVersion: 5,
        migratedLegacyXp: existingMeta?.migratedLegacyXp ?? 0,
        migratedAt: existingMeta?.migratedAt ?? nowIso,
        lastActiveDayId: existingMeta?.lastActiveDayId ?? dayId,
        lastTimeZone: phase1.timeZone,
        lastCelebratedLevel: Math.max(prevCelebratedLevel, newPermanentLevel.level),
        updatedAt: nowIso,
      };
      await tx.putXpMeta(updatedMeta);

      // 6. Finalize DaySessionRecord as 'closed'
      const closedRecord: DaySessionRecord = {
        dayId,
        timeZone: phase1.timeZone,
        status: 'closed',
        closingRunId: phase1.closingRunId,
        startedClosingAt: session?.startedClosingAt ?? nowIso,
        closedAt: nowIso,
        committedRewardCount: committedCount,
        committedXpTotal: committedXp,
        invalidatedRewardCount: invalidatedCount,
        achievementsUnlocked: achievementsUnlocked.map((a) => a.id),
        levelBefore,
        levelAfter: newPermanentLevel.level,
        updatedAt: nowIso,
      };
      await tx.putDaySession(closedRecord);

      return {
        alreadyClosed: false,
        committedCount,
        committedXp,
        invalidatedCount,
        achievementsUnlocked,
        streakMilestonesUnlocked,
        levelBefore,
        levelAfter: newPermanentLevel.level,
        leveledUp,
        newPermanentLevel,
      };
    });

    const snapshot = await this.repo.loadAll();
    const activeDayId = getDateKeyInTimezone(nowDate, phase1.timeZone);
    const summary = computeXPProgressionSummary({
      ledger: snapshot.xpLedger,
      daySessions: snapshot.daySessions,
      activeDayId,
      timeZone: phase1.timeZone,
      fallbackProfileXp: snapshot.profile.xp,
    });

    if (this.syncService && !phase2.alreadyClosed) {
      const rev = snapshot.xpMeta?.updatedAt ?? nowIso;
      this.syncService.publish({
        eventType: 'XP_DAY_SETTLED',
        affectedDayId: dayId,
        ledgerRevision: rev,
      });
      if (phase2.leveledUp) {
        this.syncService.publish({
          eventType: 'XP_LEVEL_CHANGED',
          affectedDayId: dayId,
          ledgerRevision: rev,
        });
      }
      if (phase2.achievementsUnlocked.length > 0) {
        this.syncService.publish({
          eventType: 'XP_ACHIEVEMENT_UNLOCKED',
          affectedDayId: dayId,
          entityId: phase2.achievementsUnlocked[0]?.id,
          ledgerRevision: rev,
        });
      }
    }

    return {
      dayId,
      alreadyClosed: phase2.alreadyClosed,
      recoveredFromCrash: phase1.recoveredFromCrash,
      committedCount: phase2.committedCount,
      committedXp: phase2.committedXp,
      invalidatedCount: phase2.invalidatedCount,
      achievementsUnlocked: phase2.achievementsUnlocked,
      streakMilestonesUnlocked: phase2.streakMilestonesUnlocked,
      levelBefore: phase2.levelBefore,
      levelAfter: phase2.levelAfter,
      leveledUp: phase2.leveledUp,
      newPermanentLevel: phase2.newPermanentLevel,
      summary,
      snapshot,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* Unified Atomic Entity + XP Ledger Mutations (All Sources)                */
  /* ------------------------------------------------------------------------ */

  async toggleTask(
    taskId: string,
    explicitCompleted?: boolean,
    explicitNow?: Date,
  ): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        const task = await tx.getTask(taskId);
        if (!task) {
          return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
        }

        const nextCompleted =
          typeof explicitCompleted === 'boolean' ? explicitCompleted : !task.completed;
        const updatedTask: Task = {
          ...task,
          completed: nextCompleted,
          completedAt: nextCompleted ? nowIso : undefined,
          updatedAt: nowIso,
        };
        await tx.putTask(updatedTask);

        if (nextCompleted) {
          return this.activateRewardInTx(tx, {
            sourceType: 'planner_task',
            sourceEntityId: task.id,
            sessionDayId: activeDayId,
            activeDayId,
            xpAmount: getXpForAction('taskComplete'),
            label: task.title,
            nowIso,
          });
        }
        return this.reverseRewardInTx(tx, 'planner_task', task.id, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async saveTask(task: Task, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        const normalized: Task = {
          ...task,
          completedAt: task.completed ? task.completedAt ?? nowIso : undefined,
          updatedAt: nowIso,
        };
        await tx.putTask(normalized);

        if (normalized.completed) {
          return this.activateRewardInTx(tx, {
            sourceType: 'planner_task',
            sourceEntityId: normalized.id,
            sessionDayId: activeDayId,
            activeDayId,
            xpAmount: getXpForAction('taskComplete'),
            label: normalized.title,
            nowIso,
          });
        }
        return this.reverseRewardInTx(tx, 'planner_task', normalized.id, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteTask(taskId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        await tx.deleteTask(taskId);
        return this.reverseRewardInTx(tx, 'planner_task', taskId, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async logHabitProgress(
    habitId: string,
    dateKey: string,
    value: number,
    note?: string,
    explicitNow?: Date,
  ): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        const habit = await tx.getHabit(habitId);
        if (!habit) {
          return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
        }

        const allLogs = await tx.getAllHabitLogs();
        const existingLog = allLogs.find((l) => l.habitId === habitId && l.date === dateKey);
        const safeValue = Math.max(0, Number.isFinite(value) ? value : 0);
        const nowCompleted = safeValue >= habit.targetValue;

        const nextLog: HabitLog = {
          id: existingLog?.id ?? makeId('hlog'),
          habitId,
          date: dateKey,
          value: safeValue,
          completed: nowCompleted,
          note: note ?? existingLog?.note,
          updatedAt: nowIso,
        };
        await tx.putHabitLog(nextLog);

        const entityKey = buildHabitRewardEntityKey(habitId, dateKey);
        if (nowCompleted) {
          return this.activateRewardInTx(tx, {
            sourceType: 'habit_completion',
            sourceEntityId: entityKey,
            sessionDayId: dateKey,
            activeDayId,
            xpAmount: getXpForAction('habitComplete'),
            label: habit.name,
            nowIso,
          });
        }
        return this.reverseRewardInTx(tx, 'habit_completion', entityKey, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteHabit(habitId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        await tx.deleteHabit(habitId);
        await tx.deleteHabitLogsByHabit(habitId);

        const allRewards = await tx.getAllRewards();
        const prefix = `${habitId}:`;
        let totalDelta = 0;
        let lastReversed: XPRewardRecord | null = null;
        for (const r of allRewards) {
          if (
            r.sourceType === 'habit_completion' &&
            r.sourceEntityId.startsWith(prefix) &&
            (r.status === 'pending' || (r.status === 'committed' && r.reversible))
          ) {
            const rev = applyReversibleXpReversal(r, nowIso);
            if (rev.changed && rev.record) {
              await tx.putReward(rev.record);
              totalDelta += rev.xpDelta;
              lastReversed = rev.record;
            }
          }
        }
        if (totalDelta < 0) {
          await this.syncProfileCommittedXpInTx(tx, nowIso);
        }
        return {
          outcome: totalDelta < 0 ? ('committed_reversed' as const) : ('no_xp_change' as const),
          xpDelta: totalDelta,
          reward: lastReversed,
        };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async saveGoal(goal: Goal, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        const normalized: Goal = { ...goal, updatedAt: nowIso };
        await tx.putGoal(normalized);

        if (normalized.status === 'completed') {
          return this.activateRewardInTx(tx, {
            sourceType: 'goal_completion',
            sourceEntityId: normalized.id,
            sessionDayId: activeDayId,
            activeDayId,
            xpAmount: getXpForAction('goalComplete'),
            label: normalized.title,
            nowIso,
          });
        }
        return this.reverseRewardInTx(tx, 'goal_completion', normalized.id, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteGoal(goalId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        const milestones = (await tx.getAllMilestones()).filter((m) => m.goalId === goalId);
        await tx.deleteGoal(goalId);
        await tx.deleteMilestonesByGoal(goalId);

        let totalDelta = 0;
        let lastReversed: XPRewardRecord | null = null;

        const goalRev = await this.reverseRewardInTx(tx, 'goal_completion', goalId, nowIso);
        totalDelta += goalRev.xpDelta;
        if (goalRev.reward) lastReversed = goalRev.reward;

        for (const ms of milestones) {
          const msRev = await this.reverseRewardInTx(tx, 'goal_milestone', ms.id, nowIso);
          totalDelta += msRev.xpDelta;
          if (msRev.reward && msRev.xpDelta < 0) lastReversed = msRev.reward;
        }

        return {
          outcome: totalDelta < 0 ? ('committed_reversed' as const) : ('no_xp_change' as const),
          xpDelta: totalDelta,
          reward: lastReversed,
        };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async toggleMilestone(
    milestoneId: string,
    explicitCompleted?: boolean,
    explicitNow?: Date,
  ): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        const ms = await tx.getMilestone(milestoneId);
        if (!ms) {
          return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
        }

        const nextCompleted =
          typeof explicitCompleted === 'boolean' ? explicitCompleted : !ms.completed;
        await tx.putMilestone({ ...ms, completed: nextCompleted });

        if (nextCompleted) {
          return this.activateRewardInTx(tx, {
            sourceType: 'goal_milestone',
            sourceEntityId: ms.id,
            sessionDayId: activeDayId,
            activeDayId,
            xpAmount: getXpForAction('goalMilestoneComplete'),
            label: ms.title,
            nowIso,
          });
        }
        return this.reverseRewardInTx(tx, 'goal_milestone', ms.id, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteMilestone(milestoneId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        await tx.deleteMilestone(milestoneId);
        return this.reverseRewardInTx(tx, 'goal_milestone', milestoneId, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async incrementChallenge(challengeId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        const challenge = await tx.getChallenge(challengeId);
        if (!challenge) {
          return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
        }
        if (challenge.completed) {
          const existing = await tx.getRewardByKey(
            buildRewardIdempotencyKey('challenge_completion', challenge.id),
          );
          return {
            outcome:
              existing?.status === 'committed'
                ? ('already_committed' as const)
                : ('already_pending' as const),
            xpDelta: 0,
            reward: existing ?? null,
          };
        }

        const nextCount = Math.min(challenge.targetCount, challenge.currentCount + 1);
        const nowCompleted = nextCount >= challenge.targetCount;
        await tx.putChallenge({
          ...challenge,
          currentCount: nextCount,
          completed: nowCompleted,
          completedAt: nowCompleted ? nowIso : undefined,
        });

        if (nowCompleted) {
          return this.activateRewardInTx(tx, {
            sourceType: 'challenge_completion',
            sourceEntityId: challenge.id,
            sessionDayId: activeDayId,
            activeDayId,
            xpAmount: getXpForAction('challengeCompleteDefault', challenge.xpReward),
            label: challenge.title,
            nowIso,
          });
        }
        return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteChallenge(challengeId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        await tx.deleteChallenge(challengeId);
        return this.reverseRewardInTx(tx, 'challenge_completion', challengeId, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async logFocusSession(session: FocusSession, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        await tx.putFocusSession(session);

        if (session.completed && session.mode !== 'break') {
          return this.activateRewardInTx(tx, {
            sourceType: 'focus_session',
            sourceEntityId: session.id,
            sessionDayId: session.date || activeDayId,
            activeDayId,
            xpAmount: getXpForAction('focusSessionComplete'),
            label: session.intention || `${session.durationMinutes}m focus block`,
            nowIso,
          });
        }
        return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async logWorkoutSession(session: WorkoutSession, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        await tx.putWorkoutSession(session);

        return this.activateRewardInTx(tx, {
          sourceType: 'workout_session',
          sourceEntityId: session.id,
          sessionDayId: session.date || activeDayId,
          activeDayId,
          xpAmount: getXpForAction('workoutComplete'),
          label: session.title || 'Movement session',
          nowIso,
        });
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteWorkoutSession(sessionId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        await tx.deleteWorkoutSession(sessionId);
        return this.reverseRewardInTx(tx, 'workout_session', sessionId, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async saveMeal(meal: MealEntry, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        await tx.putMeal(meal);

        return this.activateRewardInTx(tx, {
          sourceType: 'meal_logged',
          sourceEntityId: meal.id,
          sessionDayId: meal.date || activeDayId,
          activeDayId,
          xpAmount: getXpForAction('mealLogged'),
          label: meal.name || 'Meal log',
          nowIso,
        });
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteMeal(mealId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        await tx.deleteMeal(mealId);
        return this.reverseRewardInTx(tx, 'meal_logged', mealId, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async saveReflection(reflection: Reflection, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        await tx.putReflection(reflection);

        const reflectionDay = reflection.date || activeDayId;
        if (reflection.content.trim().length > 0) {
          return this.activateRewardInTx(tx, {
            sourceType: 'daily_reflection',
            sourceEntityId: reflectionDay,
            sessionDayId: reflectionDay,
            activeDayId,
            xpAmount: getXpForAction('reflectionWritten'),
            label: `Daily reflection (${reflectionDay})`,
            nowIso,
          });
        }
        return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteReflection(reflectionId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        const existing = await tx.getReflection(reflectionId);
        await tx.deleteReflection(reflectionId);

        if (!existing) {
          return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
        }
        const remainingForDay = (await tx.getAllReflections()).filter(
          (r) => r.date === existing.date && r.content.trim().length > 0,
        );
        if (remainingForDay.length === 0) {
          return this.reverseRewardInTx(tx, 'daily_reflection', existing.date, nowIso);
        }
        return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async saveSocialSession(
    session: SocialSession,
    completedWithFeedback = false,
    explicitNow?: Date,
  ): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        await tx.putSocialSession(session);

        if (completedWithFeedback || Boolean(session.feedback)) {
          return this.activateRewardInTx(tx, {
            sourceType: 'social_practice',
            sourceEntityId: session.id,
            sessionDayId: activeDayId,
            activeDayId,
            xpAmount: getXpForAction('socialPracticeComplete'),
            label: session.scenarioTitle || 'Social Practice session',
            nowIso,
          });
        }
        return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async deleteSocialSession(sessionId: string, explicitNow?: Date): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { nowIso } = await this.resolveContext(tx, nowDate);
        await tx.deleteSocialSession(sessionId);
        return this.reverseRewardInTx(tx, 'social_practice', sessionId, nowIso);
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }

  async logBreathingSession(
    session: BreathingSession,
    explicitNow?: Date,
  ): Promise<XPMutationResult> {
    return this.enqueue(async () => {
      const nowDate = this.now(explicitNow);
      const txRes = await this.repo.runAtomicXpMutation(async (tx) => {
        const { activeDayId, nowIso } = await this.resolveContext(tx, nowDate);
        await tx.putBreathingSession(session);

        if (session.durationSeconds > 0) {
          return this.activateRewardInTx(tx, {
            sourceType: 'breathing_session',
            sourceEntityId: session.id,
            sessionDayId: session.date || activeDayId,
            activeDayId,
            xpAmount: getXpForAction('breathingSessionComplete'),
            label: `${session.pattern} breathing (${Math.round(session.durationSeconds / 60)}m)`,
            nowIso,
          });
        }
        return { outcome: 'no_xp_change' as const, xpDelta: 0, reward: null };
      });

      return this.buildMutationResult(txRes, nowDate);
    });
  }
}
