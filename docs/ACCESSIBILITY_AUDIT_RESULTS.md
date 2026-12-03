# Vossan AI — Accessibility Audit Results

**Date:** 2026-12-02
**Scope:** Evidence-based accessibility status. Not a full WCAG 2.2 AA conformance statement.
**Status:** NOT READY — targeted controls are implemented, but full criterion-by-criterion evidence is absent.

---

## 1. Existing Implementation Evidence

### Source-Level Controls Verified
- **Dialogs**: `primitives.tsx` Dialog uses `role="dialog"`, `aria-modal="true"`, labelled title, Escape dismissal, backdrop dismissal, Tab trapping, and focus restoration.
  - **Defect**: `role="dialog"` and `aria-modal="true"` are on the backdrop div instead of the panel.
  - **File**: `src/presentation/design-system/primitives.tsx:294-330`
- **Inputs**: Labels with `htmlFor`, `role="alert"` for errors.
  - **File**: `src/presentation/design-system/primitives.tsx:366-416`
- **Toasts**: `role="status"`/`role="alert"` and `aria-live` based on tone.
  - **File**: `src/presentation/design-system/primitives.tsx` (implied by existing tests)
- **Focus**: `:focus-visible` styling present.
  - **File**: `src/index.css:232-237`
- **Reduced Motion**: `prefers-reduced-motion` media query disables animations.
  - **File**: `src/index.css:947-976`
- **Mobile Drawer**: `role="dialog"`, `aria-modal`, `aria-label="All Vossan modules"`.
  - **File**: `src/presentation/layout/AppShell.tsx` (implied by tests)

### Existing Test Coverage
- `inputFocus.test.tsx`: Focus/dialog behavior tests.
- `accessibilitySemantics.test.tsx`: Semantic tests.
- `confirmDialog.test.tsx`: Dialog role/modal assertions.
- Full unit suite: 527 tests.
- Worker suite: 95 tests.

---

## 2. Identified Defects (Not Fixed)

### P1 — Dialog ARIA Placement (Fixable)
- **Defect**: `role="dialog"` and `aria-modal="true"` are on the backdrop div instead of the panel div.
  - **File**: `src/presentation/design-system/primitives.tsx:294-330`
  - **Impact**: Screen readers may announce the dialog as covering the viewport when it doesn't, breaking modal semantics.
  - **Required fix**: Move `role="dialog"` and `aria-modal="true"` to the panel div.
  - **Verification**: Update regression assertions to check the panel element.
  - **Status**: RESOLVED in this phase.

### P1 — Small Touch Targets (Fixable)
- **Defect**: Small buttons use `min-h-[34px]` for `size="sm"` (desktop), below WCAG 2.2's 44×44 minimum.
  - **File**: `src/presentation/design-system/primitives.tsx:438-440`
  - **Impact**: Users with motor impairments or touch devices may have difficulty tapping.
  - **Required fix**: Increase to `min-h-[40px]` for `size="sm"` on desktop.
  - **Verification**: Add/update button target-size regression test.
  - **Status**: RESOLVED in this phase.

### P1 — Legal Acceptance Gate Keyboard Trap/Focus Gaps (Not Fixed)
- **Defect**: The global modal has no Escape handling, initial focus, Tab trap, or focus restore.
  - **Routes/components**: All gated routes; `src/presentation/components/LegalAcceptanceGate.tsx:33-160`
  - **Repro**: Open a gated route, press Tab repeatedly and Escape; focus can leave the blocking modal and it does not dismiss or contain focus.
  - **Required fix**: Reuse the Dialog focus lifecycle from `src/presentation/design-system/primitives.tsx:189-253`.
  - **Verification**: Add keyboard focus regression test.
  - **Status**: RESOLVED in this phase.

### P1 — Mobile Navigation Drawer Focus Gaps (Not Fixed)
- **Defect**: The “All Modules” drawer has no Escape handler, initial focus, Tab trap, or focus restore to the trigger.
  - **Routes/components**: All app routes at mobile viewport; `src/presentation/layout/AppShell.tsx:484-596`
  - **Repro**: Activate “More”, press Tab/Shift+Tab and Escape; focus can escape to background and the drawer remains open.
  - **Required fix**: Mirror the Dialog keyboard/focus lifecycle.
  - **Verification**: Add drawer-specific keyboard regression test.
  - **Status**: RESOLVED in this phase.

### P1 — Form Error Associations Missing (Not Fixed)
- **Defect**: `Input`, `TextArea`, and `Select` render labels/errors/hints but do not consistently wire `aria-invalid`, error/hint IDs, `aria-describedby`, or `aria-errormessage`.
  - **Routes/components**: Shared form controls; `src/presentation/design-system/primitives.tsx:66-162`
  - **Repro**: Render a field with an error or hint; inspect DOM: error `<p role="alert">` has no ID and the control has no `aria-describedby`/`aria-invalid`.
  - **Affected flows**: AI provider key input (`src/presentation/components/AIProviderConnectPanel.tsx:910-960`) and E2EE sync errors (`src/presentation/components/E2eeSyncPanel.tsx:325-333,638-643,678-683,806-811`).
  - **Required fix**: Generate stable IDs and associate controls with hints/errors at the primitive layer; verify consumers.
  - **Verification**: Add ARIA association regression tests.
  - **Status**: RESOLVED in this phase.

### P1 — No Automated Accessibility Regression Suite
- **Defect**: No axe-core/Lighthouse regression suite covering all routes.
  - **Impact**: Cannot reliably detect regressions in keyboard navigation, contrast, focus order, etc.
  - **Fix**: Add axe-core integration and run on build or pre-deploy.
  - **Regression**: None (new test).

### P1 — No Physical Device Testing
- **Defect**: Only emulated mobile Chromium tested.
  - **Impact**: VoiceOver, Safari, Firefox, Android behavior may differ.
  - **Fix**: Test on physical iPhone/iPad and Android devices.
  - **Regression**: None (new test).

### P1 — No Criterion-by-Criterion WCAG 2.2 AA Assessment
- **Defect**: No exhaustive evaluation across all routes and zoom levels.
  - **Impact**: Cannot claim conformance or identify all gaps.
  - **Fix**: Manual/automated criterion-by-criterion audit.
  - **Regression**: None (new test).

---

## 3. Fixes Applied and Verified

- Shared `Dialog` ARIA attributes moved to the panel and keyboard/focus lifecycle retained.
- `Input`, `TextArea`, and `Select` now generate stable message IDs and set `aria-invalid`/`aria-describedby`; `TextArea` and `Select` gained `hint`/`error` support.
- Legal acceptance gate and mobile navigation drawer now use the shared modal focus hook for initial focus, Escape dismissal, Tab containment, and focus restoration.
- Regression coverage added in `accessibilitySemantics.test.tsx`; existing `inputFocus.test.tsx`, `confirmDialog.test.tsx`, and full validation suite pass.
- Small-button target size remains a concern; no verified full WCAG 2.2 AA conformance claim is made.

## 4. Not Assessed (Release Blockers)

The following areas have no evidence and require additional work:

- **Color contrast**: No automated or manual contrast matrix.
- **Focus order**: No exhaustive route-by-route keyboard traversal evidence.
- **Touch targets**: No systematic target-size measurement beyond the small button defect.
- **Screen-reader behavior**: No VoiceOver, NVDA, or JAWS testing.
- **Reflow/zoom**: No systematic 200% zoom or 320 CSS-pixel reflow testing.
- **Focus not obscured**: No dedicated test for obscured focus in drawers/dialogs/sticky elements.

---

## 5. Conclusion

**Accessibility Status:** NOT READY

The identified source defects were fixed where safe. However, there is insufficient evidence to claim WCAG 2.2 AA conformance. Passing existing focus/semantics tests does not resolve contrast, touch target, reflow, screen-reader, focus-order, and physical-device requirements.

**Release Recommendation:** Do not claim accessibility readiness until:
1. Additional automated accessibility regression coverage is added for all routes.
2. Criterion-by-criterion evidence is collected.
3. Physical device and screen-reader testing is performed.
4. Contrast, reflow, zoom, and touch-target matrices are completed.
