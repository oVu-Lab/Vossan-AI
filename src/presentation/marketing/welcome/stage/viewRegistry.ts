/**
 * Pure DOM-to-WebGL physical scissor, contrast rect, and fast-scroll utilities.
 * Zero GL or React imports so this module can be imported and tested directly in Node.
 */

export interface DocRect {
  id: string;
  docLeft: number;
  docTop: number;
  width: number;
  height: number;
}

export interface PhysicalViewport {
  id: string;
  visible: boolean;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  uvMinX: number;
  uvMinY: number;
  uvMaxX: number;
  uvMaxY: number;
}

export interface ViewRegistryEntry {
  id: string;
  element: HTMLElement;
}

export interface ContrastUniforms {
  data: Float32Array;
  count: number;
}

export interface ViewRegistryOptions {
  root: HTMLElement;
  onFastScrollChange?: (fast: boolean) => void;
}

export const FAST_SCROLL_THRESHOLD = 80;
export const SETTLE_DELAY_MS = 150;

/**
 * Collects unique contrast-guard target elements inside a welcome root:
 * explicit `[data-wx-section]` and `[data-wx-contrast]` markers plus direct
 * `<section>` children that do not already delegate to a nested `[data-wx-contrast]`.
 */
export function collectContrastElementsFromRoot(root: ParentNode): HTMLElement[] {
  const found = new Set<HTMLElement>();
  const markedSections = root.querySelectorAll<HTMLElement>('[data-wx-section]');
  for (let i = 0; i < markedSections.length; i++) {
    found.add(markedSections[i]);
  }
  const contrastZones = root.querySelectorAll<HTMLElement>('[data-wx-contrast]');
  for (let i = 0; i < contrastZones.length; i++) {
    found.add(contrastZones[i]);
  }
  const children = root.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (
      child &&
      child.tagName === 'SECTION' &&
      typeof child.querySelector === 'function' &&
      !child.querySelector('[data-wx-contrast]')
    ) {
      found.add(child as HTMLElement);
    }
  }
  return Array.from(found);
}

/**
 * Computes physical pixel viewport and padded scissor rectangle in GL bottom-left
 * coordinates from a document-space rectangle.
 */
export function computePhysicalScissor(
  rect: DocRect,
  scrollY: number,
  innerW: number,
  innerH: number,
  dpr: number,
  padPx = 64,
): PhysicalViewport {
  const bufW = Math.max(0, Math.round(innerW * dpr));
  const bufH = Math.max(0, Math.round(innerH * dpr));

  const top = rect.docTop - scrollY;
  const left = rect.docLeft;

  const vx = Math.round(left * dpr);
  const vy = Math.round((innerH - top - rect.height) * dpr);
  const vw = Math.max(0, Math.round(rect.width * dpr));
  const vh = Math.max(0, Math.round(rect.height * dpr));

  const padPhys = Math.round(padPx * dpr);
  const sx = Math.max(0, vx - padPhys);
  const sy = Math.max(0, vy - padPhys);
  const sRight = Math.min(bufW, vx + vw + padPhys);
  const sTop = Math.min(bufH, vy + vh + padPhys);
  const sw = Math.max(0, sRight - sx);
  const sh = Math.max(0, sTop - sy);

  const visible = vw > 0 && vh > 0 && sw > 0 && sh > 0;

  const uvMinX = bufW > 0 ? vx / bufW : 0;
  const uvMinY = bufH > 0 ? vy / bufH : 0;
  const uvMaxX = bufW > 0 ? (vx + vw) / bufW : 0;
  const uvMaxY = bufH > 0 ? (vy + vh) / bufH : 0;

  return {
    id: rect.id,
    visible,
    vx,
    vy,
    vw,
    vh,
    sx,
    sy,
    sw,
    sh,
    uvMinX,
    uvMinY,
    uvMaxX,
    uvMaxY,
  };
}

/**
 * Packs visible document-space rectangles into a Float32Array of GL bottom-left
 * UV bounds `[xMin, yMin, xMax, yMax]` clamped to `[0, 1]`, along with the
 * active count (capped at `maxRects`).
 */
export function computeContrastRectsWithCount(
  rects: ReadonlyArray<DocRect>,
  scrollY: number,
  innerW: number,
  innerH: number,
  maxRects = 8,
): ContrastUniforms {
  const safeMax = Math.max(0, Math.floor(maxRects));
  const data = new Float32Array(safeMax * 4);

  if (innerW <= 0 || innerH <= 0 || safeMax === 0) {
    return { data, count: 0 };
  }

  let count = 0;
  for (let i = 0; i < rects.length && count < safeMax; i++) {
    const rect = rects[i];
    if (rect.width <= 0 || rect.height <= 0) continue;

    const top = rect.docTop - scrollY;
    const left = rect.docLeft;

    const rawXMin = left / innerW;
    const rawXMax = (left + rect.width) / innerW;
    const rawYMin = (innerH - top - rect.height) / innerH;
    const rawYMax = (innerH - top) / innerH;

    if (rawXMax <= 0 || rawXMin >= 1 || rawYMax <= 0 || rawYMin >= 1) {
      continue;
    }

    const xMin = Math.max(0, Math.min(1, rawXMin));
    const yMin = Math.max(0, Math.min(1, rawYMin));
    const xMax = Math.max(0, Math.min(1, rawXMax));
    const yMax = Math.max(0, Math.min(1, rawYMax));

    if (xMax <= xMin || yMax <= yMin) {
      continue;
    }

    const offset = count * 4;
    data[offset] = xMin;
    data[offset + 1] = yMin;
    data[offset + 2] = xMax;
    data[offset + 3] = yMax;
    count++;
  }

  return { data, count };
}

/**
 * Convenience wrapper returning only the packed `Float32Array` of contrast UV rects.
 */
export function computeContrastRects(
  rects: ReadonlyArray<DocRect>,
  scrollY: number,
  innerW: number,
  innerH: number,
  maxRects = 8,
): Float32Array {
  return computeContrastRectsWithCount(rects, scrollY, innerW, innerH, maxRects).data;
}

/**
 * Pure state machine detecting scroll speeds exceeding `FAST_SCROLL_THRESHOLD` (80 px/s)
 * and holding the fast state until `SETTLE_DELAY_MS` (150 ms) after movement settles.
 */
export class FastScrollTracker {
  static readonly FAST_SCROLL_THRESHOLD = FAST_SCROLL_THRESHOLD;
  static readonly SETTLE_DELAY_MS = SETTLE_DELAY_MS;

  private lastScrollY: number | null = null;
  private lastTimeMs: number | null = null;
  private lastFastOrMoveAt: number | null = null;
  private fastScrolling = false;
  private lastVelocity = 0;

  isFastScrolling(): boolean {
    return this.fastScrolling;
  }

  onScroll(scrollY: number, nowMs: number): boolean {
    if (this.lastScrollY === null || this.lastTimeMs === null) {
      this.lastScrollY = scrollY;
      this.lastTimeMs = nowMs;
      return this.fastScrolling;
    }

    const dy = Math.abs(scrollY - this.lastScrollY);
    const dtMs = nowMs - this.lastTimeMs;

    this.lastScrollY = scrollY;
    this.lastTimeMs = nowMs;

    if (dtMs > 0) {
      const velocity = dy / (dtMs / 1000);
      this.lastVelocity = velocity;
      if (velocity > FAST_SCROLL_THRESHOLD) {
        this.fastScrolling = true;
        this.lastFastOrMoveAt = nowMs;
      } else if (this.fastScrolling && dy > 0) {
        this.lastFastOrMoveAt = nowMs;
      }
    }

    return this.fastScrolling;
  }

  tick(nowMs: number): boolean {
    if (!this.fastScrolling) return false;
    if (
      this.lastFastOrMoveAt !== null &&
      nowMs - this.lastFastOrMoveAt >= SETTLE_DELAY_MS &&
      this.lastVelocity <= FAST_SCROLL_THRESHOLD
    ) {
      this.fastScrolling = false;
      this.lastVelocity = 0;
      return false;
    }
    if (
      this.lastFastOrMoveAt !== null &&
      this.lastTimeMs !== null &&
      nowMs - this.lastFastOrMoveAt >= SETTLE_DELAY_MS &&
      nowMs - this.lastTimeMs >= SETTLE_DELAY_MS
    ) {
      this.fastScrolling = false;
      this.lastVelocity = 0;
      return false;
    }
    return this.fastScrolling;
  }

  reset(): void {
    this.lastScrollY = null;
    this.lastTimeMs = null;
    this.lastFastOrMoveAt = null;
    this.fastScrolling = false;
    this.lastVelocity = 0;
  }
}

/**
 * Browser DOM coordinator that caches document-space bounds on layout changes
 * and tracks passive scroll state without forcing layout inside `getViewports()`.
 */
export class ViewRegistry {
  private readonly root: HTMLElement;
  private readonly onFastScrollChange?: (fast: boolean) => void;
  private readonly tracker = new FastScrollTracker();

  private viewEntries: ViewRegistryEntry[] = [];
  private viewRects = new Map<string, DocRect>();
  private contrastRects: DocRect[] = [];
  private observedElements = new Set<Element>();
  private resizeObserver: ResizeObserver | null = null;

  private scrollY = 0;
  private scrollX = 0;
  private rootTop = 0;
  private rootHeight = 0;
  private viewportH = 0;
  private pendingRaf: number | null = null;
  private disposed = false;

  private readonly handleScroll = (): void => {
    if (this.disposed || typeof window === 'undefined') return;
    this.scrollY = window.scrollY;
    this.scrollX = window.scrollX;
    const prev = this.tracker.isFastScrolling();
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const next = this.tracker.onScroll(this.scrollY, nowMs);
    if (next !== prev) {
      this.onFastScrollChange?.(next);
    }
  };

  private readonly handleResize = (): void => {
    this.scheduleRemeasure();
  };

  private readonly handleCaptureLoad = (event: Event): void => {
    const target = event.target;
    if (typeof HTMLImageElement !== 'undefined' && target instanceof HTMLImageElement) {
      this.scheduleRemeasure();
    }
  };

  constructor(options: ViewRegistryOptions) {
    this.root = options.root;
    this.onFastScrollChange = options.onFastScrollChange;

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    this.scrollY = window.scrollY;
    this.scrollX = window.scrollX;
    this.viewportH = window.innerHeight;

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.scheduleRemeasure();
      });
    }

    window.addEventListener('scroll', this.handleScroll, { passive: true });
    window.addEventListener('resize', this.handleResize, { passive: true });
    this.root.addEventListener('load', this.handleCaptureLoad, true);

    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!this.disposed) {
          this.scheduleRemeasure();
        }
      });
    }

    this.syncObservations();
    this.remeasure();
  }

  setViews(entries: ReadonlyArray<ViewRegistryEntry>): void {
    this.viewEntries = entries.slice();
    this.syncObservations();
    this.remeasure();
  }

  remeasure(): void {
    if (this.disposed || typeof window === 'undefined') return;

    const scrollY = window.scrollY;
    const scrollX = window.scrollX;
    this.scrollY = scrollY;
    this.scrollX = scrollX;
    this.viewportH = window.innerHeight;

    const rootBox = this.root.getBoundingClientRect();
    this.rootTop = rootBox.top + scrollY;
    this.rootHeight = rootBox.height;

    const nextViewRects = new Map<string, DocRect>();
    for (const entry of this.viewEntries) {
      const rect = entry.element.getBoundingClientRect();
      nextViewRects.set(entry.id, {
        id: entry.id,
        docLeft: rect.left + scrollX,
        docTop: rect.top + scrollY,
        width: rect.width,
        height: rect.height,
      });
    }
    this.viewRects = nextViewRects;

    const sections = this.collectContrastElements();
    const nextContrast: DocRect[] = [];
    for (let i = 0; i < sections.length; i++) {
      const el = sections[i];
      const rect = el.getBoundingClientRect();
      nextContrast.push({
        id:
          el.getAttribute('data-wx-section') ||
          el.id ||
          (el.hasAttribute('data-wx-contrast') ? `contrast-${i}` : `section-${i}`),
        docLeft: rect.left + scrollX,
        docTop: rect.top + scrollY,
        width: rect.width,
        height: rect.height,
      });
    }
    this.contrastRects = nextContrast;
  }

  getScrollY(): number {
    return this.scrollY;
  }

  getScrollProgress(): number {
    const scrollable = Math.max(0, this.rootHeight - this.viewportH);
    if (scrollable <= 0) return 0;
    const raw = (this.scrollY - this.rootTop) / scrollable;
    return Math.max(0, Math.min(1, raw));
  }

  getViewport(
    id: string,
    innerW: number,
    innerH: number,
    dpr: number,
    padPx = 64,
  ): PhysicalViewport | null {
    const rect = this.viewRects.get(id);
    if (!rect) return null;
    return computePhysicalScissor(rect, this.scrollY, innerW, innerH, dpr, padPx);
  }

  getViewports(
    innerW: number,
    innerH: number,
    dpr: number,
    padPx = 64,
  ): PhysicalViewport[] {
    const out: PhysicalViewport[] = [];
    for (const rect of this.viewRects.values()) {
      out.push(computePhysicalScissor(rect, this.scrollY, innerW, innerH, dpr, padPx));
    }
    return out;
  }

  getContrastUniforms(innerW: number, innerH: number, maxRects = 8): ContrastUniforms {
    return computeContrastRectsWithCount(
      this.contrastRects,
      this.scrollY,
      innerW,
      innerH,
      maxRects,
    );
  }

  tickScroll(nowMs: number): boolean {
    const prev = this.tracker.isFastScrolling();
    const next = this.tracker.tick(nowMs);
    if (next !== prev) {
      this.onFastScrollChange?.(next);
    }
    return next;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.pendingRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.pendingRaf);
      this.pendingRaf = null;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.observedElements.clear();

    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.handleScroll);
      window.removeEventListener('resize', this.handleResize);
    }
    this.root.removeEventListener('load', this.handleCaptureLoad, true);
    this.viewRects.clear();
    this.contrastRects = [];
  }

  private scheduleRemeasure(): void {
    if (this.disposed) return;
    if (typeof requestAnimationFrame !== 'function') {
      this.remeasure();
      return;
    }
    if (this.pendingRaf !== null) return;
    this.pendingRaf = requestAnimationFrame(() => {
      this.pendingRaf = null;
      if (!this.disposed) {
        this.syncObservations();
        this.remeasure();
      }
    });
  }

  private collectContrastElements(): HTMLElement[] {
    return collectContrastElementsFromRoot(this.root);
  }

  private syncObservations(): void {
    if (!this.resizeObserver || this.disposed) return;

    const desired = new Set<Element>();
    desired.add(this.root);
    for (const el of this.collectContrastElements()) {
      desired.add(el);
    }
    for (const entry of this.viewEntries) {
      desired.add(entry.element);
    }

    for (const el of this.observedElements) {
      if (!desired.has(el)) {
        this.resizeObserver.unobserve(el);
        this.observedElements.delete(el);
      }
    }

    for (const el of desired) {
      if (!this.observedElements.has(el)) {
        this.resizeObserver.observe(el);
        this.observedElements.add(el);
      }
    }
  }
}
