import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { createTestViteServer } from './helpers/vite-loader.mjs';

function createDomEnvironment({ prefersDark = false, storedTheme, href = 'https://skolko.app/' } = {}) {
  const localStorageData = new Map();
  localStorageData.set('exchange-rates', JSON.stringify({
    rates: { USD: 1, EUR: 0.9, RUB: 90, GBP: 0.8 },
    timestamp: Date.now(),
  }));
  if (storedTheme !== undefined) {
    localStorageData.set('ui-theme', JSON.stringify(storedTheme));
  }

  class FakeClassList {
    #tokens = new Set();
    #owner;

    constructor(owner) {
      this.#owner = owner;
    }

    add(...tokens) {
      for (const token of tokens) {
        if (token) {
          this.#tokens.add(token);
        }
      }
      this.#sync();
    }

    remove(...tokens) {
      for (const token of tokens) {
        this.#tokens.delete(token);
      }
      this.#sync();
    }

    contains(token) {
      return this.#tokens.has(token);
    }

    _setFromClassName(value) {
      this.#tokens = new Set(String(value).split(/\s+/).filter(Boolean));
    }

    #sync() {
      const value = Array.from(this.#tokens).join(' ');
      if (value) {
        this.#owner._attrs.set('class', value);
      } else {
        this.#owner._attrs.delete('class');
      }
    }
  }

  class FakeStyle {
    #props = new Map();

    constructor() {
      return new Proxy(this, {
        get(target, prop) {
          if (prop in target) {
            const val = target[prop];
            return typeof val === 'function' ? val.bind(target) : val;
          }
          if (typeof prop === 'string') {
            return target.#props.get(prop) ?? '';
          }
          return undefined;
        },
        set(target, prop, value) {
          if (typeof prop === 'string') {
            if (value === '' || value === null || value === undefined) {
              target.#props.delete(prop);
            } else {
              target.#props.set(prop, String(value));
            }
          }
          return true;
        },
      });
    }

    setProperty(name, value) {
      if (value === '' || value === null || value === undefined) {
        this.#props.delete(name);
      } else {
        this.#props.set(name, String(value));
      }
    }

    getPropertyValue(name) {
      return this.#props.get(name) ?? '';
    }

    removeProperty(name) {
      const prev = this.#props.get(name) ?? '';
      this.#props.delete(name);
      return prev;
    }

    _size() {
      return this.#props.size;
    }
  }

  class FakeNode {
    constructor(nodeType, ownerDocument) {
      this.nodeType = nodeType;
      this.ownerDocument = ownerDocument;
      this.parentNode = null;
      this.childNodes = [];
      this._listeners = new Map();
    }

    get firstChild() {
      return this.childNodes[0] ?? null;
    }

    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }

    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }

    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
    }

    appendChild(child) {
      return this.insertBefore(child, null);
    }

    insertBefore(newNode, refNode) {
      if (newNode.nodeType === 11) {
        const items = [...newNode.childNodes];
        for (const item of items) {
          this.insertBefore(item, refNode);
        }
        return newNode;
      }
      if (newNode.parentNode) {
        newNode.parentNode.removeChild(newNode);
      }
      newNode.parentNode = this;
      if (refNode === null || refNode === undefined) {
        this.childNodes.push(newNode);
      } else {
        const idx = this.childNodes.indexOf(refNode);
        if (idx === -1) {
          this.childNodes.push(newNode);
        } else {
          this.childNodes.splice(idx, 0, newNode);
        }
      }
      return newNode;
    }

    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }

    replaceChild(newChild, oldChild) {
      this.insertBefore(newChild, oldChild);
      this.removeChild(oldChild);
      return oldChild;
    }

    contains(node) {
      if (node === this) return true;
      for (const child of this.childNodes) {
        if (child.contains(node)) return true;
      }
      return false;
    }

    addEventListener(type, fn) {
      if (!this._listeners.has(type)) {
        this._listeners.set(type, new Set());
      }
      this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }

    dispatchEvent(event) {
      const listeners = this._listeners.get(event.type);
      if (listeners) {
        for (const fn of listeners) {
          fn.call(this, event);
        }
      }
      return true;
    }

    click() {
      const event = {
        type: 'click',
        bubbles: true,
        cancelable: true,
        defaultPrevented: false,
        target: this,
        currentTarget: this,
        _stopped: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this._stopped = true;
        },
      };
      let node = this;
      while (node && !event._stopped) {
        event.currentTarget = node;
        if (typeof node.dispatchEvent === 'function') {
          node.dispatchEvent(event);
        }
        node = node.parentNode;
      }
    }
  }

  class FakeText extends FakeNode {
    constructor(data, ownerDocument) {
      super(3, ownerDocument);
      this.nodeName = '#text';
      this._data = String(data);
    }

    get data() {
      return this._data;
    }

    set data(val) {
      this._data = String(val);
    }

    get nodeValue() {
      return this._data;
    }

    set nodeValue(val) {
      this._data = String(val);
    }

    get textContent() {
      return this._data;
    }

    set textContent(val) {
      this._data = String(val);
    }
  }

  class FakeComment extends FakeNode {
    constructor(data, ownerDocument) {
      super(8, ownerDocument);
      this.nodeName = '#comment';
      this.data = String(data);
    }
  }

  class FakeDocumentFragment extends FakeNode {
    constructor(ownerDocument) {
      super(11, ownerDocument);
      this.nodeName = '#document-fragment';
    }
  }

  class FakeElement extends FakeNode {
    constructor(tagName, ownerDocument, namespaceURI = 'http://www.w3.org/1999/xhtml') {
      super(1, ownerDocument);
      this.tagName = String(tagName).toUpperCase();
      this.nodeName = this.tagName;
      this.namespaceURI = namespaceURI;
      this._attrs = new Map();
      this.style = new FakeStyle();
      this.classList = new FakeClassList(this);
      this.dataset = {};
    }

    get children() {
      return this.childNodes.filter((n) => n.nodeType === 1);
    }

    get options() {
      return this.querySelectorAll('option');
    }

    get id() {
      return this._attrs.get('id') ?? '';
    }

    set id(val) {
      this.setAttribute('id', String(val));
    }

    get className() {
      return this._attrs.get('class') ?? '';
    }

    set className(val) {
      this.setAttribute('class', String(val));
    }

    get textContent() {
      return this.childNodes.map((c) => c.textContent ?? '').join('');
    }

    set textContent(val) {
      for (const child of [...this.childNodes]) {
        this.removeChild(child);
      }
      if (val !== '' && val !== null && val !== undefined) {
        this.appendChild(new FakeText(String(val), this.ownerDocument));
      }
    }

    get innerHTML() {
      return '';
    }

    set innerHTML(val) {
      if (val === '') {
        for (const child of [...this.childNodes]) {
          this.removeChild(child);
        }
      }
    }

    setAttribute(name, value) {
      const str = String(value);
      this._attrs.set(name, str);
      if (name === 'class') {
        this.classList._setFromClassName(str);
      } else if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }

    getAttribute(name) {
      return this._attrs.get(name) ?? null;
    }

    removeAttribute(name) {
      this._attrs.delete(name);
      if (name === 'class') {
        this.classList._setFromClassName('');
      }
    }

    hasAttribute(name) {
      return this._attrs.has(name);
    }

    getBoundingClientRect() {
      return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
    }

    focus() {}
    blur() {}
    scrollIntoView() {}

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null;
    }

    closest(selector) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (matchesSelector(cur, selector)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }

    querySelectorAll(selector) {
      const results = [];
      const walk = (node) => {
        for (const child of node.childNodes) {
          if (child.nodeType === 1) {
            if (matchesSelector(child, selector)) {
              results.push(child);
            }
            walk(child);
          }
        }
      };
      walk(this);
      return results;
    }
  }

  function matchesSelector(el, selector) {
    if (selector === 'meta[name="theme-color"]') {
      return el.tagName === 'META' && el.getAttribute('name') === 'theme-color';
    }
    const attrMatch = /^\[([^=\]]+)="([^"]*)"\]$/.exec(selector);
    if (attrMatch) {
      return el.getAttribute(attrMatch[1]) === attrMatch[2];
    }
    const tagAttrMatch = /^([a-z0-9]+)\[([^=\]]+)="([^"]*)"\]$/i.exec(selector);
    if (tagAttrMatch) {
      return (
        el.tagName === tagAttrMatch[1].toUpperCase()
        && el.getAttribute(tagAttrMatch[2]) === tagAttrMatch[3]
      );
    }
    if (/^[a-z0-9]+$/i.test(selector)) {
      return el.tagName === selector.toUpperCase();
    }
    return false;
  }

  class FakeDocument extends FakeNode {
    constructor() {
      super(9, null);
      this.ownerDocument = this;
      this.nodeName = '#document';
      this.documentElement = new FakeElement('html', this);
      this.head = new FakeElement('head', this);
      this.body = new FakeElement('body', this);
      this.documentElement.appendChild(this.head);
      this.documentElement.appendChild(this.body);
      this.appendChild(this.documentElement);

      this.themeMeta = new FakeElement('meta', this);
      this.themeMeta.setAttribute('name', 'theme-color');
      this.themeMeta.setAttribute('content', '');
      this.head.appendChild(this.themeMeta);
      this.activeElement = null;
    }

    createElement(tagName) {
      const lower = String(tagName).toLowerCase();
      if (lower === 'select') return new FakeHTMLSelectElement(tagName, this);
      if (lower === 'input') return new FakeHTMLInputElement(tagName, this);
      if (lower === 'textarea') return new FakeHTMLTextAreaElement(tagName, this);
      if (lower === 'iframe') return new FakeHTMLIFrameElement(tagName, this);
      return new FakeElement(tagName, this);
    }

    createElementNS(ns, tagName) {
      return new FakeElement(tagName, this, ns);
    }

    createTextNode(data) {
      return new FakeText(data, this);
    }

    createComment(data) {
      return new FakeComment(data, this);
    }

    createDocumentFragment() {
      return new FakeDocumentFragment(this);
    }

    querySelector(selector) {
      return this.documentElement.querySelector(selector);
    }

    querySelectorAll(selector) {
      return this.documentElement.querySelectorAll(selector);
    }

    getElementById(id) {
      const walk = (node) => {
        for (const child of node.childNodes) {
          if (child.nodeType === 1) {
            if (child.getAttribute('id') === id) return child;
            const found = walk(child);
            if (found) return found;
          }
        }
        return null;
      };
      return walk(this.documentElement);
    }
  }

  class FakeHTMLInputElement extends FakeElement {}
  class FakeHTMLTextAreaElement extends FakeElement {}
  class FakeHTMLSelectElement extends FakeElement {
    get value() {
      return this._attrs.get('value') ?? '';
    }
    set value(val) {
      this._attrs.set('value', String(val));
    }
  }
  class FakeHTMLIFrameElement extends FakeElement {}
  class FakeSVGElement extends FakeElement {}
  class FakeShadowRoot extends FakeNode {}
  class FakeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  const doc = new FakeDocument();
  const rootEl = doc.createElement('div');
  rootEl.setAttribute('id', 'root');
  doc.body.appendChild(rootEl);

  const currentUrl = new URL(href);
  const winListeners = new Map();
  const win = {
    document: doc,
    location: {
      get href() { return currentUrl.href; },
      get pathname() { return currentUrl.pathname; },
      get search() { return currentUrl.search; },
      get hash() { return currentUrl.hash; },
    },
    history: {
      replaceState(_state, _title, nextUrl) {
        if (typeof nextUrl === 'string') {
          currentUrl.href = new URL(nextUrl, currentUrl.origin).href;
        }
      },
    },
    localStorage: {
      getItem: (k) => (localStorageData.has(k) ? localStorageData.get(k) : null),
      setItem: (k, v) => { localStorageData.set(k, String(v)); },
      removeItem: (k) => { localStorageData.delete(k); },
    },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    matchMedia: (query) => ({
      matches: query.includes('dark') ? prefersDark : false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }),
    innerWidth: 1024,
    innerHeight: 768,
    visualViewport: {
      width: 1024,
      height: 768,
      offsetTop: 0,
      offsetLeft: 0,
      addEventListener() {},
      removeEventListener() {},
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    getComputedStyle: (el) => ({
      direction: 'ltr',
      getPropertyValue: (prop) => el?.style?.getPropertyValue?.(prop) ?? '',
    }),
    HTMLInputElement: FakeHTMLInputElement,
    HTMLTextAreaElement: FakeHTMLTextAreaElement,
    HTMLSelectElement: FakeHTMLSelectElement,
    HTMLFormElement: FakeElement,
    HTMLIFrameElement: FakeHTMLIFrameElement,
    SVGElement: FakeSVGElement,
    ShadowRoot: FakeShadowRoot,
    HTMLElement: FakeElement,
    Element: FakeElement,
    Node: FakeNode,
    MutationObserver: FakeObserver,
    ResizeObserver: FakeObserver,
    IntersectionObserver: FakeObserver,
  };
  doc.defaultView = win;

  return { win, doc, rootEl };
}

function installGlobals(env) {
  const keys = [
    'IS_REACT_ACT_ENVIRONMENT',
    'window',
    'document',
    'localStorage',
    'sessionStorage',
    'HTMLInputElement',
    'HTMLTextAreaElement',
    'HTMLSelectElement',
    'HTMLFormElement',
    'HTMLElement',
    'Element',
    'Node',
    'MutationObserver',
    'ResizeObserver',
    'IntersectionObserver',
    'getComputedStyle',
    'fetch',
  ];
  const previous = new Map();
  for (const key of keys) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.window = env.win;
  globalThis.document = env.doc;
  globalThis.localStorage = env.win.localStorage;
  globalThis.sessionStorage = env.win.sessionStorage;
  globalThis.HTMLInputElement = env.win.HTMLInputElement;
  globalThis.HTMLTextAreaElement = env.win.HTMLTextAreaElement;
  globalThis.HTMLSelectElement = env.win.HTMLSelectElement;
  globalThis.HTMLFormElement = env.win.HTMLFormElement;
  globalThis.HTMLElement = env.win.HTMLElement;
  globalThis.Element = env.win.Element;
  globalThis.Node = env.win.Node;
  globalThis.MutationObserver = env.win.MutationObserver;
  globalThis.ResizeObserver = env.win.ResizeObserver;
  globalThis.IntersectionObserver = env.win.IntersectionObserver;
  globalThis.getComputedStyle = env.win.getComputedStyle;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ data: { rates: { USD: '1', EUR: '0.9' } } }),
  });

  return () => {
    for (const [key, desc] of previous.entries()) {
      if (desc) {
        Object.defineProperty(globalThis, key, desc);
      } else {
        delete globalThis[key];
      }
    }
  };
}

function findThemeToggleButtons(doc) {
  return doc.querySelectorAll('button').filter((btn) => {
    const label = btn.getAttribute('aria-label') ?? '';
    return /^Theme: (dark|light)\. Switch to (dark|light)\.$/.test(label);
  });
}

function findHeaderSpacers(doc) {
  const header = doc.querySelector('header');
  if (!header) return [];
  return header.querySelectorAll('div').filter((div) => (
    div.getAttribute('aria-hidden') === 'true'
    && (div.getAttribute('class') ?? '').includes('size-9')
    && (div.getAttribute('class') ?? '').includes('shrink-0')
  ));
}

function makeFakeTheme(overrides = {}) {
  return {
    background: '#ffffff',
    foreground: '#09090b',
    muted: '#f4f4f5',
    mutedForeground: '#71717a',
    primary: '#2563eb',
    primaryForeground: '#ffffff',
    secondary: '#f4f4f5',
    card: '#ffffff',
    border: '#e4e4e7',
    destructive: '#dc2626',
    destructiveForeground: '#dc2626',
    colorScheme: 'light',
    ...overrides,
  };
}

describe('TelegramProvider & ThemeProvider coordination', () => {
  let server;
  let App;
  let TelegramProvider;
  let useTelegram;
  let THEME_COLORS;
  let React;
  let toast;

  before(async () => {
    server = await createTestViteServer();
    React = await import('react');
    const appMod = await server.ssrLoadModule('/src/app/app.tsx');
    const tgProviderMod = await server.ssrLoadModule('/src/app/providers/telegram/index.ts');
    const themeModelMod = await server.ssrLoadModule('/src/features/theming/model.ts');
    const sonnerMod = await import('sonner');

    App = appMod.App;
    TelegramProvider = tgProviderMod.TelegramProvider;
    useTelegram = tgProviderMod.useTelegram;
    THEME_COLORS = themeModelMod.THEME_COLORS;
    toast = sonnerMod.toast;
  });

  after(async () => {
    await server?.close();
  });

  test('browser runtime: skips adapter load, runs default browser theme, and renders ThemeToggle', async () => {
    const env = createDomEnvironment({ prefersDark: false, storedTheme: 'dark' });
    const restore = installGlobals(env);
    let root;
    try {
      let loadCalls = 0;
      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => false,
            loadAdapter: async () => {
              loadCalls += 1;
              throw new Error('should not load');
            },
          }),
        );
      });

      assert.strictEqual(loadCalls, 0);
      assert.strictEqual(env.doc.documentElement.classList.contains('dark'), true);
      assert.strictEqual(env.doc.documentElement.dataset.theme, 'dark');
      assert.strictEqual(
        env.doc.querySelector('meta[name="theme-color"]').getAttribute('content'),
        THEME_COLORS.dark,
      );
      assert.strictEqual(findThemeToggleButtons(env.doc).length, 1);
      assert.strictEqual(findHeaderSpacers(env.doc).length, 0);
    } finally {
      await act(async () => {
        root?.unmount();
      });
      restore();
    }
  });

  test('telegram runtime: loads adapter once, applies theme, calls ready, hides ThemeToggle, and reacts to themeChanged', async () => {
    const env = createDomEnvironment({ prefersDark: true, storedTheme: 'dark' });
    const restore = installGlobals(env);
    let root;
    try {
      let loadCalls = 0;
      let readyCount = 0;
      const subscribers = new Set();
      let currentTheme = makeFakeTheme({
        background: '#f8fafc',
        foreground: '#0f172a',
        colorScheme: 'light',
      });

      const fakeAdapter = {
        isAvailable: true,
        ready() {
          readyCount += 1;
        },
        getTheme() {
          return currentTheme;
        },
        subscribeToThemeChange(cb) {
          subscribers.add(cb);
          return () => {
            subscribers.delete(cb);
          };
        },
        getStartParam() {
          return undefined;
        },
        openTelegramLink() {
          return false;
        },
      };

      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => true,
            loadAdapter: async () => {
              loadCalls += 1;
              return fakeAdapter;
            },
          }),
        );
      });

      assert.strictEqual(loadCalls, 1);
      assert.strictEqual(readyCount, 1);
      assert.strictEqual(subscribers.size, 1);
      assert.strictEqual(
        env.doc.documentElement.style.getPropertyValue('--background'),
        '#f8fafc',
      );
      assert.strictEqual(env.doc.documentElement.dataset.theme, 'light');
      assert.strictEqual(env.doc.documentElement.classList.contains('light'), true);
      assert.strictEqual(env.doc.documentElement.classList.contains('dark'), false);
      assert.strictEqual(findThemeToggleButtons(env.doc).length, 0);
      assert.strictEqual(findHeaderSpacers(env.doc).length, 1);

      await act(async () => {
        toast('Copied', { duration: Infinity });
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      const findToaster = () => env.doc.querySelectorAll('ol').find((el) => el.hasAttribute('data-sonner-toaster'));
      assert.strictEqual(findToaster()?.getAttribute('data-sonner-theme'), 'light');

      currentTheme = makeFakeTheme({
        background: '#17212b',
        foreground: '#f5f5f5',
        colorScheme: 'dark',
      });
      await act(async () => {
        for (const cb of subscribers) {
          cb(currentTheme);
        }
      });

      assert.strictEqual(
        env.doc.documentElement.style.getPropertyValue('--background'),
        '#17212b',
      );
      assert.strictEqual(env.doc.documentElement.classList.contains('dark'), true);
      assert.strictEqual(env.doc.documentElement.classList.contains('light'), false);
      assert.strictEqual(env.doc.documentElement.dataset.theme, 'dark');
      assert.strictEqual(findToaster()?.getAttribute('data-sonner-theme'), 'dark');
    } finally {
      await act(async () => {
        root?.unmount();
        toast.dismiss();
      });
      restore();
    }
  });

  test('unmount & cancellation: prevents side effects when unmounted mid-load and cleans up after ready', async () => {
    const env = createDomEnvironment();
    const restore = installGlobals(env);
    try {
      // Part A: unmount while loadAdapter() is still pending
      let resolvePending;
      const pendingPromise = new Promise((resolve) => {
        resolvePending = resolve;
      });
      let readyCount = 0;
      const subscribers = new Set();
      const pendingAdapter = {
        isAvailable: true,
        ready() {
          readyCount += 1;
        },
        getTheme() {
          return makeFakeTheme({ background: '#112233', colorScheme: 'dark' });
        },
        subscribeToThemeChange(cb) {
          subscribers.add(cb);
          return () => {
            subscribers.delete(cb);
          };
        },
      };

      const rootA = createRoot(env.rootEl);
      await act(async () => {
        rootA.render(
          React.createElement(
            TelegramProvider,
            {
              detectTelegram: () => true,
              loadAdapter: () => pendingPromise,
            },
            React.createElement('div', null, 'child'),
          ),
        );
      });

      await act(async () => {
        rootA.unmount();
      });

      await act(async () => {
        resolvePending(pendingAdapter);
        await pendingPromise;
      });

      assert.strictEqual(readyCount, 0);
      assert.strictEqual(env.doc.documentElement.style.getPropertyValue('--background'), '');
      assert.strictEqual(subscribers.size, 0);

      // Part B: unmount after ready calls unsubscribe() and clearTelegramTheme()
      let unsubscribed = false;
      let capturedCallback = null;
      const readyAdapter = {
        isAvailable: true,
        ready() {
          readyCount += 1;
        },
        getTheme() {
          return makeFakeTheme({ background: '#223344', colorScheme: 'dark' });
        },
        subscribeToThemeChange(cb) {
          capturedCallback = cb;
          subscribers.add(cb);
          return () => {
            unsubscribed = true;
            subscribers.delete(cb);
          };
        },
      };

      const rootB = createRoot(env.rootEl);
      await act(async () => {
        rootB.render(
          React.createElement(
            TelegramProvider,
            {
              detectTelegram: () => true,
              loadAdapter: async () => readyAdapter,
            },
            React.createElement('div', null, 'child'),
          ),
        );
      });

      assert.strictEqual(readyCount, 1);
      assert.strictEqual(env.doc.documentElement.style.getPropertyValue('--background'), '#223344');
      assert.strictEqual(subscribers.size, 1);

      await act(async () => {
        rootB.unmount();
      });

      assert.strictEqual(unsubscribed, true);
      assert.strictEqual(subscribers.size, 0);
      assert.strictEqual(env.doc.documentElement.style.getPropertyValue('--background'), '');

      // Even if a buggy adapter fires a queued callback post-unmount, disposed guards it
      await act(async () => {
        capturedCallback?.(makeFakeTheme({ background: '#998877', colorScheme: 'light' }));
      });
      assert.strictEqual(env.doc.documentElement.style.getPropertyValue('--background'), '');
    } finally {
      restore();
    }
  });

  test('SDK failure fallback: logs error, clears partial styles, restores browser theme and ThemeToggle', async () => {
    const env = createDomEnvironment({ prefersDark: false, storedTheme: 'light' });
    const restore = installGlobals(env);
    const originalConsoleError = console.error;
    const loggedErrors = [];
    console.error = (...args) => {
      loggedErrors.push(args);
    };

    let root;
    try {
      // Simulate partial Telegram inline styles present before loadAdapter fails
      env.doc.documentElement.style.setProperty('--background', '#123456');

      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => true,
            loadAdapter: async () => {
              throw new Error('SDK load failed');
            },
          }),
        );
      });

      assert.strictEqual(
        loggedErrors.some((args) => args.some((a) => String(a).includes('SDK load failed'))),
        true,
      );
      assert.strictEqual(env.doc.documentElement.style.getPropertyValue('--background'), '');
      assert.strictEqual(env.doc.documentElement.classList.contains('light'), true);
      assert.strictEqual(env.doc.documentElement.dataset.theme, 'light');
      assert.strictEqual(
        env.doc.querySelector('meta[name="theme-color"]').getAttribute('content'),
        THEME_COLORS.light,
      );
      assert.strictEqual(findThemeToggleButtons(env.doc).length, 1);
      assert.strictEqual(findHeaderSpacers(env.doc).length, 0);

      // Also assert context reports isTelegram === false after fallback
      let capturedIsTelegram = true;
      const ProbeHarness = () => {
        const { isTelegram } = useTelegram();
        capturedIsTelegram = isTelegram;
        return React.createElement('div');
      };
      await act(async () => {
        root.render(
          React.createElement(
            TelegramProvider,
            {
              detectTelegram: () => true,
              loadAdapter: async () => {
                throw new Error('SDK load failed 2');
              },
            },
            React.createElement(ProbeHarness),
          ),
        );
      });
      assert.strictEqual(capturedIsTelegram, false);
    } finally {
      await act(async () => {
        root?.unmount();
      });
      console.error = originalConsoleError;
      restore();
    }
  });

  test('URL cleanup: preserves window.location.hash when launched with ?c= shared currencies and #tgWebApp... params', async () => {
    const env = createDomEnvironment({
      href: 'https://skolko.app/?c=USD:100&c=EUR#tgWebAppVersion=8.0&tgWebAppPlatform=weba',
    });
    const restore = installGlobals(env);
    let root;
    try {
      let hashAtLoad;
      let searchAtLoad;
      const fakeAdapter = {
        isAvailable: true,
        ready() {},
        getTheme() {
          return makeFakeTheme();
        },
        subscribeToThemeChange() {
          return () => {};
        },
        getStartParam() {
          return undefined;
        },
        openTelegramLink() {
          return false;
        },
      };

      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => true,
            loadAdapter: async () => {
              hashAtLoad = env.win.location.hash;
              searchAtLoad = env.win.location.search;
              return fakeAdapter;
            },
          }),
        );
      });

      assert.strictEqual(searchAtLoad, '');
      assert.strictEqual(hashAtLoad, '#tgWebAppVersion=8.0&tgWebAppPlatform=weba');
      assert.strictEqual(env.win.location.search, '');
      assert.strictEqual(env.win.location.hash, '#tgWebAppVersion=8.0&tgWebAppPlatform=weba');
    } finally {
      await act(async () => {
        root?.unmount();
      });
      restore();
    }
  });

  test('telegram start_param: decodes start_param into tempMode and resets cleanly', async () => {
    const env = createDomEnvironment({ href: 'https://skolko.app/' });
    const restore = installGlobals(env);
    let root;
    try {
      const fakeAdapter = {
        isAvailable: true,
        ready() {},
        getTheme() {
          return makeFakeTheme();
        },
        subscribeToThemeChange() {
          return () => {};
        },
        getStartParam() {
          return 'GBP_42-EUR';
        },
        openTelegramLink() {
          return true;
        },
      };

      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => true,
            loadAdapter: async () => fakeAdapter,
          }),
        );
      });

      const resetBtn = env.doc
        .querySelectorAll('button')
        .find((el) => el.getAttribute('aria-label') === 'Reset shared currencies');
      assert.ok(resetBtn, 'expected Reset shared currencies button in tempMode from start_param');
      const inputs = env.doc.querySelectorAll('input');
      assert.ok(
        inputs.some((el) => el.value === '42'),
        'expected decoded amount 42 from start_param GBP_42-EUR',
      );
      assert.ok(
        inputs.some((el) => el.value === '47.25' || el.value === '47,25'),
        `expected converted EUR amount 47.25 from GBP_42-EUR, got: ${inputs.map((el) => el.value).join(', ')}`,
      );

      await act(async () => {
        resetBtn.click();
      });
    } finally {
      await act(async () => {
        root?.unmount();
      });
      restore();
    }
  });

  test('telegram ?c= precedence: ?c= query currencies are not overwritten by start_param after URL cleanup re-render', async () => {
    const env = createDomEnvironment({ href: 'https://skolko.app/?c=USD:10&c=RUB' });
    const restore = installGlobals(env);
    let root;
    try {
      const fakeAdapter = {
        isAvailable: true,
        ready() {},
        getTheme() {
          return makeFakeTheme();
        },
        subscribeToThemeChange() {
          return () => {};
        },
        getStartParam() {
          return 'GBP_42-EUR';
        },
        openTelegramLink() {
          return true;
        },
      };

      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => true,
            loadAdapter: async () => fakeAdapter,
          }),
        );
      });

      const inputs = env.doc.querySelectorAll('input');
      assert.ok(
        inputs.some((el) => el.value === '10'),
        `expected ?c=USD:10 to win over start_param GBP_42, got: ${inputs.map((el) => el.value).join(', ')}`,
      );
      assert.ok(
        !inputs.some((el) => el.value === '42'),
        'expected start_param GBP_42 not to overwrite ?c= currencies',
      );

      const resetBtn = env.doc
        .querySelectorAll('button')
        .find((el) => el.getAttribute('aria-label') === 'Reset shared currencies');
      if (resetBtn) {
        await act(async () => {
          resetBtn.click();
        });
      }
    } finally {
      await act(async () => {
        root?.unmount();
      });
      restore();
    }
  });

  test('telegram share: clicking Share currencies calls adapter.openTelegramLink with t.me/share/url', async () => {
    const env = createDomEnvironment({ href: 'https://skolko.app/' });
    const restore = installGlobals(env);
    let root;
    try {
      const openedUrls = [];
      const fakeAdapter = {
        isAvailable: true,
        ready() {},
        getTheme() {
          return makeFakeTheme();
        },
        subscribeToThemeChange() {
          return () => {};
        },
        getStartParam() {
          return undefined;
        },
        openTelegramLink(url) {
          openedUrls.push(url);
          return true;
        },
      };

      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => true,
            loadAdapter: async () => fakeAdapter,
          }),
        );
      });

      const shareBtn = env.doc
        .querySelectorAll('button')
        .find((el) => el.getAttribute('aria-label') === 'Share currencies');
      assert.ok(shareBtn, 'expected Share currencies button');

      await act(async () => {
        shareBtn.click();
      });

      assert.strictEqual(openedUrls.length, 1);
      const parsed = new URL(openedUrls[0]);
      assert.strictEqual(parsed.origin, 'https://t.me');
      assert.strictEqual(parsed.pathname, '/share/url');
      assert.ok(parsed.searchParams.get('url'), 'expected url param on t.me/share/url');
      assert.ok(parsed.searchParams.get('text'), 'expected text summary param on t.me/share/url');
    } finally {
      await act(async () => {
        root?.unmount();
      });
      restore();
    }
  });
});

describe('thin build runtime (VITE_ENABLE_TELEGRAM=false)', () => {
  let server;
  let App;
  let React;

  before(async () => {
    server = await createTestViteServer(undefined, { enableTelegram: false });
    React = await import('react');
    const appMod = await server.ssrLoadModule('/src/app/app.tsx');
    App = appMod.App;
  });

  after(async () => {
    await server?.close();
  });

  test('ignores Telegram launch params and stays in regular browser mode when disabled at build time', async () => {
    const env = createDomEnvironment({
      prefersDark: false,
      storedTheme: 'dark',
      href: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=weba',
    });
    env.win.TelegramWebviewProxy = { postEvent() {} };
    const restore = installGlobals(env);
    let root;
    try {
      let loadCalls = 0;
      root = createRoot(env.rootEl);
      await act(async () => {
        root.render(
          React.createElement(App, {
            detectTelegram: () => true,
            loadAdapter: async () => {
              loadCalls += 1;
              throw new Error('must not load Telegram adapter in thin build');
            },
          }),
        );
      });

      assert.strictEqual(loadCalls, 0);
      assert.strictEqual(findThemeToggleButtons(env.doc).length, 1);
      assert.strictEqual(findHeaderSpacers(env.doc).length, 0);
      assert.strictEqual(env.doc.documentElement.classList.contains('dark'), true);
      assert.strictEqual(env.doc.documentElement.dataset.theme, 'dark');
    } finally {
      await act(async () => {
        root?.unmount();
      });
      restore();
    }
  });

  test('clean checkout without .env.local: loads /src/app/app.tsx when only tracked .env is present', async (t) => {
    const cleanEnvDir = await mkdtemp(path.join(os.tmpdir(), 'skolko-clean-env-'));
    t.after(() => rm(cleanEnvDir, { recursive: true, force: true }));
    await writeFile(
      path.join(cleanEnvDir, '.env'),
      'VITE_APP_TITLE=Skolko\nVITE_THEME_COLOR_DARK="#0c0a09"\nVITE_THEME_COLOR_LIGHT="#ffffff"\nVITE_UMAMI_SITE_ID=\n',
      'utf8',
    );

    const prevEnvDir = process.env.VITE_ENV_DIR;
    const prevApiUrl = process.env.VITE_EXCHANGE_RATES_API_URL;
    process.env.VITE_ENV_DIR = cleanEnvDir;
    delete process.env.VITE_EXCHANGE_RATES_API_URL;

    let cleanServer;
    try {
      cleanServer = await createTestViteServer(t, { enableTelegram: true });
      const appMod = await cleanServer.ssrLoadModule('/src/app/app.tsx');
      assert.strictEqual(typeof appMod.App, 'function');
    } finally {
      if (prevEnvDir === undefined) {
        delete process.env.VITE_ENV_DIR;
      } else {
        process.env.VITE_ENV_DIR = prevEnvDir;
      }
      if (prevApiUrl === undefined) {
        delete process.env.VITE_EXCHANGE_RATES_API_URL;
      } else {
        process.env.VITE_EXCHANGE_RATES_API_URL = prevApiUrl;
      }
    }
  });
});
