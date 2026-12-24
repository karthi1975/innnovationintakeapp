import '@testing-library/jest-dom/vitest';
import * as axeMatchers from 'vitest-axe/matchers';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, expect } from 'vitest';

expect.extend(axeMatchers);

// jsdom lacks ResizeObserver, which Fluent's MessageBar uses.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

// jsdom has no layout: every size is 0 and `offsetParent` is always null. Fluent's focus library (Tabster) reads both to decide what is
// visible, so in jsdom it saw nothing: a dialog that opened put the cursor on its own frame instead of its first field, and a dialog that
// opened a second time (after the session ended) was marked aria-hidden for good about 250 ms later. A test that looked sooner passed,
// a slower computer failed, and no longer wait could help. In a real browser the first field gets the cursor and the dialog stays
// readable. These two answers are what a browser gives for a page that is drawn.
// (Some test files run without a page, in the node environment.)
if (typeof document !== 'undefined') {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement): Element | null {
      if (!this.isConnected || this === document.body || this.closest('[hidden]') !== null) return null;
      return this.parentElement;
    },
  });
  document.body.getBoundingClientRect = () => new DOMRect(0, 0, 1024, 768);
}

// One wait for every findBy and waitFor. They return as soon as the thing is there, so a long limit costs nothing in a passing test.
// Do not set a shorter one in a test file; the reason for the number is in vitest.config.ts.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
  cleanup();
});
