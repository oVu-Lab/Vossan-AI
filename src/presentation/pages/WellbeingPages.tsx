import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Palette,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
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
  SectionHeader,
  SegmentedTabs,
  TactileRatingControl,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader } from '../design-system/hud';
import { triggerMicroHaptic } from '../design-system/interactionCraft';

/* -------------------------------------------------------------------------- */
/* Screen 19: Posture & Ergonomics Wellness (Pinned 7:5 Cockpit)              */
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

  const toggleDrill = (drillId: string) => {
    setCompletedDrills((prev) => {
      const exists = prev.includes(drillId);
      const next = exists ? prev.filter((id) => id !== drillId) : [...prev, drillId];
      if (!exists) {
        setChecklist((c) => ({ ...c, tookMovementBreak: true }));
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      <CommandHeader
        code="WL-01"
        title="Vitality & Ergonomics"
        subtitle="Non-medical posture check-in & quick desk resets"
        telemetryTestId="wellness-telemetry-ribbon"
        telemetry={[
          {
            label: 'Readiness',
            value: `${ergonomicScore}%`,
            accentColor: 'var(--endfield-accent)',
            active: checkedCount > 0,
          },
          {
            label: 'Check-Ins',
            value: data.wellnessEntries.length,
            accentColor: 'var(--signal-emerald)',
            active: data.wellnessEntries.length > 0,
          },
        ]}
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

      {/* Asymmetric 7:5 Operating Split — Single Focal Check-In Stage + Quiet Right Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch lg:min-h-0 lg:flex-1 pt-0.5">
        <section
          aria-label="Vitality check-in workspace"
          data-testid="wellness-primary-stage"
          className="lg:col-span-7 min-w-0 flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto overscroll-contain pr-1"
        >
          {leftTab === 'checkin' ? (
            <form onSubmit={handleSaveCheckin} className="flex flex-col gap-3.5">
              {/* Focal Point: Tactile 1–5 Magnetic Detent Vitality Selector */}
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
              <div className="space-y-0.5 border-t border-[var(--border-subtle)] pt-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] mb-1">
                  Posture &amp; Setup ({checkedCount}/5)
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
                    className="flex items-center justify-between gap-2 py-2 px-2 border-b border-[var(--border-subtle)]/70 hover:bg-[var(--vossan-l1-well)]/45 text-xs text-[var(--ink-primary)] cursor-pointer transition-colors"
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
                      }}
                    />
                  </label>
                ))}
              </div>

              {/* Single-Line Live Recommendation */}
              <p className="border-l-2 border-[var(--endfield-accent)]/60 pl-3 py-0.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
                {computeObservations()[0]}
              </p>

              {/* Notes + Single Focal CTA */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                <div className="flex-1 min-w-0">
                  <Input
                    aria-label="Notes (optional)"
                    placeholder="Notes (optional, e.g., Raised laptop stand)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  data-testid="wellness-save-checkin-cta"
                  className="vossan-focal-cta min-h-[38px] px-5 py-1.5 text-xs shrink-0"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Save Check-In</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                Tap each reset drill when complete
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {deskDrills.map((drill) => {
                  const done = completedDrills.includes(drill.id);
                  return (
                    <button
                      key={drill.id}
                      type="button"
                      data-completed={done ? 'true' : 'false'}
                      aria-pressed={done}
                      onClick={() => {
                        triggerMicroHaptic('detent');
                        toggleDrill(drill.id);
                      }}
                      className="vossan-habit-bay text-left px-3.5 py-3 cursor-pointer flex flex-col justify-between gap-1.5"
                      style={{ '--habit-accent': done ? 'var(--signal-emerald)' : 'var(--endfield-accent)' } as React.CSSProperties}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tabular-nums text-[var(--endfield-accent)]">
                          {drill.duration}
                        </span>
                        <span
                          className={`font-mono text-[10px] uppercase tracking-[0.08em] ${
                            done ? 'text-[var(--signal-emerald)] font-semibold' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {done ? 'Done ✓' : 'Start'}
                        </span>
                      </div>
                      <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">{drill.title}</p>
                      <p className="text-xs text-[var(--ink-secondary)] leading-snug">{drill.cue}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Quiet Right Hairline Rail: Mirror / Full-Height Check-In History */}
        <aside
          aria-label="Mirror and check-in history"
          className="lg:col-span-5 min-w-0 flex flex-col gap-3 border-t lg:border-t-0 lg:border-l lg:border-[var(--border-subtle)]/75 pt-3 lg:pt-0 lg:pl-5 lg:min-h-0"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] shrink-0">
            <span className="endfield-invert-plate whitespace-nowrap shrink-0">WL-02</span>
            <SegmentedTabs<'mirror' | 'history'>
              ariaLabel="Wellness console view"
              active={rightTab}
              onChange={setRightTab}
              items={[
                { id: 'mirror', label: 'Mirror' },
                { id: 'history', label: 'History' },
              ]}
            />
          </div>

          {rightTab === 'mirror' ? (
            <div className="flex-1 min-h-0 flex flex-col justify-center gap-3">
              {!caps.cameraAvailable ? (
                <p className="text-xs text-[var(--ink-muted)]">
                  Camera unavailable in this browser.
                </p>
              ) : !cameraActive ? (
                <div className="vossan-command-well p-6 flex flex-col items-center justify-center text-center gap-3 min-h-[220px]">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                    Local Posture Mirror
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] max-w-xs leading-relaxed">
                    On-device video only. Never uploaded or saved.
                  </p>
                  <button
                    type="button"
                    onClick={handleRequestCamera}
                    className="vossan-arm-latch h-8 px-3.5 text-[11px] cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Enable Camera Mirror</span>
                  </button>
                  {cameraError && <div className="w-full"><ErrorState message={cameraError} /></div>}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="relative overflow-hidden bg-black aspect-video max-h-64 image-frame-inset">
                    <video ref={videoRef} muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-full border-t border-dashed border-white/55" />
                      <div className="h-full border-l border-dashed border-white/35 absolute" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                    <span>Align shoulders with the guide.</span>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="vossan-arm-latch h-7 px-3 text-[10.5px] cursor-pointer"
                    >
                      Stop Camera
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="wellness-history-stream"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1"
            >
              {data.wellnessEntries.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-xs font-medium text-[var(--ink-secondary)]">No check-ins recorded yet</p>
                  <p className="text-[11px] text-[var(--ink-muted)] mt-1 max-w-xs mx-auto leading-relaxed">
                    Save your first posture &amp; vitality check-in on the left to build your ergonomic log.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2 pb-1">
                  {data.wellnessEntries.slice(0, 20).map((entry) => (
                    <li
                      key={entry.id}
                      className="vossan-habit-bay group px-3 py-2.5 flex items-start justify-between gap-2.5"
                      style={{ '--habit-accent': 'var(--signal-emerald)' } as React.CSSProperties}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-mono text-[10px] tabular-nums uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                          {entry.date} · {entry.method === 'camera-snapshot' ? 'mirror check' : 'manual'}
                        </p>
                        <p className="text-xs font-medium text-[var(--ink-primary)] leading-snug">
                          {entry.observations[0]}
                        </p>
                        {entry.observations[1] && (
                          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug line-clamp-1">
                            {entry.observations[1]}
                          </p>
                        )}
                        {entry.notes && (
                          <p className="text-[11px] italic text-[var(--ink-muted)] truncate">Note: {entry.notes}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEntry(entry)}
                        aria-label={`Delete wellness entry ${entry.date}`}
                        className="mecha-hit-expand shrink-0 p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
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
/* Screen 20: Style & Outfit Feedback (Pinned 7:5 Asymmetric Cockpit)         */
/* -------------------------------------------------------------------------- */
export const OutfitFeedbackPage: React.FC = () => {
  const { data, services, saveOutfitEntry, deleteOutfitEntry, updatePreferences } = useApp();
  const [confirmDeleteOutfit, setConfirmDeleteOutfit] = useState<OutfitEntry | null>(null);
  const [occasion, setOccasion] = useState('Smart Casual / Office');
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

  const occasionOptions = [
    'Smart Casual / Office',
    'Interview / Presentation',
    'Relaxed Weekend',
    'Evening Dinner / Event',
    'Travel & Comfort',
  ];

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      <CommandHeader
        code="ST-01"
        title="Style & Outfit Feedback"
        subtitle="Clothing-only critique · Photos stay private and are never saved"
        telemetry={[
          {
            label: 'Saved',
            value: data.outfitEntries.length,
            accentColor: 'var(--accent-primary)',
            active: data.outfitEntries.length > 0,
          },
        ]}
      />

      {/* Asymmetric 7:5 Split: Primary Upload & Occasion Setup + Quiet Critique Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch lg:min-h-0 lg:flex-1 pt-0.5">
        <section
          aria-label="Outfit upload and occasion setup"
          data-testid="style-primary-stage"
          className="lg:col-span-7 min-w-0 flex flex-col gap-3.5 lg:min-h-0 lg:overflow-y-auto overscroll-contain pr-1"
        >
          {/* Occasion Selector */}
          <div className="space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Occasion
            </p>
            <div
              role="group"
              aria-label="Select outfit occasion"
              className="flex flex-wrap items-center gap-1.5"
            >
              {occasionOptions.map((occ) => {
                const selected = occasion === occ;
                return (
                  <button
                    key={occ}
                    type="button"
                    aria-pressed={selected}
                    data-active={selected ? 'true' : 'false'}
                    onClick={() => {
                      triggerMicroHaptic('tap');
                      setOccasion(occ);
                    }}
                    className="vossan-cockpit-switch px-3 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                  >
                    {occ}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Focal Point: Photo Upload Dropzone */}
          <label
            data-testid="style-upload-dropzone"
            className="vossan-command-well flex flex-col items-center justify-center py-7 px-5 border border-dashed border-[var(--border-strong)] hover:border-[var(--endfield-accent)] cursor-pointer text-center transition-colors"
          >
            <Upload className="w-5 h-5 text-[var(--endfield-accent)] mb-2" />
            <span className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              {previewUrl ? 'Replace outfit photo' : 'Choose outfit photo'}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] mt-1">
              JPEG · PNG · WebP · Max 5 MB · Processed on demand
            </span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} className="sr-only" />
          </label>

          {previewUrl && (
            <div className="relative flex items-center gap-3 p-2 border border-[var(--border-subtle)] bg-[var(--vossan-l1-well)]">
              <img src={previewUrl} alt="Selected outfit preview" className="h-20 w-20 object-cover shrink-0 image-frame-inset" />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--signal-emerald)]">
                  Photo Ready
                </p>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                  Queued for one-time clothing-only critique.
                </p>
              </div>
              <button
                type="button"
                aria-label="Remove selected photo"
                onClick={() => {
                  setPreviewUrl(null);
                  setImagePayload(null);
                }}
                className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Context Note + Single Focal Analyze CTA */}
          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <div className="flex-1 min-w-0">
              <Input
                label="Context note (optional)"
                placeholder="e.g., Cooler weather, outdoor lunch"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <button
              type="button"
              data-testid="style-analyze-cta"
              onClick={handleAnalyze}
              disabled={!imagePayload || loading}
              className="vossan-focal-cta min-h-[38px] px-5 py-1.5 text-xs shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{loading ? 'Analyzing...' : 'Get Clothing Feedback'}</span>
            </button>
          </div>

          {error && <ErrorState message={error} onRetry={imagePayload ? handleAnalyze : undefined} />}
        </section>

        {/* Quiet Right Hairline Rail: AI Critique Output & Past Notes */}
        <aside
          aria-label="Saved style notes"
          className="lg:col-span-5 min-w-0 flex flex-col gap-3 border-t lg:border-t-0 lg:border-l lg:border-[var(--border-subtle)]/75 pt-3 lg:pt-0 lg:pl-5 lg:min-h-0"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] shrink-0">
            <span className="endfield-invert-plate whitespace-nowrap shrink-0">ST-02</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Critique &amp; Notes
            </span>
          </div>

          <div
            data-testid="style-notes-stream"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1"
          >
            {data.outfitEntries.length === 0 ? (
              <div className="py-6 space-y-5">
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                  Upload a photo to receive structured, clothing-only feedback across four dimensions:
                </p>
                <div className="space-y-2.5">
                  {[
                    { code: '01', label: 'Color Harmony' },
                    { code: '02', label: 'Layering & Pairing' },
                    { code: '03', label: 'Occasion Fit' },
                    { code: '04', label: 'Practical Swaps' },
                  ].map((pillar) => (
                    <div
                      key={pillar.code}
                      className="border-l-2 border-[var(--endfield-accent)]/55 pl-3 py-1 flex items-baseline gap-2.5"
                    >
                      <span className="font-mono text-[10px] tabular-nums text-[var(--endfield-accent)]">
                        {pillar.code}
                      </span>
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
                        {pillar.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3 pb-1">
                {data.outfitEntries.map((entry) => (
                  <article
                    key={entry.id}
                    className="vossan-habit-bay group px-3.5 py-3 space-y-2.5"
                    style={{ '--habit-accent': 'var(--endfield-accent)' } as React.CSSProperties}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-mono tabular-nums uppercase tracking-[0.08em] text-[var(--ink-muted)]">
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
                        className="mecha-hit-expand p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 text-xs">
                      <div className="border-l-2 border-[var(--endfield-accent)]/50 pl-2.5">
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Color Coordination</p>
                        <MarkdownView content={entry.feedback.colorCoordination} compact className="text-[var(--ink-secondary)] mt-0.5" />
                      </div>
                      <div className="border-l-2 border-[var(--endfield-accent)]/50 pl-2.5">
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Clothing Combinations</p>
                        <MarkdownView content={entry.feedback.combinations} compact className="text-[var(--ink-secondary)] mt-0.5" />
                      </div>
                      <div className="border-l-2 border-[var(--border-strong)] pl-2.5">
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Context Suitability</p>
                        <MarkdownView content={entry.feedback.contextSuitability} compact className="text-[var(--ink-secondary)] mt-0.5" />
                      </div>
                      <div className="border-l-2 border-[var(--border-strong)] pl-2.5">
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Styling Consistency</p>
                        <MarkdownView content={entry.feedback.consistency} compact className="text-[var(--ink-secondary)] mt-0.5" />
                      </div>
                    </div>
                    {entry.feedback.alternatives.length > 0 && (
                      <div className="text-xs text-[var(--ink-secondary)] pt-1 border-t border-[var(--border-subtle)]/70">
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold mb-0.5">
                          Practical Alternatives
                        </p>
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
          </div>
        </aside>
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
