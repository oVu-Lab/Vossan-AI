import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React, { act, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AI_SETUP_SIDEBAR_CONTENT,
  resolveAISetupSidebarVariant,
  resolveRestoredAIProvider,
} from '../content/aiSetupSidebarContent';
import { AISetupSidebarCard } from '../pages/OnboardingPages';
import { CustomProviderGuideModal } from './CustomProviderGuideModal';

/* -------------------------------------------------------------------------- */
/* Minimal DOM harness (mirrors inputFocus.test.tsx for real ReactDOM portal) */
/* -------------------------------------------------------------------------- */

class TestEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented = false;
  target: TestNode | null = null;
  currentTarget: TestNode | null = null;
  key = '';
  shiftKey = false;

  constructor(type: string, init: Record<string, unknown> = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles ?? true);
    this.cancelable = Boolean(init.cancelable ?? true);
    if (typeof init.key === 'string') this.key = init.key;
    if (typeof init.shiftKey === 'boolean') this.shiftKey = init.shiftKey;
  }

  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }
  stopPropagation() {}
}

class TestNode {
  nodeType = 1;
  nodeName = '';
  parentNode: TestNode | null = null;
  childNodes: TestNode[] = [];
  ownerDocument: TestDocument | null = null;
  private listeners = new Map<string, Set<(ev: TestEvent) => void>>();

  get firstChild(): TestNode | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): TestNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get nextSibling(): TestNode | null {
    if (!this.parentNode) return null;
    const i = this.parentNode.childNodes.indexOf(this);
    return i >= 0 ? (this.parentNode.childNodes[i + 1] ?? null) : null;
  }
  get isConnected(): boolean {
    let cur: TestNode | null = this;
    while (cur) {
      if (cur === this.ownerDocument) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  appendChild<T extends TestNode>(child: T): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends TestNode>(child: T, ref: TestNode | null): T {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    if (idx < 0) return this.appendChild(child);
    child.parentNode = this;
    this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild<T extends TestNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  contains(other: TestNode | null): boolean {
    let cur: TestNode | null = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  addEventListener(type: string, fn: (ev: TestEvent) => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (ev: TestEvent) => void) {
    this.listeners.get(type)?.delete(fn);
  }

  dispatchEvent(ev: TestEvent): boolean {
    if (!ev.target) ev.target = this;
    let cur: TestNode | null = this;
    while (cur) {
      ev.currentTarget = cur;
      const set = cur.listeners.get(ev.type);
      if (set) {
        for (const fn of Array.from(set)) fn(ev);
      }
      if (!ev.bubbles) break;
      cur = cur.parentNode;
    }
    return !ev.defaultPrevented;
  }
}

class TestText extends TestNode {
  data: string;
  constructor(data: string, doc: TestDocument) {
    super();
    this.nodeType = 3;
    this.nodeName = '#text';
    this.data = data;
    this.ownerDocument = doc;
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
}

class TestElement extends TestNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  inert = false;
  disabled = false;
  tabIndex = 0;

  constructor(tag: string, doc: TestDocument) {
    super();
    this.tagName = tag.toUpperCase();
    this.nodeName = this.tagName;
    this.ownerDocument = doc;
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }
  set className(v: string) {
    this.attributes.set('class', String(v));
  }
  get textContent(): string {
    return this.childNodes
      .map((c) => (c instanceof TestText ? c.data : c instanceof TestElement ? c.textContent : ''))
      .join('');
  }
  set textContent(v: string) {
    this.childNodes = [];
    if (v) this.appendChild(new TestText(v, this.ownerDocument!));
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
    if (name === 'disabled') this.disabled = true;
    if (name === 'inert') this.inert = true;
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
    if (name === 'inert') this.inert = false;
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  scrollIntoView() {}
  getClientRects() {
    return [{ width: 100, height: 24 }];
  }

  focus() {
    if (this.ownerDocument) {
      this.ownerDocument.activeElement = this;
    }
  }

  click() {
    this.dispatchEvent(new TestEvent('click', { bubbles: true }));
  }

  findAll(predicate: (el: TestElement) => boolean): TestElement[] {
    const out: TestElement[] = [];
    const walk = (n: TestNode) => {
      for (const c of n.childNodes) {
        if (c instanceof TestElement) {
          if (predicate(c)) out.push(c);
          walk(c);
        }
      }
    };
    walk(this);
    return out;
  }

  findOne(predicate: (el: TestElement) => boolean): TestElement | null {
    return this.findAll(predicate)[0] ?? null;
  }

  querySelectorAll(selector: string): TestElement[] {
    if (selector.includes('button:not([disabled])')) {
      return this.findAll((el) => {
        if (el.disabled) return false;
        if (el.tagName === 'BUTTON') return true;
        if (el.hasAttribute('href')) return true;
        if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return true;
        const ti = el.getAttribute('tabindex');
        return ti !== null && ti !== '-1';
      });
    }
    return [];
  }
}

class TestDocument extends TestNode {
  documentElement: TestElement;
  head: TestElement;
  body: TestElement;
  activeElement: TestElement | null = null;
  defaultView: unknown = null;

  constructor() {
    super();
    this.nodeType = 9;
    this.nodeName = '#document';
    this.ownerDocument = this;
    this.documentElement = new TestElement('html', this);
    this.head = new TestElement('head', this);
    this.body = new TestElement('body', this);
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }

  createElement(tag: string): TestElement {
    return new TestElement(tag, this);
  }
  createElementNS(_ns: string, tag: string): TestElement {
    return new TestElement(tag, this);
  }
  createTextNode(text: string): TestText {
    return new TestText(text, this);
  }
  createComment(text: string): TestText {
    const node = new TestText(text, this);
    node.nodeType = 8;
    node.nodeName = '#comment';
    return node;
  }
}

async function setupTestDom() {
  const doc = new TestDocument();
  const winListeners = new Map<string, Set<(ev: TestEvent) => void>>();

  class TestIFrame extends TestElement {}
  class TestShadowRoot extends TestNode {}

  const win = {
    document: doc,
    HTMLElement: TestElement,
    HTMLInputElement: TestElement,
    HTMLTextAreaElement: TestElement,
    HTMLIFrameElement: TestIFrame,
    SVGElement: TestElement,
    ShadowRoot: TestShadowRoot,
    Element: TestElement,
    Node: TestNode,
    Document: TestDocument,
    Event: TestEvent,
    KeyboardEvent: TestEvent,
    navigator: { userAgent: 'node-test' },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    matchMedia: () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    addEventListener: (type: string, fn: (ev: TestEvent) => void) => {
      let set = winListeners.get(type);
      if (!set) {
        set = new Set();
        winListeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: TestEvent) => void) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (ev: TestEvent) => {
      const set = winListeners.get(ev.type);
      if (set) {
        for (const fn of Array.from(set)) fn(ev);
      }
      return !ev.defaultPrevented;
    },
    requestAnimationFrame: (cb: () => void) => { const t = setTimeout(cb, 0); if (typeof t.unref === 'function') t.unref(); return t; },
    cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    setTimeout,
    clearTimeout,
  };
  doc.defaultView = win;

  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    SVGElement: globalThis.SVGElement,
    ShadowRoot: globalThis.ShadowRoot,
    Element: globalThis.Element,
    Node: globalThis.Node,
    Document: globalThis.Document,
    IS_REACT_ACT_ENVIRONMENT: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT,
  };

  Object.assign(globalThis, {
    window: win,
    document: doc,
    HTMLElement: TestElement,
    HTMLInputElement: TestElement,
    HTMLTextAreaElement: TestElement,
    HTMLIFrameElement: TestIFrame,
    SVGElement: TestElement,
    ShadowRoot: TestShadowRoot,
    Element: TestElement,
    Node: TestNode,
    Document: TestDocument,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const pageRoot = doc.createElement('div');
  pageRoot.setAttribute('id', 'root');
  doc.body.appendChild(pageRoot);

  const { createRoot } = await import('react-dom/client');
  const root = createRoot(pageRoot as unknown as Element);

  return {
    doc,
    win,
    pageRoot,
    root,
    cleanup() {
      act(() => {
        root.unmount();
      });
      for (const [k, v] of Object.entries(prevGlobals)) {
        if (v === undefined) delete (globalThis as Record<string, unknown>)[k];
        else (globalThis as Record<string, unknown>)[k] = v;
      }
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Bug 1 tests: Portal, Escape, X, backdrop, scroll lock, inert, focus return */
/* -------------------------------------------------------------------------- */

describe('Bug 1: CustomProviderGuideModal portal, overlay, and focus behavior', () => {
  it('mounts in a document.body portal outside #root, locks scroll, marks #root inert, closes via Escape & X, and returns focus to opener', async () => {
    const env = await setupTestDom();
    try {
      function GuideHarness() {
        const [open, setOpen] = useState(false);
        return (
          <div data-testid="ai-setup-page-layout" data-guide-open={String(open)}>
            <button
              type="button"
              data-testid="guide-opener"
              onClick={() => setOpen(true)}
            >
              Take the 2-minute guide
            </button>
            <CustomProviderGuideModal
              open={open}
              onClose={() => setOpen(false)}
              onReadyToConnect={() => {}}
            />
          </div>
        );
      }

      act(() => {
        env.root.render(<GuideHarness />);
      });

      const opener = env.pageRoot.findOne((el) => el.getAttribute('data-testid') === 'guide-opener')!;
      assert.ok(opener, 'Opener button should exist inside #root');

      // Open modal from opener button
      act(() => {
        opener.focus();
        opener.click();
      });

      const dialog = env.doc.body.findOne((el) => el.getAttribute('role') === 'dialog');
      assert.ok(dialog, 'Guide dialog must render in document.body');
      assert.equal(dialog.getAttribute('aria-modal'), 'true');
      assert.equal(env.pageRoot.contains(dialog), false, 'Guide modal MUST portal outside #root page layout');
      assert.equal(env.doc.body.contains(dialog), true, 'Guide modal MUST be mounted under document.body');

      // Verify overlay z-index, max-width, mobile full-screen, and wrapping reply chips
      const backdrop = env.doc.body.findOne((el) => el.getAttribute('data-testid') === 'dialog-backdrop');
      assert.ok(backdrop, 'Backdrop must exist');
      assert.ok(backdrop.className.includes('fixed inset-0'), 'Backdrop must be fixed full-screen');
      assert.ok(backdrop.className.includes('z-[110]'), 'Backdrop must sit above sidebar and command bar');
      assert.ok(dialog.className.includes('max-w-[720px]'), 'Guide dialog max width should be ~720px');
      assert.ok(dialog.className.includes('h-[100dvh]'), 'Guide dialog should be full-screen on phones (< 640px)');

      const choicesContainer = dialog.findOne((el) => el.getAttribute('data-testid') === 'provider-guide-choices');
      assert.ok(choicesContainer, 'Choices container must exist');
      const chipButtons = choicesContainer.findAll((el) => el.tagName === 'BUTTON');
      assert.ok(chipButtons.length > 0, 'Guide must render choice chips');
      for (const chip of chipButtons) {
        assert.ok(
          chip.className.includes('!whitespace-normal'),
          `Reply chip "${chip.textContent}" must allow wrapping onto new lines`,
        );
      }

      // Page scroll locked & background #root marked inert + aria-hidden
      assert.equal(env.doc.body.style.overflow, 'hidden', 'Body scroll must be locked while modal is open');
      assert.equal(env.pageRoot.getAttribute('aria-hidden'), 'true', 'Background page must be aria-hidden');
      assert.equal(env.pageRoot.hasAttribute('inert'), true, 'Background page must be inert');

      // Close via Escape -> closes, unlocks scroll/inert, returns focus to opener
      act(() => {
        env.win.dispatchEvent(new TestEvent('keydown', { key: 'Escape', bubbles: true }));
      });

      assert.equal(
        env.pageRoot.findOne((el) => el.getAttribute('data-guide-open') === 'false') !== null,
        true,
        'Escape must close the guide dialog',
      );
      assert.equal(env.doc.body.style.overflow, '', 'Body scroll must be restored on close');
      assert.equal(env.pageRoot.getAttribute('aria-hidden'), null, 'aria-hidden must be cleared on close');
      assert.equal(env.pageRoot.hasAttribute('inert'), false, 'inert must be cleared on close');
      assert.ok(env.doc.activeElement === opener, 'Focus must return to opener button after Escape');

      // Re-open and close via X button -> returns focus to opener
      act(() => {
        opener.focus();
        opener.click();
      });

      const closeX = env.doc.body.findOne(
        (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Close dialog',
      );
      assert.ok(closeX, 'Top-right Close (X) button must be present');

      act(() => {
        closeX.click();
      });

      assert.equal(
        env.pageRoot.findOne((el) => el.getAttribute('data-guide-open') === 'false') !== null,
        true,
        'Close (X) button must close the guide dialog',
      );
      assert.ok(env.doc.activeElement === opener, 'Focus must return to opener button after Close (X)');

      // Re-open and close via backdrop click -> returns focus to opener
      act(() => {
        opener.focus();
        opener.click();
      });

      const backdropAgain = env.doc.body.findOne((el) => el.getAttribute('data-testid') === 'dialog-backdrop');
      assert.ok(backdropAgain);
      act(() => {
        backdropAgain.click();
      });

      assert.equal(
        env.pageRoot.findOne((el) => el.getAttribute('data-guide-open') === 'false') !== null,
        true,
        'Backdrop click must close the guide dialog',
      );
      assert.ok(env.doc.activeElement === opener, 'Focus must return to opener button after backdrop click');
    } finally {
      env.cleanup();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Bug 2 tests: Provider-aware sidebar & teen stale-Gemini isolation          */
/* -------------------------------------------------------------------------- */

describe('Bug 2: AI Setup sidebar follows selected provider and blocks Gemini tips for 13-17', () => {
  it('shows Custom Provider Quick Checklist and guide link when custom is selected', () => {
    const html = renderToStaticMarkup(
      <AISetupSidebarCard selectedProvider="custom" ageBand="18_plus" onOpenGuide={() => {}} />,
    );

    assert.ok(html.includes('data-sidebar-variant="custom"'));
    assert.ok(html.includes(AI_SETUP_SIDEBAR_CONTENT.custom.title));
    assert.ok(html.includes('BASE URL'));
    assert.ok(html.includes('https://'));
    assert.ok(html.includes('API KEY'));
    assert.ok(html.includes('MODEL NAME'));
    assert.ok(html.includes('COST'));
    assert.ok(html.includes('UNDER 18'));
    assert.ok(html.includes('Take the 2-minute guide'));
    assert.equal(html.includes('Gemini Key Quick Checklist'), false);
  });

  it('shows Gemini Key Quick Checklist (with free-tier prompt warning and auto routing) for 18+ when Gemini is selected', () => {
    const html = renderToStaticMarkup(
      <AISetupSidebarCard selectedProvider="gemini" ageBand="18_plus" onOpenGuide={() => {}} />,
    );

    assert.ok(html.includes('data-sidebar-variant="gemini"'));
    assert.ok(html.includes('Gemini Key Quick Checklist'));
    assert.ok(html.includes('AIza'));
    assert.ok(
      html.includes("Free tier: Google may use your prompts to improve its products. Don&#x27;t share private info.") ||
        html.includes("Free tier: Google may use your prompts to improve its products. Don't share private info."),
      'Must include the free-tier prompt usage warning',
    );
    assert.ok(html.includes('Models &amp; fallbacks are selected automatically'));
  });

  it('shows the neutral panel when no provider is selected', () => {
    const html = renderToStaticMarkup(
      <AISetupSidebarCard selectedProvider={null} ageBand="18_plus" onOpenGuide={() => {}} />,
    );

    assert.ok(html.includes('data-sidebar-variant="neutral"'));
    assert.ok(html.includes('Pick a provider to see setup tips. Vossan AI works fully without AI.'));
    assert.equal(html.includes('Gemini'), false);
    assert.equal(html.includes('Custom Provider Quick Checklist'), false);
  });

  it('for 13-17 accounts with a stored Gemini selection: restores NO provider in the panel AND shows NO Gemini tips in the sidebar', () => {
    const staleGeminiSnap = {
      provider: 'gemini' as const,
      gemini: {
        hasUserKey: true,
        hasServerDefaultKey: false,
        configured: true,
      },
      custom: {
        configured: false,
        hasApiKey: false,
        baseUrl: '',
        selectedModel: '',
        discoveredModels: [],
      },
    };

    for (const teenBand of ['13_15', '16_17'] as const) {
      // 1. Panel restoration falls back to null ("no provider selected") without deleting the stored key
      const restored = resolveRestoredAIProvider(staleGeminiSnap, teenBand);
      assert.equal(restored, null, `${teenBand} must NOT restore stored 'gemini' selection in panel`);
      assert.equal(staleGeminiSnap.gemini.configured, true, 'Stored Gemini key metadata must remain untouched');

      // 2. Sidebar variant never resolves to 'gemini' even if stale 'gemini' is passed directly
      assert.equal(resolveAISetupSidebarVariant('gemini', teenBand), 'neutral');
      assert.equal(resolveAISetupSidebarVariant(restored, teenBand), 'neutral');

      // 3. Rendered sidebar contains ZERO Gemini tips
      const htmlFromStale = renderToStaticMarkup(
        <AISetupSidebarCard selectedProvider="gemini" ageBand={teenBand} onOpenGuide={() => {}} />,
      );
      assert.ok(htmlFromStale.includes('data-sidebar-variant="neutral"'));
      assert.ok(htmlFromStale.includes('Pick a provider to see setup tips. Vossan AI works fully without AI.'));
      assert.equal(
        /gemini/i.test(htmlFromStale),
        false,
        `${teenBand} sidebar must NEVER show Gemini tips even with stale Gemini selection`,
      );

      // 4. Teen with custom selected sees Custom Provider Quick Checklist (and no Gemini)
      const htmlCustom = renderToStaticMarkup(
        <AISetupSidebarCard selectedProvider="custom" ageBand={teenBand} onOpenGuide={() => {}} />,
      );
      assert.ok(htmlCustom.includes('data-sidebar-variant="custom"'));
      assert.ok(htmlCustom.includes('Custom Provider Quick Checklist'));
      assert.equal(/gemini/i.test(htmlCustom), false);
    }

    // Adult (18_plus) and local-only (null) still restore configured Gemini normally
    assert.equal(resolveRestoredAIProvider(staleGeminiSnap, '18_plus'), 'gemini');
    assert.equal(resolveRestoredAIProvider(staleGeminiSnap, null), 'gemini');
  });
});
