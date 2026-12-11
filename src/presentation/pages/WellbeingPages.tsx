import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Palette,
  Pause,
  Play,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { PROMPT_TEMPLATES } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { toDateKey } from '../../domain/dates';
import {
  getBrowserPermissionExplainer,
  hasValidDisclosureConsent,
  recordDisclosureConsent,
  type ProviderIdentityInput,
} from '../../domain/permissions';
import { AIOutfitFeedbackSchema } from '../../domain/schemas';
import type { BreathingSession, OutfitEntry, WellnessEntry } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import {
  PermissionExplainerDialog,
  queryNativePermissionState,
  ThirdPartyAIDisclosureDialog,
} from '../components/JustInTimeConsent';
import {
  Button,
  ConfirmDialog,
  ErrorState,
  InlineMarkdown,
  Input,
  MarkdownView,
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  TactileRatingControl,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader } from '../design-system/hud';
import { AnimatePresence, motion } from 'motion/react';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import {
  MECHA_SPRING_DETENT,
  MECHA_SPRING_SNAPPY,
  triggerMicroHaptic,
  useRovingTabindex,
} from '../design-system/interactionCraft';
import { playInterfaceSound } from '../design-system/sound';

/* -------------------------------------------------------------------------- */
/* Screen 19: Posture & Ergonomics Wellness (Clean, Clutter-Free Analysis)    */
/* -------------------------------------------------------------------------- */
export const WellnessPage: React.FC = () => {
  const { data, services, saveWellnessEntry, deleteWellnessEntry, pushToast } = useApp();
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<WellnessEntry | null>(null);
  const [checklist, setChecklist] = useState({
    screenAtEyeLevel: true,
    shouldersRelaxed: true,
    feetSupported: true,
    tookMovementBreak: false,
    lightingComfortable: true,
  });
  const [notes, setNotes] = useState('');
  const [completedDrills, setCompletedDrills] = useState<string[]>([]);
  const [energyRating, setEnergyRating] = useState<number>(4);
  const [leftTab, setLeftTab] = useState<'checkin' | 'drills'>('checkin');
  const [rightTab, setRightTab] = useState<'mirror' | 'history'>('mirror');
  const [cameraExplainerOpen, setCameraExplainerOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  const wellnessUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'wellness',
            title: 'Wellness Console',
            subtitle: `${data.wellnessEntries.length} check-ins`,
            groups: [
              {
                id: 'wellness-related',
                title: 'Related',
                items: [
                  { id: 'well-focus', kind: 'link' as const, label: 'Focus', icon: 'timer' as const, to: '/focus' },
                  { id: 'well-breathing', kind: 'link' as const, label: 'Breathing', icon: 'wind' as const, to: '/breathing' },
                ],
              },
            ],
          }
        : null,
    [data],
  );
  useRegisterContextualUtility(wellnessUtilityConfig);

  if (!data) return null;
  const caps = services.platform.getCapabilities();

  const startLocalMirror = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setCameraError(getBrowserPermissionExplainer('camera').deniedFallback);
    }
  };

  const handleRequestCamera = async () => {
    setCameraError(null);
    const state = await queryNativePermissionState('camera');
    if (state === 'granted') {
      await startLocalMirror();
      return;
    }
    if (state === 'denied') {
      setCameraError(getBrowserPermissionExplainer('camera').deniedFallback);
      return;
    }
    if (state === 'unsupported') {
      setCameraError('Camera hardware is unavailable in this browser. Use the manual ergonomic checklist anytime.');
      return;
    }
    setCameraExplainerOpen(true);
  };

  const computeObservations = () => {
    const obs: string[] = [];
    if (!checklist.screenAtEyeLevel) obs.push('Raise your display so the top third sits near eye level to reduce neck tilt.');
    if (!checklist.shouldersRelaxed) obs.push('Drop your shoulders away from your ears and bring your keyboard slightly closer.');
    if (!checklist.feetSupported) obs.push('Rest both feet flat on the floor or a small footrest for steadier seated balance.');
    if (!checklist.tookMovementBreak) obs.push('Stand up for a 2-minute stretch or short walk every 45–60 minutes.');
    if (!checklist.lightingComfortable) obs.push('Reduce screen glare by adjusting window blinds or matching ambient room brightness.');
    if (obs.length === 0) obs.push('Your workspace ergonomics look well-balanced right now. Keep taking regular movement breaks.');
    return obs;
  };

  const energyLabels = ['Drained', 'Low', 'Steady', 'Sharp', 'Peak'] as const;

  const handleSaveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    const vitalityTag = `Vitality: ${energyRating}/5 (${energyLabels[energyRating - 1]})`;
    await saveWellnessEntry({
      id: `well-${Date.now()}`,
      date: toDateKey(),
      method: cameraActive ? 'camera-snapshot' : 'manual',
      checklist,
      observations: [vitalityTag, ...computeObservations()],
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    });
    playInterfaceSound('complete');
    triggerMicroHaptic('confirm');
    emitMechaVfx({
      x: Math.round(window.innerWidth * 0.42),
      y: Math.round(window.innerHeight * 0.56),
      color: '#22FF9B',
      xpLabel: undefined,
      sparkCount: 8,
    });
    setNotes('');
    pushToast({
      title: 'Posture & vitality check-in saved',
      description: vitalityTag,
      tone: 'success',
    });
    if (!cameraActive) {
      setRightTab('history');
    }
  };

  const checkedCount = Object.values(checklist).filter(Boolean).length;
  const ergonomicScore = Math.round((checkedCount / 5) * 100);

  const deskDrills = [
    { id: 'eye-20', title: '20-20-20 Eye Reset', duration: '20s', cue: 'Look at something 20 ft away to relax focus muscles.' },
    { id: 'chin-tuck', title: 'Chin Tuck & Neck Release', duration: '30s', cue: 'Gently glide head back over spine; drop jaw tension.' },
    { id: 'scap-squeeze', title: 'Shoulder Blade Squeeze', duration: '30s', cue: 'Draw shoulder blades down and back for 5 steady breaths.' },
    { id: 'wrist-unwind', title: 'Wrist & Forearm Unwind', duration: '40s', cue: 'Extend palms gently and roll wrists in slow circles.' },
  ];

  const toggleDrill = (drillId: string, event?: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
    setCompletedDrills((prev) => {
      const exists = prev.includes(drillId);
      const next = exists ? prev.filter((id) => id !== drillId) : [...prev, drillId];
      if (!exists) {
        setChecklist((c) => ({ ...c, tookMovementBreak: true }));
        playInterfaceSound('complete');
        if (rect) {
          emitMechaVfx({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            color: '#22FF9B',
            xpLabel: undefined,
            sparkCount: 8,
          });
        }
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="WL-01"
        title="Vitality & Ergonomics"
        subtitle="Non-medical posture check-in & quick desk resets"
        actions={
          <SegmentedTabs<'checkin' | 'drills'>
            ariaLabel="Ergonomic check-in view"
            active={leftTab}
            onChange={setLeftTab}
            items={[
              { id: 'checkin', label: 'Check-In' },
              { id: 'drills', label: `Resets (${completedDrills.length}/4)` },
            ]}
          />
        }
      />

      {/* Unboxed Baseline-Aligned Telemetry Strip */}
      <div
        data-testid="wellness-telemetry-ribbon"
        className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-3 border-b border-[var(--endfield-hairline)]"
      >
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Readiness</p>
          <p className="font-display text-2xl font-bold tabular-nums text-[var(--endfield-accent)] mt-0.5">
            {ergonomicScore}%
            <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--ink-muted)]">{checkedCount}/5</span>
          </p>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Energy Detent</p>
          <p className="font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-0.5">
            {energyRating}/5
            <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--ink-secondary)]">
              {energyLabels[energyRating - 1]}
            </span>
          </p>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Check-Ins</p>
          <p className="font-display text-2xl font-bold tabular-nums text-[var(--signal-emerald)] mt-0.5">
            {data.wellnessEntries.length}
          </p>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Desk Resets</p>
          <p className="font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-0.5">
            {completedDrills.length}/4
          </p>
        </div>
      </div>

      {/* Open 2-Zone Operating Split (Zero Box Walls) */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 min-w-0 flex flex-col gap-4">
          <AnimatePresence mode="wait" initial={false}>
          {leftTab === 'checkin' ? (
            <motion.form
              key="well-checkin"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={MECHA_SPRING_SNAPPY}
              onSubmit={handleSaveCheckin}
              className="flex flex-col gap-4"
            >
              {/* Tactile 1–5 Magnetic Detent Energy Selector (Pointer-Captured Scrub + Roving Tabindex) */}
              <TactileRatingControl
                label="Current Vitality"
                value={energyRating}
                onChange={setEnergyRating}
                testId="wellness-energy-rating"
                options={[
                  { value: 1, label: 'Drained', shortLabel: '01' },
                  { value: 2, label: 'Low', shortLabel: '02' },
                  { value: 3, label: 'Steady', shortLabel: '03' },
                  { value: 4, label: 'Sharp', shortLabel: '04' },
                  { value: 5, label: 'Peak', shortLabel: '05' },
                ]}
              />

              {/* Ergonomic Checklist */}
              <div className="space-y-1 border-t border-[var(--endfield-hairline)] pt-3">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--ink-secondary)] mb-1.5">
                  Posture &amp; Setup
                </p>
                {(
                  [
                    { key: 'screenAtEyeLevel', label: 'Screen top near eye level' },
                    { key: 'shouldersRelaxed', label: 'Shoulders relaxed, elbows near 90°' },
                    { key: 'feetSupported', label: 'Feet flat and supported' },
                    { key: 'tookMovementBreak', label: 'Movement break in the past hour' },
                    { key: 'lightingComfortable', label: 'Balanced lighting, low glare' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-2 py-2 px-2 border-b border-[var(--endfield-hairline)]/60 hover:bg-[var(--vossan-l1-well)]/45 text-xs text-[var(--ink-primary)] cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checklist[item.key]}
                        onChange={() => {
                          triggerMicroHaptic('tap');
                          setChecklist((c) => ({ ...c, [item.key]: !c[item.key] }));
                        }}
                        className="mecha-hit-expand h-4 w-4 accent-[var(--endfield-accent)] shrink-0 cursor-pointer"
                      />
                      <span className="leading-snug truncate">{item.label}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0"
                      style={{
                        backgroundColor: checklist[item.key] ? 'var(--signal-emerald)' : 'var(--border-strong)',
                        boxShadow: checklist[item.key] ? '0 0 6px var(--signal-emerald)' : undefined,
                      }}
                    />
                  </label>
                ))}
              </div>

              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  Recommendation
                </p>
                {computeObservations().slice(0, 1).map((o, idx) => (
                  <p key={idx} className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    {o}
                  </p>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                <div className="flex-1">
                  <Input
                    aria-label="Notes (optional)"
                    placeholder="Notes (optional, e.g., Raised laptop stand)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
                <Button type="submit" size="sm" className="shrink-0">
                  <Activity className="w-3.5 h-3.5" />
                  Save Check-In
                </Button>
              </div>
            </motion.form>
          ) : (
            <motion.div
              key="well-drills"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={MECHA_SPRING_SNAPPY}
              className="space-y-3"
            >
              <p className="font-mono text-[10.5px] uppercase tracking-[0.11em] text-[var(--ink-muted)]">
                Quick Desk Resets · Tap each drill when complete
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {deskDrills.map((drill) => {
                  const done = completedDrills.includes(drill.id);
                  return (
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      transition={MECHA_SPRING_DETENT}
                      key={drill.id}
                      type="button"
                      onClick={(e) => {
                        triggerMicroHaptic('detent');
                        toggleDrill(drill.id, e);
                      }}
                      className={`vossan-hw-interactive mecha-detent-node text-left p-3 chamfer-xs border transition-colors cursor-pointer flex flex-col justify-between gap-1.5 ${
                        done
                          ? 'border-[var(--signal-emerald)]/60 bg-[var(--signal-emerald)]/10'
                          : 'border-[var(--endfield-hairline)] bg-[var(--vossan-l1-well)]/50 hover:border-[var(--endfield-accent)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase text-[var(--endfield-accent)]">
                          {drill.duration}
                        </span>
                        <span
                          className={`font-mono text-[10px] uppercase ${
                            done ? 'text-[var(--signal-emerald)] font-semibold' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {done ? 'Done ✓' : 'Start'}
                        </span>
                      </div>
                      <p className="font-display text-xs font-semibold text-[var(--ink-primary)]">{drill.title}</p>
                      <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">{drill.cue}</p>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}
          </AnimatePresence>
        </section>

        <aside className="lg:col-span-6 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-6 min-w-0 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--endfield-hairline)]">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
              {rightTab === 'mirror' ? 'Camera Mirror' : 'Check-In History'}
            </h2>
            <SegmentedTabs<'mirror' | 'history'>
              ariaLabel="Wellness console view"
              active={rightTab}
              onChange={setRightTab}
              items={[
                { id: 'mirror', label: 'Mirror' },
                { id: 'history', label: `History (${data.wellnessEntries.length})` },
              ]}
            />
          </div>

          <AnimatePresence mode="wait" initial={false}>
          {rightTab === 'mirror' ? (
            <motion.div
              key="well-mirror"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={MECHA_SPRING_SNAPPY}
              className="flex flex-col justify-center gap-3"
            >
              {!caps.cameraAvailable ? (
                <p className="text-xs text-[var(--ink-muted)]">
                  Camera unavailable in this browser.
                </p>
              ) : !cameraActive ? (
                <div className="vossan-well p-6 flex flex-col items-center justify-center text-center gap-2.5 min-h-[210px]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                    Local Posture Mirror
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] max-w-xs">
                    On-device video only. Never uploaded or saved.
                  </p>
                  <Button size="sm" variant="secondary" onClick={handleRequestCamera}>
                    <Camera className="w-3.5 h-3.5" />
                    Enable Camera Mirror
                  </Button>
                  {cameraError && <div className="w-full"><ErrorState message={cameraError} /></div>}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="relative overflow-hidden bg-black aspect-video max-h-60 image-frame-inset">
                    <video ref={videoRef} muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-full border-t border-dashed border-white/55" />
                      <div className="h-full border-l border-dashed border-white/35 absolute" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                    <span>Align shoulders with the guide.</span>
                    <Button size="sm" variant="secondary" onClick={stopCamera}>
                      Stop Camera
                    </Button>
                  </div>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="well-history"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={MECHA_SPRING_SNAPPY}
              className="mecha-anchor-stream max-h-[340px] overflow-y-auto pr-1"
            >
              {data.wellnessEntries.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-xs font-medium text-[var(--ink-secondary)]">No check-ins recorded yet</p>
                  <p className="text-[11px] text-[var(--ink-muted)] mt-1">
                    Save your first posture check-in on the left to track ergonomics over time.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--endfield-hairline)]">
                  {data.wellnessEntries.slice(0, 12).map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-mono text-[10.5px] text-[var(--ink-primary)]">
                          {entry.date} · {entry.method === 'camera-snapshot' ? 'mirror check' : 'manual'}
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)] leading-snug line-clamp-1">
                          {entry.observations[0]}
                        </p>
                        {entry.notes && (
                          <p className="text-[11px] italic text-[var(--ink-muted)] truncate">Note: {entry.notes}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEntry(entry)}
                        aria-label={`Delete wellness entry ${entry.date}`}
                        className="mecha-hit-expand shrink-0 p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </aside>
      </div>

      <PermissionExplainerDialog
        open={cameraExplainerOpen}
        kind="camera"
        onCancel={() => setCameraExplainerOpen(false)}
        onConfirm={() => {
          setCameraExplainerOpen(false);
          void startLocalMirror();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteEntry)}
        title="Delete this check-in?"
        description={`Your ergonomic check-in from ${confirmDeleteEntry?.date ?? ''} will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete check-in"
        onConfirm={() => {
          const entry = confirmDeleteEntry;
          setConfirmDeleteEntry(null);
          if (entry) void deleteWellnessEntry(entry.id, true);
        }}
        onCancel={() => setConfirmDeleteEntry(null)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 20: Style & Outfit Feedback (Clean Editorial Photo Presentation)    */
/* -------------------------------------------------------------------------- */
export const OutfitFeedbackPage: React.FC = () => {
  const { data, services, saveOutfitEntry, deleteOutfitEntry, updatePreferences } = useApp();
  const [confirmDeleteOutfit, setConfirmDeleteOutfit] = useState<OutfitEntry | null>(null);
  const occasionOptions = [
    'Smart Casual / Office',
    'Interview / Presentation',
    'Relaxed Weekend',
    'Evening Dinner / Event',
    'Travel & Comfort',
  ] as const;
  const [occasion, setOccasion] = useState<string>(occasionOptions[0]);
  const occasionRoving = useRovingTabindex({
    count: occasionOptions.length,
    activeIndex: Math.max(0, occasionOptions.indexOf(occasion as (typeof occasionOptions)[number])),
    onSelect: (idx) => {
      const next = occasionOptions[idx];
      if (next) {
        triggerMicroHaptic('tap');
        setOccasion(next);
      }
    },
  });
  const [description, setDescription] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{ mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; base64Data: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ProviderIdentityInput>({ provider: 'gemini' });

  if (!data) return null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!APP_CONFIG.uploads.allowedImageTypes.includes(file.type as 'image/jpeg' | 'image/png' | 'image/webp')) {
      setError('Please select a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > APP_CONFIG.uploads.maxImageBytes) {
      setError('Image exceeds the 5 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      setPreviewUrl(url);
      setImagePayload({
        mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        base64Data: url.split(',')[1] ?? '',
      });
    };
    reader.readAsDataURL(file);
  };

  const executeAnalyze = async () => {
    if (!imagePayload) return;
    setLoading(true);
    setError(null);
    try {
      const { data: fb } = await services.aiService.generateStructured({
        capabilityId: 'outfit_feedback',
        systemInstruction: PROMPT_TEMPLATES.outfitFeedbackSystem(),
        prompt: `Occasion: ${occasion}. Optional user note: ${description || 'None'}. Provide respectful clothing-only feedback on color coordination, garment combinations, occasion suitability, styling consistency, and practical alternatives.`,
        schema: AIOutfitFeedbackSchema,
        image: imagePayload,
      });

      await saveOutfitEntry({
        id: `out-${Date.now()}`,
        date: toDateKey(),
        occasion,
        description: description.trim() || 'Uploaded outfit photo',
        feedback: fb,
        createdAt: new Date().toISOString(),
      });
      setPreviewUrl(null);
      setImagePayload(null);
      setDescription('');
    } catch (err) {
      setError(formatUserFacingAIError(err, { context: 'vision' }).message);
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async () => {
    if (!imagePayload) return;
    let identity: ProviderIdentityInput = { provider: 'gemini' };
    try {
      const cfg = await services.aiService.getConfig();
      identity = { provider: cfg.provider, customBaseUrl: cfg.custom.baseUrl };
    } catch {
      // Fall back to default provider label for disclosure
    }
    setActiveProvider(identity);
    if (!hasValidDisclosureConsent(data.preferences.aiDisclosures, identity, 'image_analysis')) {
      setDisclosureOpen(true);
      return;
    }
    await executeAnalyze();
  };

  const handleConfirmDisclosure = async () => {
    setDisclosureOpen(false);
    await updatePreferences({
      aiDisclosures: recordDisclosureConsent(data.preferences.aiDisclosures, activeProvider, 'image_analysis'),
    });
    await executeAnalyze();
  };



  return (
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="ST-01"
        title="Style & Outfit Feedback"
        subtitle="Clothing-only critique · Photos stay private and are never saved"
      />

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 flex flex-col gap-3.5 min-w-0">
          <div className="flex items-center justify-between pb-1.5 border-b border-[var(--endfield-hairline)]">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
              Outfit Loadout
            </h2>
            <span className="font-mono text-[10px] text-[var(--ink-muted)]">JPEG · PNG · WebP</span>
          </div>

          <div className="space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
              Occasion
            </p>
            <div role="tablist" aria-label="Outfit occasion" className="mecha-snap-x flex items-center gap-1.5 pb-1 md:flex-wrap md:overflow-visible">
              {occasionOptions.map((occ, idx) => {
                const active = occasion === occ;
                return (
                  <button
                    key={occ}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    {...occasionRoving.getItemProps(idx)}
                    onClick={() => {
                      triggerMicroHaptic('tap');
                      setOccasion(occ);
                    }}
                    className={`relative mecha-snap-item mecha-detent-node px-2.5 py-1.5 chamfer-xs text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                      active
                        ? 'border-[var(--endfield-accent)] text-[var(--ink-primary)]'
                        : 'bg-[var(--vossan-l1-well)]/50 border-[var(--endfield-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="style-occasion-pill"
                        transition={MECHA_SPRING_DETENT}
                        aria-hidden="true"
                        className="absolute inset-0 bg-[var(--accent-soft)] chamfer-xs"
                      />
                    )}
                    <span className="relative z-10">{occ}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Context note (optional)"
            placeholder="e.g., Cooler weather, outdoor lunch"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <label className="vossan-well flex flex-col items-center justify-center py-6 px-4 border border-dashed border-[var(--endfield-hairline-strong)] hover:border-[var(--endfield-accent)] cursor-pointer text-center transition-colors">
            <Upload className="w-4 h-4 text-[var(--endfield-accent)] mb-1.5" />
            <span className="text-xs font-semibold text-[var(--ink-primary)]">Choose outfit photo</span>
            <span className="text-[11px] text-[var(--ink-muted)] mt-0.5">Max 5 MB · Processed on demand</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} className="sr-only" />
          </label>

          <AnimatePresence initial={false}>
            {previewUrl && (
              <motion.img
                key="outfit-preview"
                initial={{ opacity: 0, scale: 0.96, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
                transition={MECHA_SPRING_SNAPPY}
                src={previewUrl}
                alt="Selected outfit preview"
                className="w-full max-h-40 object-cover image-frame-inset"
              />
            )}
          </AnimatePresence>
          {error && <ErrorState message={error} onRetry={imagePayload ? handleAnalyze : undefined} />}

          <Button size="sm" onClick={handleAnalyze} disabled={!imagePayload || loading} className="w-full">
            <Palette className="w-3.5 h-3.5" />
            {loading ? 'Analyzing...' : 'Get Clothing Feedback'}
          </Button>
        </section>

        <section className="lg:col-span-7 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-6 flex flex-col gap-3 min-w-0">
          <div className="flex items-center justify-between pb-1.5 border-b border-[var(--endfield-hairline)]">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
              Saved Style Notes
            </h2>
            <span className="font-mono text-[10px] text-[var(--ink-muted)]">{data.outfitEntries.length} saved</span>
          </div>

          {data.outfitEntries.length === 0 ? (
            <div className="py-6 space-y-4">
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Upload a photo for clothing-only feedback:
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {['01 · Color Harmony', '02 · Layering & Pairing', '03 · Occasion Fit', '04 · Practical Swaps'].map(
                  (pillar) => (
                    <div
                      key={pillar}
                      className="border-l-2 border-[var(--endfield-accent)]/60 pl-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-primary)]"
                    >
                      {pillar}
                    </div>
                  ),
                )}
              </div>
            </div>
          ) : (
            <div className="mecha-anchor-stream space-y-4">
              {data.outfitEntries.map((entry) => (
                <article
                  key={entry.id}
                  className="pb-4 border-b border-[var(--endfield-hairline)] last:border-b-0 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                        {entry.date} · {entry.occasion}
                      </p>
                      <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)] mt-0.5 truncate">
                        {entry.description}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOutfit(entry)}
                      aria-label="Delete style feedback"
                      className="mecha-hit-expand p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    <div className="border-l-2 border-[var(--endfield-accent)]/50 pl-2.5">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Color Coordination</p>
                      <MarkdownView content={entry.feedback.colorCoordination} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                    <div className="border-l-2 border-[var(--endfield-accent)]/50 pl-2.5">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Clothing Combinations</p>
                      <MarkdownView content={entry.feedback.combinations} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                    <div className="border-l-2 border-[var(--endfield-hairline-strong)] pl-2.5">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Context Suitability</p>
                      <MarkdownView content={entry.feedback.contextSuitability} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                    <div className="border-l-2 border-[var(--endfield-hairline-strong)] pl-2.5">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Styling Consistency</p>
                      <MarkdownView content={entry.feedback.consistency} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                  </div>
                  {entry.feedback.alternatives.length > 0 && (
                    <div className="text-xs text-[var(--ink-secondary)] pt-1">
                      <p className="font-semibold text-[var(--ink-primary)] mb-0.5">Practical Alternatives:</p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {entry.feedback.alternatives.map((alt, i) => (
                          <li key={i}><InlineMarkdown content={alt} /></li>
                        ))}
                      </ul>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      <ThirdPartyAIDisclosureDialog
        open={disclosureOpen}
        provider={activeProvider}
        purpose="image_analysis"
        onCancel={() => setDisclosureOpen(false)}
        onConfirm={handleConfirmDisclosure}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteOutfit)}
        title="Delete this style feedback?"
        description={`"${confirmDeleteOutfit?.description ?? ''}" will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete entry"
        onConfirm={() => {
          const entry = confirmDeleteOutfit;
          setConfirmDeleteOutfit(null);
          if (entry) void deleteOutfitEntry(entry.id, true);
        }}
        onCancel={() => setConfirmDeleteOutfit(null)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 21: Breathing & Mindfulness (Serene Atmospheric Sanctuary)          */
/* Intentionally calm, smooth, organic breathing geometry — distinct from HUD */
/* -------------------------------------------------------------------------- */
interface BreathPhase {
  label: 'Inhale' | 'Hold' | 'Exhale' | 'Rest';
  seconds: number;
  scale: number;
}

const BREATH_PATTERNS: Record<
  BreathingSession['pattern'],
  { name: string; subtitle: string; phases: BreathPhase[] }
> = {
  box: {
    name: 'Box Breathing (4-4-4-4)',
    subtitle: 'Balanced 4-second rhythm for mental clarity.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.24 },
      { label: 'Hold', seconds: 4, scale: 1.24 },
      { label: 'Exhale', seconds: 4, scale: 0.8 },
      { label: 'Rest', seconds: 4, scale: 0.8 },
    ],
  },
  coherent: {
    name: 'Coherent Breath (5-5)',
    subtitle: 'Smooth, unhurried cadence without holds.',
    phases: [
      { label: 'Inhale', seconds: 5, scale: 1.24 },
      { label: 'Exhale', seconds: 5, scale: 0.8 },
    ],
  },
  '4-7-8': {
    name: 'Evening Downshift (4-7-8)',
    subtitle: 'Extended exhale to unwind after busy work.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.24 },
      { label: 'Hold', seconds: 7, scale: 1.24 },
      { label: 'Exhale', seconds: 8, scale: 0.78 },
    ],
  },
  calm: {
    name: 'Gentle Reset (4-6)',
    subtitle: 'Accessible everyday rhythm for quick pauses.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.22 },
      { label: 'Exhale', seconds: 6, scale: 0.82 },
    ],
  },
};

function playSoftChime(freq: number) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.95);
    setTimeout(() => ctx.close().catch(() => {}), 1100);
  } catch {
    // ignore audio failure
  }
}

export const BreathingPage: React.FC = () => {
  const { data, logBreathingSession } = useApp();
  const [pattern, setPattern] = useState<BreathingSession['pattern']>('box');
  const [durationMin, setDurationMin] = useState(2);
  const [chimeOn, setChimeOn] = useState(true);
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [phaseSecLeft, setPhaseSecLeft] = useState(4);
  const [reflection, setReflection] = useState('');

  const activeBreathIdRef = useRef<string | null>(null);
  const breathLoggedRef = useRef(false);

  const cfg = BREATH_PATTERNS[pattern];
  const currentPhase = cfg.phases[phaseIdx % cfg.phases.length];
  const targetSec = durationMin * 60;

  useEffect(() => {
    if (!running) {
      setPhaseIdx(0);
      setPhaseSecLeft(cfg.phases[0].seconds);
      setElapsedSec(0);
    } else if (!activeBreathIdRef.current) {
      activeBreathIdRef.current = `br-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      breathLoggedRef.current = false;
    }
  }, [pattern, cfg, running]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setElapsedSec((prev) => Math.min(targetSec, prev + 1));

      setPhaseSecLeft((sec) => {
        if (sec <= 1) {
          setPhaseIdx((p) => {
            const nextP = (p + 1) % cfg.phases.length;
            if (chimeOn) {
              playSoftChime(cfg.phases[nextP].label === 'Inhale' ? 432 : 324);
            }
            return nextP;
          });
          const nextPhase = cfg.phases[(phaseIdx + 1) % cfg.phases.length];
          return nextPhase.seconds;
        }
        return sec - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, targetSec, cfg, phaseIdx, chimeOn]);

  useEffect(() => {
    if (!running || elapsedSec < targetSec || breathLoggedRef.current) return;
    breathLoggedRef.current = true;
    setRunning(false);
    const sessionId = activeBreathIdRef.current ?? `br-${Date.now()}`;
    activeBreathIdRef.current = null;
    void logBreathingSession({
      id: sessionId,
      date: toDateKey(new Date(), data?.preferences.timeZone),
      pattern,
      durationSeconds: targetSec,
      reflection: reflection.trim(),
      createdAt: new Date().toISOString(),
    });
    setReflection('');
    setElapsedSec(0);
  }, [running, elapsedSec, targetSec, pattern, reflection, logBreathingSession, data?.preferences.timeZone]);

  if (!data) return null;

  const stopEarly = async () => {
    setRunning(false);
    if (elapsedSec >= 20) {
      await logBreathingSession({
        id: `br-${Date.now()}`,
        date: toDateKey(),
        pattern,
        durationSeconds: elapsedSec,
        reflection: reflection.trim(),
        createdAt: new Date().toISOString(),
      });
      setReflection('');
    }
    setElapsedSec(0);
  };

  const scale = running ? currentPhase.scale : 1;

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <CommandHeader
        code="BR-00"
        title="Breathing"
        subtitle="Quiet guided breathing rhythms — take a gentle pause anytime."
        telemetry={[
          {
            label: 'Pattern',
            value: cfg.name.split(' ')[0].toUpperCase(),
            accentColor: 'var(--signal-teal)',
            active: true,
          },
          {
            label: 'Sessions',
            value: data.breathingSessions.length,
            accentColor: 'var(--signal-emerald)',
            active: data.breathingSessions.length > 0,
          },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={() => setChimeOn((v) => !v)} className="!min-h-[28px] !py-0.5 !px-2.5">
            {chimeOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {chimeOn ? 'Chime On' : 'Chime Muted'}
          </Button>
        }
      />

      <div className="endfield-stage grid lg:grid-cols-12 gap-5 items-stretch lg:min-h-0 lg:flex-1 px-3 sm:px-5 py-2.5">
        <section
          className="relative overflow-hidden lg:col-span-8 px-2 py-2 flex flex-col items-center justify-between gap-2.5 lg:min-h-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 46%, rgba(45, 212, 191, 0.09) 0%, transparent 58%)',
          }}
        >
          <div className="flex flex-col items-center gap-1.5 w-full">
            <SegmentedTabs
              active={pattern}
              onChange={(p) => !running && setPattern(p)}
              items={[
                { id: 'box', label: 'Box 4-4-4-4' },
                { id: 'coherent', label: 'Coherent 5-5' },
                { id: '4-7-8', label: '4-7-8' },
                { id: 'calm', label: 'Gentle 4-6' },
              ]}
            />
            <p className="text-xs text-[var(--ink-muted)] mt-1">{cfg.subtitle}</p>
          </div>

          <div className="relative w-36 h-36 sm:w-40 sm:h-40 flex items-center justify-center" data-testid="breathing-visualizer">
            <svg
              viewBox="0 0 240 240"
              className="w-full h-full transition-transform duration-1000 ease-in-out"
              style={{ transform: `scale(${scale})` }}
              aria-hidden="true"
            >
              <circle
                cx="120"
                cy="120"
                r="96"
                fill="none"
                stroke="var(--signal-teal)"
                strokeOpacity="0.2"
                strokeWidth="1"
              />
              {[0, 45, 90, 135].map((deg) => (
                <ellipse
                  key={deg}
                  cx="120"
                  cy="120"
                  rx="78"
                  ry="40"
                  fill="var(--signal-teal)"
                  fillOpacity="0.12"
                  stroke="var(--signal-teal)"
                  strokeOpacity="0.38"
                  strokeWidth="1.2"
                  transform={`rotate(${deg} 120 120)`}
                />
              ))}
              <circle
                cx="120"
                cy="120"
                r="50"
                fill="var(--surface-canvas)"
                stroke="var(--signal-teal)"
                strokeWidth="1.5"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                {running ? currentPhase.label : 'Ready'}
              </span>
              <span className="font-mono tabular-nums text-xs text-[var(--ink-muted)] mt-0.5">
                {running ? `${phaseSecLeft}s` : `${durationMin} min`}
              </span>
            </div>
          </div>

          {/* Phase Cadence Rhythm Strip */}
          <div className="w-full max-w-md space-y-3">
            <div className="vossan-bay flex items-center divide-x divide-[var(--border-subtle)] overflow-hidden">
              {cfg.phases.map((ph, idx) => {
                const isActive = running && phaseIdx % cfg.phases.length === idx;
                return (
                  <div
                    key={`${ph.label}-${idx}`}
                    style={{ flexGrow: ph.seconds }}
                    className={`px-2.5 py-1.5 text-center transition-colors ${
                      isActive
                        ? 'bg-[var(--signal-teal)]/18 text-[var(--ink-primary)]'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] block">
                      {ph.label}
                    </span>
                    <span className="font-mono text-[10.5px] font-semibold tabular-nums">{ph.seconds}s</span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              {!running && (
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 5].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDurationMin(m)}
                      className={`px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                        durationMin === m
                          ? 'border-[var(--signal-teal)] bg-[var(--signal-teal)]/15 text-[var(--ink-primary)] font-semibold'
                          : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              )}
              {!running ? (
                <Button size="sm" onClick={() => { if (chimeOn) playSoftChime(432); setRunning(true); }}>
                  <Play className="w-3.5 h-3.5" />
                  Begin Session
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setRunning(false)}>
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </Button>
                  <Button size="sm" variant="ghost" onClick={stopEarly}>
                    <Square className="w-3.5 h-3.5" />
                    Stop Anytime
                  </Button>
                </>
              )}
            </div>
            {running && (
              <p className="text-[11px] font-mono tabular-nums text-[var(--ink-muted)] text-center">
                Elapsed {elapsedSec}s / {targetSec}s
              </p>
            )}
          </div>
        </section>

        <aside className="vossan-bay lg:col-span-4 p-4 flex flex-col gap-3 min-w-0 lg:min-h-0 lg:overflow-y-auto overscroll-contain">
          <div className="space-y-2">
            <SectionHeader title="Reflection (optional)" />
            <TextArea
              rows={2}
              placeholder="How do you feel after this reset?"
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
            />
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] flex-1 flex flex-col gap-2">
            <SectionHeader title="Session History" subtitle={`${data.breathingSessions.length} logged`} />
            {data.breathingSessions.length === 0 ? (
              <div className="flex-1 flex flex-col justify-center border-l-2 border-[var(--border-subtle)] pl-3 py-4 text-xs text-[var(--ink-muted)]">
                No sessions yet. Complete a calm reset to record it here.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]/60 text-xs">
                {data.breathingSessions.slice(0, 8).map((s) => (
                  <li key={s.id} className="py-2 first:pt-0 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--ink-primary)] truncate">{BREATH_PATTERNS[s.pattern].name}</p>
                      {s.reflection && <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 line-clamp-1">{s.reflection}</p>}
                    </div>
                    <span className="font-mono tabular-nums text-[10.5px] text-[var(--ink-muted)] shrink-0">
                      {Math.round(s.durationSeconds / 60) || 1}m · {s.date.slice(5)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Open Hairline Pattern Comparison Strip */}
      <div className="vossan-bay shrink-0 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]/70 overflow-hidden">
        {(Object.keys(BREATH_PATTERNS) as Array<BreathingSession['pattern']>).map((key) => {
          const item = BREATH_PATTERNS[key];
          const isSelected = pattern === key;
          const cycleSec = item.phases.reduce((sum, p) => sum + p.seconds, 0);
          return (
            <button
              key={key}
              type="button"
              disabled={running}
              onClick={() => setPattern(key)}
              className={`relative text-left px-3 py-2 transition-colors cursor-pointer disabled:opacity-60 flex flex-col justify-between gap-0.5 ${
                isSelected
                  ? 'bg-[var(--signal-teal)]/10'
                  : 'hover:bg-[var(--surface-subtle)]/40'
              }`}
            >
              {isSelected && (
                <span aria-hidden="true" className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-[var(--signal-teal)]" />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--signal-teal)]">
                  {cycleSec}s cycle
                </span>
                {isSelected && (
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-primary)] font-semibold">Active</span>
                )}
              </div>
              <p className="font-display text-xs font-semibold text-[var(--ink-primary)]">{item.name}</p>
              <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">{item.subtitle}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
