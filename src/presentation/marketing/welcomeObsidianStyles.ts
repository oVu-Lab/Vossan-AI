export const WELCOME_OBSIDIAN_CSS = `@layer components {
.obsidian-welcome-root {
  --obs-bg: #edf1f6;
  --obs-plate: #ffffff;
  --obs-plate-elev: #f7f9fc;
  --obs-plate-recess: #e3e9f2;
  --obs-hairline: rgba(11, 18, 32, 0.11);
  --obs-hairline-strong: rgba(11, 18, 32, 0.22);
  --obs-anchor-bg: #0b1220;
  --obs-anchor-ink: #f8fafc;
  --obs-ink: #0a101b;
  --obs-ink-2: #334155;
  --obs-ink-muted: #4b5c73;
  --obs-cyan: #0052cc;
  --obs-emerald: #047857;
  --obs-signal: #d9480f;
  --obs-grid: rgba(11, 18, 32, 0.042);
  --obs-specular-edge: rgba(255, 255, 255, 0.95);
  --obs-plane-shadow: 0 24px 56px -28px rgba(11, 18, 32, 0.16), 0 1px 2px rgba(11, 18, 32, 0.05);
  --ptr-x: 50%;
  --ptr-y: 18%;
  background-color: var(--obs-bg);
  color: var(--obs-ink);
}

.dark .obsidian-welcome-root {
  --obs-bg: #04060b;
  --obs-plate: #090e18;
  --obs-plate-elev: #0e1523;
  --obs-plate-recess: #060911;
  --obs-hairline: rgba(148, 194, 232, 0.13);
  --obs-hairline-strong: rgba(148, 194, 232, 0.26);
  --obs-anchor-bg: #eef4fb;
  --obs-anchor-ink: #04060b;
  --obs-ink: #eef4fb;
  --obs-ink-2: #cedbeb;
  --obs-ink-muted: #93a8c2;
  --obs-cyan: #2cf6ff;
  --obs-emerald: #0ee89a;
  --obs-signal: #ff6b1a;
  --obs-grid: rgba(148, 194, 232, 0.048);
  --obs-specular-edge: rgba(214, 244, 255, 0.16);
  --obs-plane-shadow: 0 32px 72px -30px rgba(0, 0, 0, 0.92), inset 0 1px 0 var(--obs-specular-edge);
}

/* Architectural Obsidian Backdrop: restrained faceted planes + 0fps pointer specular sheen */
.obsidian-backdrop-grid {
  background-color: var(--obs-bg);
  background-image:
    radial-gradient(540px circle at var(--ptr-x, 50%) var(--ptr-y, 18%), rgba(0, 82, 204, 0.055), transparent 68%),
    linear-gradient(118deg, rgba(11, 18, 32, 0.03) 0%, transparent 38%, rgba(0, 82, 204, 0.025) 68%, transparent 100%),
    linear-gradient(to right, var(--obs-grid) 1px, transparent 1px),
    linear-gradient(to bottom, var(--obs-grid) 1px, transparent 1px);
  background-size: 100% 100%, 100% 100%, 64px 64px, 64px 64px;
}

.dark .obsidian-backdrop-grid {
  background-image:
    radial-gradient(580px circle at var(--ptr-x, 50%) var(--ptr-y, 18%), rgba(44, 246, 255, 0.075), transparent 66%),
    linear-gradient(122deg, rgba(44, 246, 255, 0.04) 0%, transparent 36%, rgba(255, 107, 26, 0.025) 72%, transparent 100%),
    linear-gradient(to right, var(--obs-grid) 1px, transparent 1px),
    linear-gradient(to bottom, var(--obs-grid) 1px, transparent 1px);
  background-size: 100% 100%, 100% 100%, 64px 64px, 64px 64px;
}

/* De-Boxed Monolithic Cut-Obsidian / Honed Ceramic Tonal Plane (no 4-sided 1px cage) */
.obsidian-plane {
  position: relative;
  background: var(--obs-plate);
  box-shadow: var(--obs-plane-shadow);
}

.dark .obsidian-plane {
  background: linear-gradient(172deg, #0d1422 0%, #090e18 48%, #060a12 100%);
}

.obsidian-plane::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 2px;
  pointer-events: none;
  background: linear-gradient(90deg, var(--obs-signal) 0%, var(--obs-cyan) 42%, transparent 100%);
}

/* Subtle Tonal Surface (elevation without 4-sided border cages) */
.obsidian-surface {
  background: var(--obs-plate-elev);
  box-shadow: inset 0 1px 0 var(--obs-specular-edge);
}

.obsidian-recess {
  background: var(--obs-plate-recess);
}

/* High-contrast pitch-black anchor badge (Light) / luminous frost plate (Dark) */
.obsidian-anchor-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  background: var(--obs-anchor-bg);
  color: var(--obs-anchor-ink);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  line-height: 1.2;
}

/* Orthogonal precision tactical button — ZERO skewX */
.obsidian-btn-secondary {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: var(--obs-plate-elev);
  border: 1px solid var(--obs-hairline-strong);
  color: var(--obs-ink);
  font-family: var(--font-mono);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  transition: border-color 140ms ease, background-color 140ms ease, transform 90ms ease;
}

.obsidian-btn-secondary:hover {
  border-color: var(--obs-cyan);
  background: var(--obs-plate-recess);
}

.obsidian-btn-secondary:active {
  transform: translateY(1px);
}

/* Focal Primary CTA — Single centered-square perimeter energy beam */
.obsidian-cta-focal {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 1.5px;
  background: var(--obs-hairline-strong);
  isolation: isolate;
  transition: transform 90ms ease;
}

.obsidian-cta-focal:active {
  transform: translateY(1px);
}

.obsidian-cta-focal-beam {
  position: absolute;
  left: 50%;
  top: 50%;
  width: max(145%, 280px);
  aspect-ratio: 1 / 1;
  transform: translate(-50%, -50%);
  background: conic-gradient(
    from 0deg,
    transparent 0deg,
    var(--obs-cyan) 42deg,
    var(--obs-signal) 86deg,
    transparent 130deg,
    transparent 360deg
  );
  animation: obsidian-beam-spin 4.2s linear infinite;
  pointer-events: none;
  z-index: 0;
}

.obsidian-cta-focal-face {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: #0b1220;
  color: #f8fafc;
  font-family: var(--font-mono);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.12em;
}

.dark .obsidian-cta-focal-face {
  background: linear-gradient(180deg, #101b2e 0%, #09101c 100%);
  color: #eef8ff;
}

.obsidian-cta-focal:hover .obsidian-cta-focal-face {
  background: #132038;
}

/* Standard primary action button */
.obsidian-btn-primary {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: #0b1220;
  color: #f8fafc;
  border: 1px solid #0b1220;
  font-family: var(--font-mono);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.11em;
  transition: background-color 140ms ease, border-color 140ms ease, transform 90ms ease;
}

.dark .obsidian-btn-primary {
  background: linear-gradient(180deg, #122238 0%, #0b1524 100%);
  border-color: rgba(44, 246, 255, 0.52);
  color: #eef8ff;
}

.obsidian-btn-primary:hover {
  border-color: var(--obs-cyan);
  background: #142640;
}

.obsidian-btn-primary:active {
  transform: translateY(1px);
}

/* De-boxed tonal channel switch (top accent edge + tonal lift, zero 4-sided cage) */
.obsidian-switch {
  position: relative;
  background: var(--obs-plate-elev);
  box-shadow: inset 0 1px 0 var(--obs-specular-edge);
  transition: background-color 140ms ease, transform 90ms ease;
}

.obsidian-switch:hover {
  background: var(--obs-plate-recess);
}

.obsidian-switch[data-locked='true'] {
  background: var(--obs-plate-recess);
}

.dark .obsidian-switch[data-locked='true'] {
  background: #121f33;
}

/* Theme-aware lazy skeleton */
.obsidian-skeleton {
  background: var(--obs-plate);
  box-shadow: var(--obs-plane-shadow);
}

.obsidian-skeleton-bar {
  background: var(--obs-plate-recess);
}
}

@keyframes obsidian-beam-spin {
  to {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .obsidian-cta-focal-beam {
    animation: none;
  }
}
`;
