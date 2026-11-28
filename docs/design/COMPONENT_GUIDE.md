# Component Guide

All core UI primitives live in `src/presentation/design-system/primitives.tsx` and consume CSS design tokens exclusively.

## Primitives
- **`Button`**: Variants `primary`, `secondary`, `ghost`, `danger`; sizes `sm`, `md`, `lg`; native `<button type="button">` default.
- **`Input` / `TextArea` / `Select`**: Automatic `<label htmlFor>` association, `role="alert"` validation errors, and accessible focus outlines.
- **`Dialog`**: Modal dialog with `role="dialog"`, `aria-modal="true"`, Escape-key dismissal, backdrop click dismissal, and initial focus management.
- **`SegmentedTabs`**: WAI-ARIA `tablist`/`tab` view switcher with `aria-selected`.
- **`PageHeader` & `SectionHeader`**: Consistent typographic hierarchy and responsive action placement.
- **`ProgressRing`**: Smooth SVG circular indicator with `tabular-nums` readout.
- **`EmptyState` / `ErrorState` / `SkeletonBlock`**: Explicit loading, empty, and recoverable error states across all 30 screens.
- **`MarkdownView`**: Safe React node renderer supporting headings, bold, inline code, and lists—zero `dangerouslySetInnerHTML`.
- **`AdSlot`**: Isolated monetization placeholder returning `null` whenever `ADS_ENABLED === false` unless `developerAdPreview` is explicitly enabled in Settings.
