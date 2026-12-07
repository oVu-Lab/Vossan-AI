# Vossan HUD v2 Design System

The HUD v2 visual system is implemented in `src/index.css` and `src/presentation/design-system/`. It uses a dark instrument-console aesthetic for the public marketing experience and a high-contrast light/dark theme for the workspace.

## Tokens

### Surfaces and ink

- Light canvas/elevated/panel: `#F0F4F9` / `#FAFCFF` / `#FFFFFF`.
- Dark canvas/elevated/panel: `#03060D` / `#0A1120` / `#0D1525`.
- Dark glass panel: `rgba(10, 18, 32, 0.62)`; the solid panel token remains available to dialogs and controls.
- Primary and secondary dark ink: `#F1F6FC` / `#A6BAD3`.
- Subtle and strong borders: `rgba(148, 184, 224, 0.11)` / `rgba(148, 197, 255, 0.34)`.

### Signals and typography

- Dark primary signal is glacier cyan `#22D3EE`; its readable text/accent token is `#67E8F9`.
- Semantic signals are emerald `#34D399`, amber `#FBBF24`, and coral `#F87171`.
- Plus Jakarta Sans is the body/display face, JetBrains Mono is for telemetry, and Orbitron is limited to HUD numerals and labels. Latin-subset files are self-hosted with `font-display: swap`.
- Display and heading scales are `--type-display` and `--type-h2`; use the HUD utility classes rather than hard-coded sizes where possible.

### Geometry and motion

- Structural surfaces use chamfered corners (`--chamfer-xs` through `--chamfer-lg`) rather than rounded cards.
- Motion tokens define micro, UI, panel, and hero durations; transforms and opacity are preferred for animation.
- Cosmetic `data-accent` palettes remain compatible with stored profile values.

## Components

- `useHudIntensity` resolves `minimal`, `standard`, or `max` from preferences, honors reduced motion, and reports a paused state while the document is hidden. Effects should use the resolved level and pause state rather than maintaining independent settings.
- `HudPanel.tsx` provides the coded, status-aware dashboard panel frame; `hud.tsx` provides `ChamferPanel`, `TelemetryChip`, `XpLevelRing`, `StreakEnergyMeter`, `HexBadge`, `SegmentedGauge`, and the other HUD primitives.
- `HudChartFrame.tsx` and `hudCharts.tsx` frame charts with text summaries and accessible data equivalents.
- `CommandPalette.tsx` provides keyboard navigation and route actions, including focus-session duration presets.
- `primitives.tsx` provides accessible buttons, inputs, selects, dialogs, headers, and base empty/error/skeleton states. `HudSkeleton`, `HudEmptyState`, and `HudAlert` provide their instrument-console variants.
- `AppShell.tsx` renders compact HUD toasts with semantic status roles, a three-item visible limit, and pauseable dismissal timers.
- `BrandMark.tsx` and `OrbitalSignalSigil.tsx`: shared Vossan identity and orbital signal marks.
- `Sheet.tsx`: mobile navigation sheet with modal focus behavior.

Prefer one surface per content group, hairline borders, clear type hierarchy, and touch targets of at least 44px for primary mobile controls. Place `.hud-scrim` behind text when layered/animated backdrops reduce legibility.

## Effects and feedback

`src/presentation/effects/` contains optional, lazy-loaded visual and device effects. `ScanSweep` and `DataTicks` provide restrained panel details; `ParticleBurst` is an imperative, short-lived canvas effect loaded on demand; `useParallax` is a single-loop pointer effect for the dashboard; and `haptics` exposes the user-configurable touch feedback preference. Keep all effects gated by HUD intensity, pause them while hidden or offscreen where applicable, and ensure the Minimal setting remains fully usable without decorative motion. `design-system/sound.ts` uses the Web Audio synth for short, gesture-triggered interface cues.

## Accessibility

The contrast checks live in `accessibilityContrast.test.ts`; semantic controls are covered by `accessibilitySemantics.test.tsx`. Keep body text at WCAG AA contrast, large text and UI boundaries at 3:1 or better, and pair semantic color with labels or icons. `prefers-reduced-motion: reduce` disables the HUD animation classes and interactive effects; typing content is shown immediately. `prefers-reduced-transparency: reduce` disables blur/noise and uses solid panels.
