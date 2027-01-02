/**
 * Pure DOM-to-WebGL physical scissor, CSS-px contrast exclusion, 6-slot visibleRects,
 * and fast-scroll utilities. Zero GL or React imports for direct Node testing.
 */
import { STAGE_VIEW_SLOT, type StageViewKind } from '../stageBridge';

export interface DocRect {
  id: string;
  docLeft: number;
  docTop: number;
  width: number;
  height: number;
  priority?: number;
}

export interface PhysicalViewport {
  id: string;
  visible: boolean;
  vx: number; vy: number; vw: number; vh: number;
  sx: number; sy: number; sw: number; sh: number;
  clipRect: [number, number, number, number];
  uvMinX: number; uvMinY: number; uvMaxX: number; uvMaxY: number;
}

export interface ViewRegistryEntry {
  id: string;
  kind?: StageViewKind;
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
export const CONTRAST_INFLATE_PX = 6;

function contrastPriority(el: HTMLElement): number {
  const testId = el.getAttribute?.('data-testid') ?? '';
  if (testId === 'demo-focus-readout') return 4;
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || testId.includes('readout')) return 3;
  if (/^H[1-6]$/.test(el.tagName)) return 2;
  return 1;
}

/**
 * Collects `[data-wx-contrast="true"]` elements inside `root` (§5.5 L1335–L1336).
 * `<section>` is search scope only and never pushed directly into protection rects.
 */
export function collectContrastElementsFromRoot(root: ParentNode): HTMLElement[] {
  const found = new Set<HTMLElement>();
  const nodes = root.querySelectorAll<HTMLElement>('[data-wx-contrast="true"]');
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (el && el.tagName !== 'SECTION') found.add(el);
  }
  return Array.from(found);
}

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
  const sx = Math.max(0, Math.floor((left - padPx) * dpr));
  const sy = Math.max(0, Math.floor((innerH - top - rect.height - padPx) * dpr));
  const sRight = Math.min(bufW, Math.ceil((left + rect.width + padPx) * dpr));
  const sTop = Math.min(bufH, Math.ceil((innerH - top + padPx) * dpr));
  const sw = Math.max(0, sRight - sx);
  const sh = Math.max(0, sTop - sy);
  const visible = vw > 0 && vh > 0 && sw > 0 && sh > 0;
  return {
    id: rect.id,
    visible,
    vx, vy, vw, vh,
    sx, sy, sw, sh,
    clipRect: [left, top, left + rect.width, top + rect.height],
    uvMinX: bufW > 0 ? vx / bufW : 0,
    uvMinY: bufH > 0 ? vy / bufH : 0,
    uvMaxX: bufW > 0 ? (vx + vw) / bufW : 0,
    uvMaxY: bufH > 0 ? (vy + vh) / bufH : 0,
  };
}

/**
 * Packs up to `maxRects` visible contrast exclusion rects in CSS px `[x1, y1, x2, y2]`
 * inflated by 6px. When > maxRects, pins highest-priority focus readouts first and merges
 * adjacent same-line boxes rather than spanning across the whole canvas.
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
  if (innerW <= 0 || innerH <= 0 || safeMax === 0) return { data, count: 0 };

  const visible = rects
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => {
      const top = r.docTop - scrollY;
      const x1 = Math.max(0, r.docLeft - CONTRAST_INFLATE_PX);
      const y1 = Math.max(0, top - CONTRAST_INFLATE_PX);
      const x2 = Math.min(innerW, r.docLeft + r.width + CONTRAST_INFLATE_PX);
      const y2 = Math.min(innerH, top + r.height + CONTRAST_INFLATE_PX);
      return { id: r.id, x1, y1, x2, y2, priority: r.priority ?? 1, area: (x2 - x1) * (y2 - y1) };
    })
    .filter((b) => b.x2 > b.x1 && b.y2 > b.y1);

  visible.sort((a, b) => b.priority - a.priority || b.area - a.area);

  const chosen: typeof visible = [];
  for (const box of visible) {
    if (chosen.length < safeMax) {
      chosen.push(box);
      continue;
    }
    const lineMatch = chosen.find(
      (c) => c.priority < 4 && Math.abs(c.y1 - box.y1) <= 12 && Math.abs(c.y2 - box.y2) <= 12 && Math.abs(c.x1 - box.x2) <= 48 || (c.priority < 4 && Math.abs(c.y1 - box.y1) <= 12 && Math.abs(c.y2 - box.y2) <= 12 && Math.abs(box.x1 - c.x2) <= 48),
    );
    if (lineMatch) {
      lineMatch.x1 = Math.min(lineMatch.x1, box.x1);
      lineMatch.y1 = Math.min(lineMatch.y1, box.y1);
      lineMatch.x2 = Math.max(lineMatch.x2, box.x2);
      lineMatch.y2 = Math.max(lineMatch.y2, box.y2);
    }
  }

  for (let i = 0; i < chosen.length; i++) {
    const o = i * 4;
    data[o] = chosen[i].x1;
    data[o + 1] = chosen[i].y1;
    data[o + 2] = chosen[i].x2;
    data[o + 3] = chosen[i].y2;
  }
  return { data, count: chosen.length };
}

export function computeContrastRects(rects: ReadonlyArray<DocRect>, scrollY: number, innerW: number, innerH: number, maxRects = 8): Float32Array {
  return computeContrastRectsWithCount(rects, scrollY, innerW, innerH, maxRects).data;
}

/**
 * Packs 6 anchor rects into `Float32Array(24)` (CSS xyxy), clipping vertical overlaps at midpoint seam.
 */
export function computeVisibleRects6(
  rects: ReadonlyArray<{ slot: number; rect: DocRect }>,
  scrollY: number,
  innerW: number,
  innerH: number,
): Float32Array {
  const out = new Float32Array(24);
  const boxes: Array<[number, number, number, number] | null> = [null, null, null, null, null, null];
  for (const { slot, rect } of rects) {
    if (slot < 0 || slot > 5 || rect.width <= 0 || rect.height <= 0) continue;
    const top = rect.docTop - scrollY;
    const x1 = Math.max(0, rect.docLeft);
    const y1 = Math.max(0, top);
    const x2 = Math.min(innerW, rect.docLeft + rect.width);
    const y2 = Math.min(innerH, top + rect.height);
    if (x2 > x1 && y2 > y1) boxes[slot] = [x1, y1, x2, y2];
  }
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      const a = boxes[i]; const b = boxes[j];
      if (!a || !b) continue;
      if (a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]) {
        const mid = (Math.min(a[3], b[3]) + Math.max(a[1], b[1])) * 0.5;
        if (a[1] <= b[1]) { a[3] = Math.min(a[3], mid); b[1] = Math.max(b[1], mid); }
        else { b[3] = Math.min(b[3], mid); a[1] = Math.max(a[1], mid); }
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const b = boxes[i];
    if (!b || b[2] <= b[0] || b[3] <= b[1]) continue;
    out[i * 4] = b[0]; out[i * 4 + 1] = b[1]; out[i * 4 + 2] = b[2]; out[i * 4 + 3] = b[3];
  }
  return out;
}

export class FastScrollTracker {
  static readonly FAST_SCROLL_THRESHOLD = FAST_SCROLL_THRESHOLD;
  static readonly SETTLE_DELAY_MS = SETTLE_DELAY_MS;
  private lastScrollY: number | null = null;
  private lastTimeMs: number | null = null;
  private lastFastOrMoveAt: number | null = null;
  private fastScrolling = false;
  private lastVelocity = 0;

  isFastScrolling(): boolean { return this.fastScrolling; }

  onScroll(scrollY: number, nowMs: number): boolean {
    if (this.lastScrollY === null || this.lastTimeMs === null) {
      this.lastScrollY = scrollY; this.lastTimeMs = nowMs; return this.fastScrolling;
    }
    const dy = Math.abs(scrollY - this.lastScrollY);
    const dtMs = nowMs - this.lastTimeMs;
    this.lastScrollY = scrollY; this.lastTimeMs = nowMs;
    if (dtMs > 0) {
      const velocity = dy / (dtMs / 1000);
      this.lastVelocity = velocity;
      if (velocity > FAST_SCROLL_THRESHOLD) { this.fastScrolling = true; this.lastFastOrMoveAt = nowMs; }
      else if (this.fastScrolling && dy > 0) { this.lastFastOrMoveAt = nowMs; }
    }
    return this.fastScrolling;
  }

  tick(nowMs: number): boolean {
    if (!this.fastScrolling) return false;
    if (this.lastFastOrMoveAt !== null && nowMs - this.lastFastOrMoveAt >= SETTLE_DELAY_MS &&
      (this.lastVelocity <= FAST_SCROLL_THRESHOLD || (this.lastTimeMs !== null && nowMs - this.lastTimeMs >= SETTLE_DELAY_MS))) {
      this.fastScrolling = false; this.lastVelocity = 0; return false;
    }
    return this.fastScrolling;
  }
}

export class ViewRegistry {
  private readonly root: HTMLElement;
  private readonly onFastScrollChange?: (fast: boolean) => void;
  private readonly tracker = new FastScrollTracker();
  private viewEntries: ViewRegistryEntry[] = [];
  private viewRects = new Map<string, { slot: number; rect: DocRect }>();
  private contrastRects: DocRect[] = [];
  private scrollY = 0;
  private rootTop = 0;
  private rootHeight = 0;
  private viewportH = 1;
  private resizeObserver: ResizeObserver | null = null;
  private observedElements = new Set<Element>();
  private pendingRaf: number | null = null;
  private disposed = false;

  private readonly handleScroll = () => {
    if (this.disposed) return;
    this.scrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
    const prev = this.tracker.isFastScrolling();
    const next = this.tracker.onScroll(this.scrollY, typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (next !== prev) this.onFastScrollChange?.(next);
  };
  private readonly handleResize = () => { if (!this.disposed) this.scheduleRemeasure(); };
  private readonly handleCaptureLoad = () => { if (!this.disposed) this.scheduleRemeasure(); };

  constructor(opts: ViewRegistryOptions) {
    this.root = opts.root;
    this.onFastScrollChange = opts.onFastScrollChange;
    if (typeof window !== 'undefined') {
      this.scrollY = window.scrollY || 0;
      this.viewportH = Math.max(1, window.innerHeight || 1);
      window.addEventListener('scroll', this.handleScroll, { passive: true });
      window.addEventListener('resize', this.handleResize, { passive: true });
      window.addEventListener('orientationchange', this.handleResize, { passive: true });
      window.visualViewport?.addEventListener('resize', this.handleResize, { passive: true });
    }
    this.root.addEventListener('load', this.handleCaptureLoad, true);
    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
      void document.fonts.ready.then(() => { if (!this.disposed) this.scheduleRemeasure(); });
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.scheduleRemeasure());
    }
    this.syncObservations();
    this.remeasure();
  }

  setViews(entries: ReadonlyArray<ViewRegistryEntry>): void {
    this.viewEntries = Array.from(entries);
    this.syncObservations();
    this.remeasure();
  }

  remeasure(): void {
    if (this.disposed) return;
    const scrollX = typeof window !== 'undefined' ? window.scrollX || 0 : 0;
    const scrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
    this.scrollY = scrollY;
    this.viewportH = typeof window !== 'undefined' ? Math.max(1, window.innerHeight || 1) : 1;
    const rr = this.root.getBoundingClientRect();
    this.rootTop = rr.top + scrollY;
    this.rootHeight = rr.height;
    const nextViews = new Map<string, { slot: number; rect: DocRect }>();
    for (const entry of this.viewEntries) {
      const r = entry.element.getBoundingClientRect();
      const slot = entry.kind ? STAGE_VIEW_SLOT[entry.kind] : 0;
      nextViews.set(entry.id, { slot, rect: { id: entry.id, docLeft: r.left + scrollX, docTop: r.top + scrollY, width: r.width, height: r.height } });
    }
    this.viewRects = nextViews;
    const els = collectContrastElementsFromRoot(this.root);
    this.contrastRects = els.map((el, i) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute('data-testid') || el.id || `contrast-${i}`, docLeft: r.left + scrollX, docTop: r.top + scrollY, width: r.width, height: r.height, priority: contrastPriority(el) };
    });
  }

  getScrollProgress(): number {
    const scrollable = Math.max(0, this.rootHeight - this.viewportH);
    return scrollable <= 0 ? 0 : Math.max(0, Math.min(1, (this.scrollY - this.rootTop) / scrollable));
  }

  getViewport(id: string, innerW: number, innerH: number, dpr: number, padPx = 64): PhysicalViewport | null {
    const item = this.viewRects.get(id);
    return item ? computePhysicalScissor(item.rect, this.scrollY, innerW, innerH, dpr, padPx) : null;
  }

  getSlotEntries(): Array<{ slot: number; vp: PhysicalViewport; rect: DocRect }> {
    const out: Array<{ slot: number; vp: PhysicalViewport; rect: DocRect }> = [];
    const innerW = typeof window !== 'undefined' ? Math.max(1, window.innerWidth) : 1;
    const innerH = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : 1;
    for (const item of this.viewRects.values()) {
      out.push({ slot: item.slot, rect: item.rect, vp: computePhysicalScissor(item.rect, this.scrollY, innerW, innerH, 1, 64) });
    }
    return out;
  }

  getVisibleRects6(innerW: number, innerH: number): Float32Array {
    return computeVisibleRects6(Array.from(this.viewRects.values()), this.scrollY, innerW, innerH);
  }

  getContrastUniforms(innerW: number, innerH: number, maxRects = 8): ContrastUniforms {
    return computeContrastRectsWithCount(this.contrastRects, this.scrollY, innerW, innerH, maxRects);
  }

  tickScroll(nowMs: number): boolean {
    const prev = this.tracker.isFastScrolling();
    const next = this.tracker.tick(nowMs);
    if (next !== prev) this.onFastScrollChange?.(next);
    return next;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.pendingRaf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.pendingRaf);
    this.resizeObserver?.disconnect();
    this.observedElements.clear();
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.handleScroll);
      window.removeEventListener('resize', this.handleResize);
      window.removeEventListener('orientationchange', this.handleResize);
      window.visualViewport?.removeEventListener('resize', this.handleResize);
    }
    this.root.removeEventListener('load', this.handleCaptureLoad, true);
    this.viewRects.clear();
    this.contrastRects = [];
  }

  private scheduleRemeasure(): void {
    if (this.disposed || this.pendingRaf !== null) return;
    if (typeof requestAnimationFrame !== 'function') { this.remeasure(); return; }
    this.pendingRaf = requestAnimationFrame(() => {
      this.pendingRaf = null;
      if (!this.disposed) { this.syncObservations(); this.remeasure(); }
    });
  }

  private syncObservations(): void {
    if (!this.resizeObserver || this.disposed) return;
    const desired = new Set<Element>([this.root]);
    for (const el of collectContrastElementsFromRoot(this.root)) desired.add(el);
    for (const e of this.viewEntries) desired.add(e.element);
    for (const el of this.observedElements) if (!desired.has(el)) { this.resizeObserver.unobserve(el); this.observedElements.delete(el); }
    for (const el of desired) if (!this.observedElements.has(el)) { this.resizeObserver.observe(el); this.observedElements.add(el); }
  }
}
