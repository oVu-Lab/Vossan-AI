import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import { Dialog, Input, TextArea } from './primitives';

/**
 * Minimal real-DOM-semantics environment for React 19 `createRoot` focus tests
 * with zero external dependencies. Tracks actual `document.activeElement`,
 * `Node.contains`, `isConnected`, `focus()`/`blur()` events, and input cursor
 * selection (`selectionStart`/`selectionEnd`).
 */
class MiniEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented = false;
  target: unknown = null;
  currentTarget: unknown = null;
  relatedTarget: unknown = null;
  key?: string;
  shiftKey?: boolean;

  constructor(
    type: string,
    init?: { bubbles?: boolean; cancelable?: boolean; relatedTarget?: unknown; key?: string; shiftKey?: boolean },
  ) {
    this.type = type;
    this.bubbles = Boolean(init?.bubbles);
    this.cancelable = Boolean(init?.cancelable);
    this.relatedTarget = init?.relatedTarget ?? null;
    this.key = init?.key;
    this.shiftKey = init?.shiftKey ?? false;
  }

  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {}
  stopImmediatePropagation() {}
}

class MiniNode {
  nodeType: number;
  nodeName: string;
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  ownerDocument: MiniDocument;
  private listeners = new Map<string, Set<(ev: MiniEvent) => void>>();

  constructor(nodeType: number, nodeName: string, doc: MiniDocument) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = doc;
  }

  get isConnected(): boolean {
    let cur: MiniNode | null = this;
    while (cur) {
      if (cur === this.ownerDocument || cur === this.ownerDocument.documentElement) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): MiniNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get previousSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
  }

  contains(other: unknown): boolean {
    if (!other || typeof other !== 'object') return false;
    let cur = other as MiniNode | null;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  appendChild<T extends MiniNode>(child: T): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends MiniNode>(child: T, ref: MiniNode | null): T {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    if (idx < 0) return this.appendChild(child);
    child.parentNode = this;
    this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild<T extends MiniNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
      if (this.ownerDocument.activeElement && child.contains(this.ownerDocument.activeElement)) {
        this.ownerDocument.activeElement = this.ownerDocument.body;
      }
    }
    return child;
  }

  addEventListener(type: string, fn: (ev: MiniEvent) => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (ev: MiniEvent) => void) {
    this.listeners.get(type)?.delete(fn);
  }

  dispatchEvent(ev: MiniEvent): boolean {
    ev.target = this;
    let cur: MiniNode | null = this;
    while (cur) {
      ev.currentTarget = cur;
      const handlers = cur.listeners.get(ev.type);
      if (handlers) {
        for (const fn of Array.from(handlers)) {
          fn(ev);
        }
      }
      if (!ev.bubbles) break;
      cur = cur.parentNode;
    }
    return !ev.defaultPrevented;
  }
}

class MiniText extends MiniNode {
  data: string;
  constructor(data: string, doc: MiniDocument) {
    super(3, '#text', doc);
    this.data = data;
  }
  get nodeValue(): string {
    return this.data;
  }
  set nodeValue(v: string) {
    this.data = String(v ?? '');
  }
  get textContent(): string {
    return this.data;
  }
  set textContent(v: string) {
    this.data = String(v ?? '');
  }
}

class MiniElement extends MiniNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  style: Record<string, string> = {};
  attributes = new Map<string, string>();
  private _value = '';
  defaultValue = '';
  selectionStart: number | null = 0;
  selectionEnd: number | null = 0;

  constructor(tagName: string, doc: MiniDocument) {
    super(1, tagName.toUpperCase(), doc);
    this.tagName = tagName.toUpperCase();
  }

  get value(): string {
    return this._value;
  }

  set value(v: string) {
    this._value = String(v ?? '');
  }

  get id(): string {
    return this.attributes.get('id') ?? '';
  }

  set id(v: string) {
    this.attributes.set('id', String(v));
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }

  set className(v: string) {
    this.attributes.set('class', String(v));
  }

  get type(): string {
    return this.attributes.get('type') ?? (this.tagName === 'INPUT' ? 'text' : '');
  }

  set type(v: string) {
    this.attributes.set('type', String(v));
  }

  get textContent(): string {
    return this.childNodes.map((c) => ('textContent' in c ? (c as MiniElement | MiniText).textContent : '')).join('');
  }

  set textContent(v: string) {
    this.childNodes = [];
    if (v) {
      this.appendChild(new MiniText(String(v), this.ownerDocument));
    }
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  matches(selector: string): boolean {
    return selector.split(',').some((part) => {
      const trimmed = part.trim();
      const simple = trimmed.match(/^([a-z]+)$/i);
      if (simple) return this.tagName === simple[1].toUpperCase();
      const attr = trimmed.match(/^\[([a-z-]+)(?:="[^"]*")?\]$/i);
      if (attr) return this.attributes.has(attr[1]);
      const tagWithNot = trimmed.match(/^([a-z]+):not\(\[([a-z-]+)\]\)$/i);
      if (tagWithNot) {
        return this.tagName === tagWithNot[1].toUpperCase() && !this.attributes.has(tagWithNot[2]);
      }
      const tagWithTwoNots = trimmed.match(
        /^([a-z]+):not\(\[([a-z-]+)\]\):not\(\[([a-z-]+)="[^"]*"\]\)$/i,
      );
      if (tagWithTwoNots) {
        return (
          this.tagName === tagWithTwoNots[1].toUpperCase() &&
          !this.attributes.has(tagWithTwoNots[2]) &&
          !this.attributes.has(tagWithTwoNots[3])
        );
      }
      return false;
    });
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  setSelectionRange(start: number, end: number) {
    this.selectionStart = Math.max(0, Math.min(this._value.length, start));
    this.selectionEnd = Math.max(this.selectionStart, Math.min(this._value.length, end));
  }

  focus() {
    const prev = this.ownerDocument.activeElement;
    if (prev === this) return;
    this.ownerDocument.activeElement = this;
    if (prev && prev !== this.ownerDocument.body) {
      prev.dispatchEvent(new MiniEvent('blur', { bubbles: false, relatedTarget: this }));
      prev.dispatchEvent(new MiniEvent('focusout', { bubbles: true, relatedTarget: this }));
    }
    this.dispatchEvent(new MiniEvent('focus', { bubbles: false, relatedTarget: prev }));
    this.dispatchEvent(new MiniEvent('focusin', { bubbles: true, relatedTarget: prev }));
  }

  blur() {
    if (this.ownerDocument.activeElement !== this) return;
    this.ownerDocument.activeElement = this.ownerDocument.body;
    this.dispatchEvent(new MiniEvent('blur', { bubbles: false, relatedTarget: null }));
    this.dispatchEvent(new MiniEvent('focusout', { bubbles: true, relatedTarget: null }));
  }

  querySelectorAll(predicate: string | ((el: MiniElement) => boolean)): MiniElement[] {
    const matches = typeof predicate === 'function' ? predicate : (el: MiniElement) => el.matches(predicate);
    const out: MiniElement[] = [];
    const visit = (node: MiniNode) => {
      for (const child of node.childNodes) {
        if (child instanceof MiniElement) {
          if (matches(child)) out.push(child);
          visit(child);
        }
      }
    };
    visit(this);
    return out;
  }

  querySelectorOne(predicate: string | ((el: MiniElement) => boolean)): MiniElement | null {
    return this.querySelectorAll(predicate)[0] ?? null;
  }
}

class MiniDocument extends MiniNode {
  documentElement: MiniElement;
  body: MiniElement;
  head: MiniElement;
  activeElement: MiniElement;
  defaultView: unknown = null;
  oninput: unknown = null;
  onchange: unknown = null;

  constructor() {
    super(9, '#document', null as unknown as MiniDocument);
    this.ownerDocument = this;
    this.documentElement = new MiniElement('html', this);
    this.head = new MiniElement('head', this);
    this.body = new MiniElement('body', this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    this.activeElement = this.body;
  }

  createElement(tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createElementNS(_ns: string, tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createTextNode(text: string): MiniText {
    return new MiniText(text, this);
  }

  createComment(text: string): MiniText {
    const node = new MiniText(text, this);
    node.nodeType = 8;
    node.nodeName = '#comment';
    return node;
  }
}

async function setupMiniDom() {
  const doc = new MiniDocument();
  const winListeners = new Map<string, Set<(ev: MiniEvent) => void>>();

  class MiniIFrame extends MiniElement {}
  class MiniShadowRoot extends MiniNode {}

  const win = {
    document: doc,
    HTMLElement: MiniElement,
    HTMLInputElement: MiniElement,
    HTMLTextAreaElement: MiniElement,
    HTMLIFrameElement: MiniIFrame,
    SVGElement: MiniElement,
    ShadowRoot: MiniShadowRoot,
    Element: MiniElement,
    Node: MiniNode,
    Document: MiniDocument,
    Event: MiniEvent,
    KeyboardEvent: MiniEvent,
    navigator: { userAgent: 'node-test' },
    matchMedia: () => ({
      matches: true, // reduced motion for deterministic synchronous Dialog rendering
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    addEventListener: (type: string, fn: (ev: MiniEvent) => void) => {
      let set = winListeners.get(type);
      if (!set) {
        set = new Set();
        winListeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: MiniEvent) => void) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (ev: MiniEvent) => {
      const set = winListeners.get(ev.type);
      if (set) {
        for (const fn of Array.from(set)) fn(ev);
      }
      return !ev.defaultPrevented;
    },
    requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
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
    HTMLElement: MiniElement,
    HTMLInputElement: MiniElement,
    HTMLTextAreaElement: MiniElement,
    HTMLIFrameElement: MiniIFrame,
    SVGElement: MiniElement,
    ShadowRoot: MiniShadowRoot,
    Element: MiniElement,
    Node: MiniNode,
    Document: MiniDocument,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(container as unknown as Element);

  return {
    doc,
    win,
    container,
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

/**
 * Simulates typing a single character into the currently focused input/textarea
 * element at its current selection range, updating value & cursor and dispatching
 * a real React-handled `input` event.
 */
function typeCharInto(el: MiniElement, ch: string) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const nextVal = el.value.slice(0, start) + ch + el.value.slice(end);
  el.value = nextVal;
  el.setSelectionRange(start + ch.length, start + ch.length);
  el.dispatchEvent(new MiniEvent('input', { bubbles: true }));
}

function backspaceIn(el: MiniElement) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  if (start !== end) {
    el.value = el.value.slice(0, start) + el.value.slice(end);
    el.setSelectionRange(start, start);
  } else if (start > 0) {
    el.value = el.value.slice(0, start - 1) + el.value.slice(start);
    el.setSelectionRange(start - 1, start - 1);
  }
  el.dispatchEvent(new MiniEvent('input', { bubbles: true }));
}

function pasteInto(el: MiniElement, text: string) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  el.value = el.value.slice(0, start) + text + el.value.slice(end);
  el.setSelectionRange(start + text.length, start + text.length);
  el.dispatchEvent(new MiniEvent('input', { bubbles: true }));
}

test('Dialog modal Input retains focus and DOM identity across multi-character typing with inline onClose', async () => {
  const env = await setupMiniDom();
  try {
    let closedCount = 0;

    function ModalHarness() {
      const [open, setOpen] = useState(true);
      const [name, setName] = useState('');
      return (
        <Dialog
          open={open}
          onClose={() => {
            closedCount += 1;
            setOpen(false);
          }}
          title="Create New Habit"
        >
          <Input
            label="Habit name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Dialog>
      );
    }

    act(() => {
      env.root.render(<ModalHarness />);
    });

    // Initial open should focus the close button
    const closeBtn = env.doc.body.querySelectorOne(
      (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Close dialog',
    );
    assert.ok(closeBtn, 'Close button should exist');
    assert.equal(env.doc.activeElement, closeBtn, 'Dialog should focus close button on initial open');

    const inputEl = env.doc.body.querySelectorOne((el) => el.tagName === 'INPUT');
    assert.ok(inputEl, 'Input should exist inside Dialog');

    let blurCount = 0;
    inputEl.addEventListener('blur', () => {
      blurCount += 1;
    });

    // User clicks once to focus input, then types 21 consecutive characters without clicking again
    act(() => {
      inputEl.focus();
    });
    assert.equal(env.doc.activeElement, inputEl);

    const phrase = 'Read 20 pages nightly';
    for (const ch of phrase) {
      act(() => {
        typeCharInto(inputEl, ch);
      });
      assert.equal(env.doc.activeElement, inputEl, `Focus lost after typing "${ch}"`);
      assert.equal(inputEl.isConnected, true, 'Input DOM node must remain connected');
    }

    assert.equal(inputEl.value, phrase);
    assert.equal(blurCount, 0, 'Input must not blur during typing');

    // Escape key still closes the dialog via latest inline onClose
    act(() => {
      env.win.dispatchEvent(new MiniEvent('keydown', { key: 'Escape' }));
    });
    assert.equal(closedCount, 1, 'Escape key must invoke latest onClose callback');
  } finally {
    env.cleanup();
  }
});

test('Cursor editing, backspace, selection paste, and keyboard navigation preserve focus inside Dialog', async () => {
  const env = await setupMiniDom();
  try {
    function EditingHarness() {
      const [open, setOpen] = useState(true);
      const [text, setText] = useState('Hello World');
      return (
        <Dialog open={open} onClose={() => setOpen(false)} title="Edit Task">
          <Input label="Task title" value={text} onChange={(e) => setText(e.target.value)} />
        </Dialog>
      );
    }

    act(() => {
      env.root.render(<EditingHarness />);
    });

    const inputEl = env.doc.body.querySelectorOne((el) => el.tagName === 'INPUT')!;
    act(() => {
      inputEl.focus();
      inputEl.setSelectionRange(5, 5);
    });

    // Insert in middle of existing text
    for (const ch of ' Meridian') {
      act(() => {
        typeCharInto(inputEl, ch);
      });
      assert.equal(env.doc.activeElement, inputEl);
    }
    assert.equal(inputEl.value, 'Hello Meridian World');
    assert.equal(inputEl.selectionStart, 14);

    // Backspace deletes character before cursor
    act(() => {
      backspaceIn(inputEl);
    });
    assert.equal(inputEl.value, 'Hello Meridia World');
    assert.equal(env.doc.activeElement, inputEl);

    // Select range and paste replacement
    act(() => {
      inputEl.setSelectionRange(0, 5);
      pasteInto(inputEl, 'Greetings');
    });
    assert.equal(inputEl.value, 'Greetings Meridia World');
    assert.equal(env.doc.activeElement, inputEl);

    // Keyboard navigation keydown does not blur
    act(() => {
      inputEl.dispatchEvent(new MiniEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      inputEl.setSelectionRange(8, 8);
    });
    assert.equal(env.doc.activeElement, inputEl);
  } finally {
    env.cleanup();
  }
});

test('Dialog TextArea, numeric Input, multiple fields, and validation errors retain focus', async () => {
  const env = await setupMiniDom();
  try {
    function MultiFieldModalHarness() {
      const [open, setOpen] = useState(true);
      const [title, setTitle] = useState('');
      const [minutes, setMinutes] = useState('30');
      const [notes, setNotes] = useState('');
      const [saveCount, setSaveCount] = useState(0);

      const titleError = title.length > 0 && title.length < 4 ? 'Title must be at least 4 characters' : undefined;

      return (
        <Dialog open={open} onClose={() => setOpen(false)} title="Multi-Field Form">
          <Input
            label="Title"
            value={title}
            error={titleError}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaveCount((c) => c + 1);
            }}
          />
          <Input
            label="Estimated minutes"
            type="number"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
          <TextArea
            label="Notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <span data-saves={String(saveCount)} />
        </Dialog>
      );
    }

    act(() => {
      env.root.render(<MultiFieldModalHarness />);
    });

    const inputs = env.doc.body.querySelectorAll((el) => el.tagName === 'INPUT');
    const textarea = env.doc.body.querySelectorOne((el) => el.tagName === 'TEXTAREA')!;
    const titleInput = inputs[0];
    const numInput = inputs[1];
    assert.ok(titleInput && numInput && textarea);

    // 1. Type into title across validation error appear (1..3 chars) -> disappear (4+ chars)
    act(() => {
      titleInput.focus();
    });
    for (const ch of 'Deep Focus Block') {
      act(() => {
        typeCharInto(titleInput, ch);
      });
      assert.equal(env.doc.activeElement, titleInput, 'Title input must stay focused across validation state transitions');
      assert.equal(titleInput.isConnected, true);
    }
    assert.equal(titleInput.value, 'Deep Focus Block');

    // 2. Switch to numeric input and edit consecutively
    act(() => {
      numInput.focus();
      numInput.setSelectionRange(0, numInput.value.length);
    });
    for (const ch of '125') {
      act(() => {
        typeCharInto(numInput, ch);
      });
      assert.equal(env.doc.activeElement, numInput, 'Numeric input must retain focus');
    }
    assert.equal(numInput.value, '125');

    // 3. Switch to TextArea and type multi-character content
    act(() => {
      textarea.focus();
    });
    const noteText = 'Protect uninterrupted morning deep work block.';
    for (const ch of noteText) {
      act(() => {
        typeCharInto(textarea, ch);
      });
      assert.equal(env.doc.activeElement, textarea, 'TextArea must retain focus across state updates');
    }
    assert.equal(textarea.value, noteText);
  } finally {
    env.cleanup();
  }
});

test('Dialog preserves focus when a child input already has focus on open', async () => {
  const env = await setupMiniDom();
  try {
    function AutoFocusChildHarness() {
      const [open, setOpen] = useState(true);
      const [val, setVal] = useState('');
      return (
        <Dialog open={open} onClose={() => setOpen(false)} title="Quick Entry">
          <input
            aria-label="Quick field"
            ref={(node) => {
              const mini = node as unknown as MiniElement | null;
              if (mini && env.doc.activeElement !== mini) {
                mini.focus();
              }
            }}
            value={val}
            onChange={(e) => setVal(e.target.value)}
          />
        </Dialog>
      );
    }

    act(() => {
      env.root.render(<AutoFocusChildHarness />);
    });

    const inputEl = env.doc.body.querySelectorOne((el) => el.tagName === 'INPUT')!;
    assert.equal(env.doc.activeElement, inputEl, 'Dialog must not steal focus from an already-focused child');
  } finally {
    env.cleanup();
  }
});

test('Standalone Input, TextArea, and AI Coach style raw textarea retain focus across keystrokes', async () => {
  const env = await setupMiniDom();
  try {
    function NonModalHarness() {
      const [name, setName] = useState('');
      const [coachDraft, setCoachDraft] = useState('');
      return (
        <div>
          <Input label="Display Name" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea
            aria-label="Message AI Personal Coach"
            value={coachDraft}
            onChange={(e) => setCoachDraft(e.target.value)}
          />
        </div>
      );
    }

    act(() => {
      env.root.render(<NonModalHarness />);
    });

    const inputEl = env.container.querySelectorOne((el) => el.tagName === 'INPUT')!;
    const coachEl = env.container.querySelectorOne((el) => el.tagName === 'TEXTAREA')!;

    act(() => {
      inputEl.focus();
    });
    for (const ch of 'Julian Meridian') {
      act(() => {
        typeCharInto(inputEl, ch);
      });
      assert.equal(env.doc.activeElement, inputEl);
    }
    assert.equal(inputEl.value, 'Julian Meridian');

    act(() => {
      coachEl.focus();
    });
    for (const ch of 'Review my habits today') {
      act(() => {
        typeCharInto(coachEl, ch);
      });
      assert.equal(env.doc.activeElement, coachEl);
    }
    assert.equal(coachEl.value, 'Review my habits today');
  } finally {
    env.cleanup();
  }
});

test('Dialog traps Tab focus inside the modal and restores focus to its trigger on close', async () => {
  const env = await setupMiniDom();
  try {
    const trigger = env.doc.createElement('button');
    trigger.textContent = 'Trigger';
    env.doc.body.appendChild(trigger);

    let dialogOpen = false;

    function TrapHarness() {
      return (
        <div>
          <Dialog open={dialogOpen} onClose={() => {}} title="Focus trap">
            <button>First action</button>
            <input aria-label=" trapped field" />
            <button>Last action</button>
          </Dialog>
          <span data-open={String(dialogOpen)} />
        </div>
      );
    }

    const openButton = trigger;
    act(() => {
      env.root.render(<TrapHarness />);
      openButton.focus();
      dialogOpen = true;
      env.root.render(<TrapHarness />);
    });

    const buttons = env.doc.body.querySelectorAll((el) => el.tagName === 'BUTTON');
    const closeButton = buttons.find((el) => el.getAttribute('aria-label') === 'Close dialog');
    const firstAction = buttons.find((el) => el.textContent === 'First action');
    const lastAction = buttons.find((el) => el.textContent === 'Last action');
    assert.ok(closeButton, 'close button missing');
    assert.ok(firstAction, 'first action missing');
    assert.ok(lastAction, 'last action missing');
    assert.equal(env.doc.activeElement, closeButton, 'Dialog should focus close button on open');

    act(() => {
      env.win.dispatchEvent(new MiniEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    const dialogEl = env.doc.body.querySelectorOne((el) => el.getAttribute('role') === 'dialog');
    assert.ok(dialogEl, 'Dialog role element must exist in document.body portal');
    assert.equal(env.container.contains(dialogEl), false, 'Dialog must portal outside page container');
    assert.ok(dialogEl.contains(env.doc.activeElement), 'Tab must remain inside dialog');

    act(() => {
      lastAction.focus();
      env.win.dispatchEvent(new MiniEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    assert.equal(env.doc.activeElement, closeButton, 'Tab from last focusable wraps to first');

    act(() => {
      closeButton.focus();
      env.win.dispatchEvent(new MiniEvent('keydown', { key: 'Tab', bubbles: true, shiftKey: true }));
    });
    assert.equal(env.doc.activeElement, lastAction, 'Shift+Tab from first focusable wraps to last');

    act(() => {
      dialogOpen = false;
      env.root.render(<TrapHarness />);
    });
    assert.equal(env.container.querySelectorOne((el) => el.getAttribute('data-open') === 'false') !== null, true);
    assert.equal(env.doc.activeElement, openButton, 'Focus must return to the element that opened the dialog');
  } finally {
    env.cleanup();
  }
});
