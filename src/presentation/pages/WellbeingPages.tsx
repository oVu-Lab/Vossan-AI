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
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel } from '../design-system/hud';

/* -------------------------------------------------------------------------- */
/* Screen 19: Posture & Ergonomics Wellness (Clean, Clutter-Free Analysis)    */
/* -------------------------------------------------------------------------- */
export const WellnessPage: React.FC = () => {
  const { data, services, saveWellnessEntry, deleteWellnessEntry } = useApp();
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<WellnessEntry | null>(null);
  const [checklist, setChecklist] = useState({
    screenAtEyeLevel: true,
    shouldersRelaxed: true,
    feetSupported: true,
    tookMovementBreak: false,
    lightingComfortable: true,
  });
  const [notes, setNotes] = useState('');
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

  const handleSaveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveWellnessEntry({
      id: `well-${Date.now()}`,
      date: toDateKey(),
      method: cameraActive ? 'camera-snapshot' : 'manual',
      checklist,
      observations: computeObservations(),
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    });
    setNotes('');
    stopCamera();
  };

  return (
    <div className="space-y-2.5">
      <PageHeader
        kicker="Ergonomic Awareness"
        title="Posture & Workspace Wellness"
        subtitle="Non-medical desk ergonomics and self-check habits."
      />

      <ChamferPanel chamfer="sm" className="px-3 py-2 flex items-center gap-2 text-[11px] text-[var(--ink-secondary)]">
        <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
        <p className="leading-snug">
          <strong className="text-[var(--ink-primary)]">Privacy & Non-Medical Notice:</strong> Camera preview stays
          100% local in your browser and no photos or frames are ever saved or uploaded. Consult a clinician for persistent pain.
        </p>
      </ChamferPanel>

      <div className="grid lg:grid-cols-12 gap-3 items-start">
        <ChamferPanel chamfer="md" className="lg:col-span-6 p-3.5 space-y-2.5">
          <SectionHeader title="Manual Ergonomic Checklist" subtitle="No camera required" />
          <form onSubmit={handleSaveCheckin} className="space-y-2.5">
            <div className="space-y-1.5">
              {(
                [
                  { key: 'screenAtEyeLevel', label: 'Top of screen sits comfortably near eye level' },
                  { key: 'shouldersRelaxed', label: 'Shoulders feel relaxed and elbows rest near 90°' },
                  { key: 'feetSupported', label: 'Feet are resting flat on the floor or a support' },
                  { key: 'tookMovementBreak', label: 'Took a brief standing or stretching break in the past hour' },
                  { key: 'lightingComfortable', label: 'Room lighting is balanced without harsh screen glare' },
                ] as const
              ).map((item) => (
                <label key={item.key} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checklist[item.key]}
                    onChange={() => setChecklist((c) => ({ ...c, [item.key]: !c[item.key] }))}
                    className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <div className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-primary)] font-semibold">
                General Ergonomic Observations
              </p>
              {computeObservations().map((o, idx) => (
                <p key={idx} className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                  • {o}
                </p>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
              <div className="flex-1">
                <TextArea
                  label="Notes (optional)"
                  rows={1}
                  placeholder="e.g., Adjusted laptop stand height"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" className="shrink-0">
                <Activity className="w-3.5 h-3.5" />
                Save Check-In
              </Button>
            </div>
          </form>
        </ChamferPanel>

        <div className="lg:col-span-6 space-y-3 min-w-0">
          <ChamferPanel chamfer="md" className="p-3.5 space-y-2.5">
            <SectionHeader
              title="Optional Local Alignment Mirror"
              subtitle="Local posture mirror with horizon guide"
            />
            {!caps.cameraAvailable ? (
              <p className="text-xs text-[var(--ink-muted)]">
                Camera hardware is unavailable in this browser. Use the manual checklist on the left.
              </p>
            ) : !cameraActive ? (
              <div className="space-y-2.5">
                <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                  Camera is only requested when activated. Video stays strictly on-device and is never uploaded.
                </p>
                <Button size="sm" variant="secondary" onClick={handleRequestCamera}>
                  <Camera className="w-3.5 h-3.5" />
                  Enable Local Camera Mirror
                </Button>
                {cameraError && <ErrorState message={cameraError} />}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative overflow-hidden bg-black aspect-video max-h-52 image-frame-inset">
                  <video ref={videoRef} muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-full border-t border-dashed border-white/55" />
                    <div className="h-full border-l border-dashed border-white/35 absolute" />
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                  <span>Align shoulders gently with the horizontal guide.</span>
                  <Button size="sm" variant="secondary" onClick={stopCamera}>
                    Stop Camera
                  </Button>
                </div>
              </div>
            )}
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3.5 space-y-2.5">
            <SectionHeader
              title="Recent Check-Ins"
              subtitle={`${data.wellnessEntries.length} saved locally`}
            />
            {data.wellnessEntries.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)] leading-snug">
                Complete and save the ergonomic checklist on the left to build your local workspace posture history.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-[240px] overflow-y-auto overscroll-contain">
                {data.wellnessEntries.slice(0, 6).map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-start justify-between gap-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-mono text-[10px] text-[var(--ink-primary)]">
                        {entry.date} · {entry.method === 'camera-snapshot' ? 'mirror check' : 'manual'}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)] leading-snug">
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
                      className="shrink-0 p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ChamferPanel>
        </div>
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

  return (
    <div className="space-y-3">
      <PageHeader
        kicker="Wardrobe Coordination"
        title="Style & Outfit Feedback"
        subtitle="Clothing-focused guidance on color harmony, layering, and occasion suitability."
      />

      <div className="grid lg:grid-cols-12 gap-3 items-start">
        <ChamferPanel chamfer="md" className="lg:col-span-5 p-3.5 space-y-2.5">
          <SectionHeader title="Upload Outfit Photo" subtitle="Sent only for analysis · Not stored locally" />
          <Select
            label="Target Occasion"
            value={occasion}
            onChange={(e) => setOccasion(e.target.value)}
            options={[
              { value: 'Smart Casual / Office', label: 'Smart Casual / Office' },
              { value: 'Interview / Presentation', label: 'Interview / Presentation' },
              { value: 'Relaxed Weekend', label: 'Relaxed Weekend' },
              { value: 'Evening Dinner / Event', label: 'Evening Dinner / Event' },
              { value: 'Travel & Comfort', label: 'Travel & Comfort' },
            ]}
          />
          <Input
            label="Context note (optional)"
            placeholder="e.g., Cooler weather, outdoor lunch"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <label className="flex flex-col items-center justify-center p-4 chamfer-sm border border-dashed border-[var(--border-strong)] bg-[var(--surface-canvas)] hover:border-[var(--accent-primary)] cursor-pointer text-center transition-colors">
            <Upload className="w-5 h-5 text-[var(--ink-muted)] mb-1" />
            <span className="text-xs font-medium">Choose outfit photograph</span>
            <span className="text-[11px] text-[var(--ink-muted)] mt-0.5">JPEG, PNG, WebP · Max 5 MB</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} className="sr-only" />
          </label>
          {previewUrl && (
            <img src={previewUrl} alt="Selected outfit preview" className="w-full max-h-44 object-cover image-frame-inset" />
          )}
          {error && <ErrorState message={error} onRetry={imagePayload ? handleAnalyze : undefined} />}
          <Button size="sm" onClick={handleAnalyze} disabled={!imagePayload || loading} className="w-full">
            <Palette className="w-3.5 h-3.5" />
            {loading ? 'Reviewing Color & Fit Choices...' : 'Get Clothing Feedback'}
          </Button>
        </ChamferPanel>

        <section className="lg:col-span-7 space-y-2.5">
          <SectionHeader title="Saved Style Notes" subtitle={`${data.outfitEntries.length} reviews`} />
          {data.outfitEntries.length === 0 ? (
            <ChamferPanel chamfer="md" className="p-6 text-center text-xs text-[var(--ink-muted)] border-dashed">
              Upload a flat-lay or outfit photo to receive calm, practical styling notes here.
            </ChamferPanel>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto overscroll-contain pr-1">
              {data.outfitEntries.map((entry) => (
                <ChamferPanel as="article" key={entry.id} chamfer="md" className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                        {entry.date} · {entry.occasion}
                      </p>
                      <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)] mt-0.5 truncate">{entry.description}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOutfit(entry)}
                      aria-label="Delete style feedback"
                      className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Color Coordination</p>
                      <MarkdownView content={entry.feedback.colorCoordination} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                    <div className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Clothing Combinations</p>
                      <MarkdownView content={entry.feedback.combinations} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                    <div className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Context Suitability</p>
                      <MarkdownView content={entry.feedback.contextSuitability} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                    <div className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-primary)] font-semibold">Styling Consistency</p>
                      <MarkdownView content={entry.feedback.consistency} compact className="text-[var(--ink-secondary)] mt-0.5" />
                    </div>
                  </div>
                  {entry.feedback.alternatives.length > 0 && (
                    <div className="text-xs text-[var(--ink-secondary)]">
                      <p className="font-semibold text-[var(--ink-primary)] mb-0.5">Practical Alternatives:</p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {entry.feedback.alternatives.map((alt, i) => (
                          <li key={i}><InlineMarkdown content={alt} /></li>
                        ))}
                      </ul>
                    </div>
                  )}
                </ChamferPanel>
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
    <div className="space-y-3">
      <PageHeader
        kicker="Calm Reset"
        title="Breathing & Mindfulness"
        subtitle="Gentle visual breathing pacing for everyday calm and focus (non-medical)."
        actions={
          <Button variant="secondary" size="sm" onClick={() => setChimeOn((v) => !v)}>
            {chimeOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {chimeOn ? 'Soft Chime On' : 'Chime Muted'}
          </Button>
        }
      />

      <div className="grid lg:grid-cols-12 gap-3 items-start">
        <section
          className="relative overflow-hidden lg:col-span-8 border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5 sm:p-4 flex flex-col items-center space-y-2.5"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 45%, rgba(45, 212, 191, 0.10) 0%, transparent 62%)',
          }}
        >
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
          <p className="text-[11px] text-[var(--ink-secondary)] text-center">{cfg.subtitle}</p>

          <div className="relative w-36 h-36 sm:w-40 sm:h-40 flex items-center justify-center my-1" data-testid="breathing-visualizer">
            <svg
              viewBox="0 0 240 240"
              className="w-full h-full transition-transform duration-1000 ease-in-out"
              style={{ transform: `scale(${scale})` }}
              aria-hidden="true"
            >
              <circle
                cx="120"
                cy="120"
                r="92"
                fill="none"
                stroke="var(--signal-teal)"
                strokeOpacity="0.22"
                strokeWidth="1"
              />
              {[0, 45, 90, 135].map((deg) => (
                <ellipse
                  key={deg}
                  cx="120"
                  cy="120"
                  rx="76"
                  ry="40"
                  fill="var(--signal-teal)"
                  fillOpacity="0.14"
                  stroke="var(--signal-teal)"
                  strokeOpacity="0.42"
                  strokeWidth="1.2"
                  transform={`rotate(${deg} 120 120)`}
                />
              ))}
              <circle
                cx="120"
                cy="120"
                r="48"
                fill="var(--surface-elevated)"
                stroke="var(--signal-teal)"
                strokeWidth="1.8"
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

          <div className="flex flex-wrap items-center justify-center gap-2">
            {!running && (
              <div className="flex items-center gap-1">
                {[1, 2, 3, 5].map((m) => (
                  <Button key={m} size="sm" variant={durationMin === m ? 'primary' : 'secondary'} onClick={() => setDurationMin(m)}>
                    {m}m
                  </Button>
                ))}
              </div>
            )}
            {!running ? (
              <Button size="md" onClick={() => { if (chimeOn) playSoftChime(432); setRunning(true); }}>
                <Play className="w-3.5 h-3.5" />
                Begin Session
              </Button>
            ) : (
              <>
                <Button size="md" variant="secondary" onClick={() => setRunning(false)}>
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
            <p className="text-[11px] font-mono tabular-nums text-[var(--ink-muted)]">
              Elapsed {elapsedSec}s / {targetSec}s
            </p>
          )}
        </section>

        <div className="lg:col-span-4 space-y-2.5">
          <div className="border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5 space-y-2">
            <SectionHeader title="Optional Reflection" subtitle="Saved on completion" />
            <TextArea
              rows={2}
              placeholder="Notice how your shoulders, pace, or attention feel..."
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
            />
          </div>

          <div className="border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5 space-y-2">
            <SectionHeader title="Session History" subtitle={`${data.breathingSessions.length} sessions`} />
            {data.breathingSessions.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">Completed sessions will appear here.</p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] text-xs max-h-[210px] overflow-y-auto overscroll-contain pr-1">
                {data.breathingSessions.slice(0, 8).map((s) => (
                  <li key={s.id} className="py-1.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--ink-primary)] truncate">{BREATH_PATTERNS[s.pattern].name}</p>
                      {s.reflection && <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 line-clamp-1">{s.reflection}</p>}
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-[var(--ink-muted)] shrink-0">
                      {Math.round(s.durationSeconds / 60) || 1}m · {s.date.slice(5)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
