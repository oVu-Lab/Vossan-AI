# Vossan AI — Physical Device Test Plan

**Date:** 2026-12-04 CST
**Status:** PLAN CREATED — EXECUTION PENDING
**Related blockers:** P1-4 (BLOCKED), P1-3 (PARTIAL), P1-5 (PARTIAL)
**Release status:** **NOT READY — DO NOT DEPLOY**

## Purpose

Provide a practical, repeatable checklist for testing on real iPhone Safari, Android
Chrome, and desktop browsers, and for recording evidence that closes P1-4 and feeds
P1-3/P1-5.

## Emulator evidence vs physical-device evidence

**This distinction is load-bearing for the release gate.**

- **Current emulator evidence (already collected):** Chromium `159.0.8154.6` for project
  E2E and system Chrome `158.0.8127.108` for the local DOM scan, per
  `docs/archive/ACCESSIBILITY_22AA_FINAL_AUDIT.md`. Results cover 7 public routes:
  `/welcome`, `/about`, `/pricing`, `/contact`, `/legal`, `/legal/terms`, `/legal/privacy`
  — clean for landmarks, accessible names, duplicate IDs, 44px targets, and overflow.
- **What emulator evidence cannot establish:** real screen-reader behavior, mobile Safari
  rendering quirks, touch-target integrity on real hardware, PWA install behavior, offline
  resilience, true text-spacing and reflow behavior, and any authenticated route state.
- **Rule:** emulator and simulated device results may be recorded as supporting evidence but
  **must not be counted toward P1-4**. P1-4 requires physical devices.

## Required device matrix

| Target | Minimum devices | Notes |
|---|---|---|
| iPhone Safari | 1 current iOS, 1 older-but-supported iOS if available | Recent iPhone plus one older model if accessible |
| Android Chrome | 1 current Android, 1 smaller-screen Android if available | Chrome stable, not a WebView wrapper |
| Desktop Safari | 1 macOS | Safari behaves differently from Chromium |
| Desktop Chrome | 1 | Cross-check against project Chromium results |
| Desktop Firefox | 1 if available | Different default focus handling |

Record exact device model, OS version, browser version, screen size, and whether the
device is shared or personal.

## Prerequisites

- A reachable build: a preview or production URL, or a locally served production build.
- Real, **non-production** credentials for any authenticated test account. Do not use
  production personal data for accessibility testing.
- VoiceOver enabled on iOS/macOS; TalkBack enabled on Android.
- Zoom set to 100%, 200%, and 400% where the matrix calls for it.
- Network controls to simulate offline and slow conditions.

## A. Installation and launch

| # | Check | iPhone Safari | Android Chrome | Desktop |
|---|---|---|---|---|
| A1 | App loads from URL with no console-blocking error | ☐ | ☐ | ☐ |
| A2 | First-load welcome and consent flow completes | ☐ | ☐ | ☐ |
| A3 | PWA install prompt or "Add to Home Screen" appears where supported | ☐ | ☐ | ☐ |
| A4 | Installed app launches standalone with correct icon and splash | ☐ | ☐ | — |
| A5 | Logout, reinstall, and relaunch produce a clean state | ☐ | ☐ | ☐ |

Record install method used and whether the standalone experience differs from the browser
tab.

## B. Responsive layout

| # | Check | iPhone Safari | Android Chrome | Desktop |
|---|---|---|---|---|
| B1 | No horizontal scrolling at 320 CSS px wide | ☐ | ☐ | ☐ |
| B2 | No horizontal scrolling at 200% zoom | ☐ | ☐ | ☐ |
| B3 | Text spacing survives a line-height increase | ☐ | ☐ | ☐ |
| B4 | Touch targets remain 44px minimum on touch devices | ☐ | ☐ | — |
| B5 | Navigation (mobile drawer) opens, closes, and traps intent correctly | ☐ | ☐ | — |
| B6 | Dialogs are scrollable and do not run off-screen | ☐ | ☐ | ☐ |
| B7 | Safe-area insets respected on notched/dynamic-island devices | ☐ | ☐ | — |
| B8 | Landscape orientation remains usable | ☐ | ☐ | ☐ |

320px reflow and text spacing are the items `docs/archive/ACCESSIBILITY_22AA_FINAL_AUDIT.md:46`
explicitly marks incomplete — they must be recorded here.

## C. Offline behavior

| # | Check | iPhone Safari | Android Chrome | Desktop |
|---|---|---|---|---|
| C1 | Core workspace loads with no network | ☐ | ☐ | ☐ |
| C2 | Offline indicator is understandable | ☐ | ☐ | ☐ |
| C3 | Local edits survive going offline and returning online | ☐ | ☐ | ☐ |
| C4 | Sync resumes without duplicating or losing data | ☐ | ☐ | ☐ |
| C5 | AI provider failure surfaces a recoverable, factual message | ☐ | ☐ | ☐ |
| C6 | App does not silently discard unsaved work on backgrounding | ☐ | ☐ | ☐ |

If E2EE or cloud sync requires authentication, use a test account only.

## D. Accessibility — assistive technology

Run with screen readers on and record what is announced.

| # | Check | iPhone Safari + VoiceOver | Android Chrome + TalkBack | macOS Safari + VoiceOver |
|---|---|---|---|---|
| D1 | Welcome consent checkbox is named and announced | ☐ | ☐ | ☐ |
| D2 | All interactive controls have accessible names | ☐ | ☐ | ☐ |
| D3 | Focus order is logical in welcome, public pages, settings | ☐ | ☐ | ☐ |
| D4 | Dialogs announce title and role; focus is trapped and restored | ☐ | ☐ | ☐ |
| D5 | Destructive dialogs are announced as destructive | ☐ | ☐ | ☐ |
| D6 | Focus indicator is visible and not obscured on each surface | ☐ | ☐ | ☐ |
| D7 | Reduced-motion preference is respected | ☐ | ☐ | ☐ |
| D8 | 200% and 400% zoom preserve content and function | ☐ | ☐ | ☐ |

These checks feed P1-3 and P1-5. Record the exact cursor/focus path where a defect is
found.

## E. AI Coach interaction

Use a **non-production test provider key**. Do not run real paid calls from this matrix.

| # | Check | iPhone Safari | Android Chrome | Desktop |
|---|---|---|---|---|
| E1 | Provider connection setup completes | ☐ | ☐ | ☐ |
| E2 | Third-party AI disclosure is shown before first transmission | ☐ | ☐ | ☐ |
| E3 | Streaming response renders incrementally | ☐ | ☐ | ☐ |
| E4 | Stop/abort leaves a usable state | ☐ | ☐ | ☐ |
| E5 | Rate-limit or overload error shows a retry affordance | ☐ | ☐ | ☐ |
| E6 | Permanent error shows guidance without a dead end | ☐ | ☐ | ☐ |
| E7 | Conversation deletion leaves no orphaned assistant message | ☐ | ☐ | ☐ |
| E8 | Coach local data persists after backgrounding and relaunch | ☐ | ☐ | ☐ |

## F. Data persistence and privacy controls

| # | Check | iPhone Safari | Android Chrome | Desktop |
|---|---|---|---|---|
| F1 | Local workspace data persists across relaunch | ☐ | ☐ | ☐ |
| F2 | Consent withdrawal is reflected without requiring re-login | ☐ | ☐ | ☐ |
| F3 | Export produces a file with the documented categories and counts | ☐ | ☐ | ☐ |
| F4 | Deletion request produces a durable receipt | ☐ | ☐ | ☐ |
| F5 | BYOK credentials remain in browser storage and never appear in UI or logs | ☐ | ☐ | ☐ |
| F6 | No ad requests are observed (ads remain disabled) | ☐ | ☐ | ☐ |

For F6, confirm zero network requests to advertising domains. Advertising must remain
disabled; this check confirms it, it does not enable it.

## G. Evidence recording template

For each completed row record:

```
Device/OS/Browser  : e.g. iPhone 15 Pro / iOS 19.1 / Safari 19.1
Screen/zoom         : e.g. 393x852 / 200%
Route or step       : welcome → settings → coach
Expected            : <what should happen>
Actual              : <what happened>
Pass / Fail / Partial
Screen recording or screenshot reference : <local path only, not committed>
Notes               : <defect description, or "no defect">
```

**Storage rules:** evidence stays in the repository's existing evidence directories. Do not
commit screenshots containing personal data, real API keys, or real account identifiers.
Do not record secrets in any field.

## H. Completion criteria

- Every applicable checkbox above is recorded as pass, fail, or partial with a device
  identity.
- Every fail or partial has a filed defect with reproduction steps.
- Retests after any fix are recorded with device and version.
- The device matrix is signed off by the accessibility reviewer.
- P1-4 closes only when physical-device results exist for all three target families.
- P1-3 and P1-5 close only when the full WCAG 2.2 AA matrix has recorded results —
  passing DOM checks alone does not close them.

Any emulator-only result must be labeled as such and cannot close P1-4.
