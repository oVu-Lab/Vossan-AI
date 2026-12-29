import type { Frame, Heat, Juice, Milestone, Policy, Ports, Pt, Receipt, Tier } from '../juiceTypes';

export function selectCandidate(r: Readonly<Receipt>): readonly [Tier, Heat] | null {
  if (r.after < r.before) return null;
  if (r.milestone !== 'none' || (r.qualified && r.weave.firstFit)) return [3, 'fit'];
  if (!r.qualified) return null;
  return r.weave.fresh !== 0 ? [2, 'link'] : [1, 'pulse'];
}

const LABELS: Readonly<Record<Milestone, string>> = {
  none: 'Confirmed', level: 'Level up', pr: 'Personal record', goal: 'Goal reached',
  unlock: 'Unlocked', session: 'Session complete', profile: 'Profile ready', rank: 'Rank up',
};
function formatLabel(r: Readonly<Receipt>, tier: Tier, delta: number): string {
  if (r.milestone !== 'none') return LABELS[r.milestone];
  if (tier === 3 && r.weave.firstFit) {
    const f = r.weave.form === 'echo' ? 'Echo' : r.weave.form === 'rhythm' ? 'Rhythm' : r.weave.form === 'return' ? 'Return' : 'Plan fit';
    return delta > 0 ? `${f} +${delta} XP` : f;
  }
  return delta > 0 ? `+${delta} XP` : 'Confirmed';
}

export function createJuice(ports: Ports, initial: Policy): Juice {
  let policy: Policy = { ...initial }, activeScope = '', lastAt = -Infinity, disposed = false;
  const seenTx = new Set<string>();
  const chargeMap = new Map<string, number>();
  // Photosensitive & rate cooldowns intentionally survive reset(scope) (§2.1 / §2.4).
  let lastT3ShockMs = -Infinity, lastWaveMs = -Infinity, lastDailyT2Ms = -Infinity;
  const showcasePulseMs: number[] = [], dailyT3Ms: number[] = [];
  let pendingReport: { text: string; priority: number } | null = null;
  let cancelReport: (() => void) | null = null;

  const prune = (arr: number[], nowMs: number, winMs: number) => {
    while (arr.length && nowMs - arr[0] >= winMs) arr.shift();
  };
  const queueReport = (text: string, priority: number, atMs: number) => {
    if (!pendingReport || priority >= pendingReport.priority) pendingReport = { text, priority };
    if (cancelReport) return;
    cancelReport = ports.clock.schedule(atMs + 600, () => {
      cancelReport = null;
      const msg = pendingReport?.text;
      pendingReport = null;
      if (msg && !disposed) ports.report(msg);
    });
  };
  const clearPending = () => { cancelReport?.(); cancelReport = null; pendingReport = null; };

  return {
    input() { /* Inputs never award XP or emit reward frames. */ },
    charge(id, value, at) {
      if (disposed || !Number.isFinite(value) || !Number.isFinite(at)) return;
      const q = Math.max(0, Math.min(1, value));
      const prev = chargeMap.get(id) ?? 0;
      chargeMap.set(id, q);
      if (policy.ctx !== 'showcase' || policy.paused || !policy.alive || prev >= 1 || q < 1) return;
      const pt: Pt = [0, 0];
      const frame: Frame = {
        at, heat: 'pulse', weave: { edges: 0, fresh: 0, reserved: false, axes: [0, 0, 0, 0], form: 'none', firstFit: false },
        tier: 4, delta: 0, milestone: 'none', origin: pt, target: ports.resolve(pt) ?? pt, tone: 'cobalt', charge: 1, label: 'Ready',
      };
      ports.draw(frame);
      ports.sound.hit(frame, policy);
    },
    commit(r) {
      if (disposed || !r || typeof r.tx !== 'string' || typeof r.scope !== 'string') return null;
      if (activeScope && r.scope !== activeScope) return null;
      if (!activeScope) activeScope = r.scope;
      if (!Number.isFinite(r.at) || !Number.isFinite(r.before) || !Number.isFinite(r.after) || r.at < lastAt) return null;
      const key = `${r.scope}\0${r.tx}`;
      if (seenTx.has(key)) return null;
      seenTx.add(key); lastAt = r.at;
      const cand = selectCandidate(r);
      if (!cand) return null;
      const [tier, heat] = cand;
      const delta = Math.max(0, r.after - r.before);
      const label = formatLabel(r, tier, delta);
      const prio = r.milestone === 'level' ? 3 : tier === 3 ? 2 : 1;
      if (policy.ctx === 'read' || policy.paused || !policy.alive) { queueReport(label, prio, r.at); return null; }
      if (policy.ctx === 'quiet') {
        if (tier !== 3 || policy.phase !== 'settled') { queueReport(label, prio, r.at); return null; }
      } else if (policy.ctx === 'daily') {
        if (tier === 2 && r.at - lastDailyT2Ms < 850) { queueReport(label, prio, r.at); return null; }
        if (tier === 3) {
          prune(dailyT3Ms, r.at, 600_000);
          if (r.at - (dailyT3Ms[dailyT3Ms.length - 1] ?? -Infinity) < 30_000 || dailyT3Ms.length >= 2) { queueReport(label, prio, r.at); return null; }
          dailyT3Ms.push(r.at);
        }
        if (tier === 2) lastDailyT2Ms = r.at;
      } else if (policy.ctx === 'showcase') {
        if (tier === 3 && r.at - lastT3ShockMs < 1800) { queueReport(label, prio, r.at); return null; }
        if (tier < 3) {
          prune(showcasePulseMs, r.at, 1000);
          if (r.at - lastWaveMs < 358 || showcasePulseMs.length >= 2) { queueReport(label, prio, r.at); return null; }
          lastWaveMs = r.at; showcasePulseMs.push(r.at);
        } else { lastT3ShockMs = r.at; }
      }
      const frame: Frame = {
        at: r.at, heat, weave: r.weave, tier, delta, milestone: r.milestone,
        origin: r.origin, target: ports.resolve(r.origin) ?? r.origin, tone: r.tone, charge: 0, label,
      };
      ports.draw(frame); ports.sound.hit(frame, policy); queueReport(label, prio, r.at);
      return frame;
    },
    setPolicy(p) { policy = { ...p }; },
    reset(scope) { activeScope = scope; lastAt = -Infinity; seenTx.clear(); chargeMap.clear(); clearPending(); ports.clear(); },
    dispose() { disposed = true; clearPending(); ports.clear(); ports.sound.dispose(); },
  };
}
