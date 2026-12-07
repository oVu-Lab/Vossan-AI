# Vossan AI — WCAG 2.2 AA Final Audit Evidence

**Date:** 2026-12-04 CST  
**Status:** PARTIAL — no WCAG 2.2 AA conformance claim.  
**Scope:** Automated token/target tests, static DOM semantics tests, and local Chromium DOM scan of public routes.

## Verification performed

- Local production build served through the project’s pinned browser harness.
- Routes scanned: `/welcome`, `/about`, `/pricing`, `/contact`, `/legal`, `/legal/terms`, `/legal/privacy`.
- Browser-built Chromium: 159.0.8154.6 for project E2E; system Chrome 158.0.8127.108 for the local DOM scan.
- Checks: one `<main>`, one `<h1>`, accessible names for interactive controls, duplicate IDs, target heights, horizontal overflow, and basic modal/focus semantics.
- Automated tests: contrast ratios, 44px buttons/tabs, named form controls, error announcements, dialog focus trapping/restoration, reduced motion.

## Results

| Route | Landmarks | Unnamed controls | Duplicate IDs | Sub-44px targets | Horizontal overflow |
|---|---|---:|---:|---:|---:|
| `/welcome` | 1 main, 1 h1 | 0 | 0 | 0 | No |
| `/about` | 1 main, 1 h1 | 0 | 0 | 0 | No |
| `/pricing` | 1 main, 1 h1 | 0 | 0 | 0 | No |
| `/contact` | 1 main, 1 h1 | 0 | 0 | 0 | No |
| `/legal` | 1 main, 1 h1 | 0 | 0 | 0 | No |
| `/legal/terms` | 1 main, 1 h1 | 0 | 0 | 0 | No |
| `/legal/privacy` | 1 main, 1 h1 | 0 | 0 | 0 | No |

## Defects fixed

- Light-theme text/accent/status colors below 4.5:1 were darkened.
- Dark-theme muted text was raised to at least 4.5:1 on solid surfaces.
- `--border-strong` was increased for 3:1 non-text contrast.
- Small buttons, segmented tabs, public navigation, footer, consent, policy, and contact links now use 44px minimum height.
- Welcome consent checkbox received an accessible name.
- Legal pages now expose `<main>` landmarks and secondary navigation is named.

## Criterion assessment

| WCAG 2.2 AA area | Status | Evidence / remaining gap |
|---|---|---|
| 1.1.1 Non-text Content | PARTIAL | Icon-only controls have names in source/DOM; exhaustive decorative image audit incomplete. |
| 1.3.1 Info and Relationships | PARTIAL | Landmarks, labels, dialog roles verified; full authenticated route matrix incomplete. |
| 1.3.2 Meaningful Sequence | PARTIAL | DOM scan; no full visual-order review. |
| 1.4.1 Use of Color | PARTIAL | Status text/icons paired in source; exhaustive route matrix incomplete. |
| 1.4.3 Contrast (Minimum) | PASS for token matrix | Automated 4.5:1 token test across solid surfaces; alpha overlays need manual review. |
| 1.4.4 Resize Text | PARTIAL | No systematic 200% matrix. |
| 1.4.10 Reflow | PARTIAL | No desktop/mobile overflow on scanned routes; 320px matrix incomplete. |
| 1.4.11 Non-text Contrast | PARTIAL | Primary accent/border tokens pass; full state matrix incomplete. |
| 1.4.12 Text Spacing | UNVERIFIED | Requires manual injection test. |
| 2.1.1 Keyboard | PARTIAL | Dialog/drawer/form tests pass; full route traversal incomplete. |
| 2.1.2 No Keyboard Trap | PARTIAL | Dialog/drawer focus lifecycle tests pass; full route matrix incomplete. |
| 2.4.3 Focus Order | PARTIAL | Modal tests pass; route-by-route evidence incomplete. |
| 2.4.7 Focus Visible | PARTIAL | `:focus-visible` CSS present; real-device verification incomplete. |
| 2.4.11 Focus Not Obscured | UNVERIFIED | Sticky header/drawer overlap needs manual review. |
| 2.5.7 Dragging Movements | UNVERIFIED | No drag interaction audit. |
| 2.5.8 Target Size | PASS for public routes | 44px height verified in local DOM scan; width and authenticated routes remain. |
| 3.2.6 Consistent Help | PARTIAL | Footer/help links named; complete route matrix incomplete. |
| 3.3.1 Error Identification | PARTIAL | `role=alert` and associations tested; full form matrix incomplete. |
| 3.3.2 Labels or Instructions | PARTIAL | Primitive tests pass; full form matrix incomplete. |
| 3.3.7 Redundant Entry | UNVERIFIED | Requires workflow review. |
| 3.3.8 Accessible Authentication | UNVERIFIED | Requires assistive-technology review. |
| 4.1.2 Name, Role, Value | PARTIAL | Scanned public controls named; full authenticated route audit incomplete. |
| 4.1.3 Status Messages | PARTIAL | Toasts use live regions; route matrix incomplete. |

## Release conclusion

The verified defects are fixed and the public-route automated evidence is clean. WCAG 2.2 AA conformance remains **unproven** because physical devices, real screen readers, text spacing, 320px reflow, obscured focus, and authenticated route states are not fully verified. Accessibility blocker remains **PARTIAL / not release-clearing**.
