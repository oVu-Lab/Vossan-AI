# Vossan AI Design System

Vossan AI uses a calm, high-contrast **Editorial Warmth** visual system defined via CSS custom properties in `src/index.css`.

## Color Tokens
- **Light Mode**: Warm parchment canvas (`#F7F5F0`), elevated crisp white cards (`#FFFFFF`), ink charcoal (`#1A1D1B`), forest pine accent (`#0F766E`), and warm amber highlight (`#B45309`).
- **Dark Mode**: Deep warm obsidian canvas (`#121413`), elevated charcoal (`#1A1D1B`), crisp parchment ink (`#F1EFEA`), bright teal accent (`#2DD4BF`), and amber highlight (`#F59E0B`).
- **Unlockable Editorial Accents**: `pine` (default), `cobalt`, `sage`, and `slate`, applied via `data-accent` on `document.documentElement`.

## Typography
- **Display**: `Fraunces` (editorial headings, level titles, hero metrics)
- **Body & UI**: `Plus Jakarta Sans` (forms, lists, coaching copy)
- **Data & Timers**: `JetBrains Mono` with `tabular-nums` (streaks, chronometer countdowns, analytics KPIs, dates)

## Anti-Clutter & Visual Craft Principles
- Clean single-surface cards with hairline borders (`--border-subtle`)—no nested cards-within-cards or heavy drop shadows.
- Generous touch targets (`min-h-[40px]`–`44px` on mobile) and compact mobile navigation bars.
- Tactile bespoke SVG visualizers: Orbital Daily Arc Dial (Dashboard), Focus Chronometer Dial (Focus), Harmonic Petal Visualizer (Breathing), and 91-day Interactive Heatmap (Habit Details).
- Full `prefers-reduced-motion` support.
