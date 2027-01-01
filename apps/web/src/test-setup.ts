/**
 * Test environment, for every suite in this app.
 *
 * Configuration is set directly rather than fetched: load() is tested on its
 * own, and making every other test stub a fetch to get past boot is how a suite
 * ends up testing its own harness.
 */
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeAll, expect } from 'vitest';
import { __freshConnection } from '@soirely/domain';

import { __forgetAccountLanguage } from './accountLanguage.ts';
import { __setConfig } from './config.ts';
import { forgetGate } from './routes/app/events/messagesGate.ts';
import { forgetCancels } from './routes/app/events/messagesOpenCancels.ts';
import { initI18n } from './i18n/index.ts';
import { __setSessionState } from './session.ts';
import { __forgetTab } from './tabKept.ts';

__setConfig({
  apiBaseUrl: 'http://api.test',
  mercureUrl: '',
  environment: 'test',
  google: {
    authorizeUrl: 'http://sandbox.test/google/authorize',
    clientId: 'soirely-web.test',
  },
  apple: {
    authorizeUrl: 'http://sandbox.test/apple/authorize',
    clientId: 'soirely-web.test',
  },
  scheme: 'violet',
  supportAddress: 'support@soirely.test',
  privacyAddress: 'privacy@soirely.test',
  paddleClientToken: 'test_token',
  paddleScriptUrl: null,
});

await initI18n();

// A loaded CI runner can take more than testing-library's default second to settle a screen.
configure({ asyncUtilTimeout: 3000 });

// The demo is a lazy chunk that takes longer than that wait to load cold, so a demo suite loads it before its first test.
beforeAll(async () => {
  if (expect.getState().testPath?.includes('/src/demo/')) await import('./demo/Demo.tsx');
}, 60000);

// jsdom lays nothing out, so it has none of these; a step or a page that takes focus asks them.
Element.prototype.scrollIntoView = function scrollIntoView() {};
window.scrollTo = () => {};
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() } });
window.matchMedia = (query) =>
  ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as never;

// jsdom has no PointerEvent: a MouseEvent with a pointer's id and type stands in for it.
if (!('PointerEvent' in window)) {
  class StandIn extends MouseEvent {
    pointerId: number;
    pointerType: string;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? 'mouse';
    }
  }
  Object.defineProperty(window, 'PointerEvent', { value: StandIn, configurable: true });
}

// Registered here because auto-cleanup only happens with `globals: true`, and
// without it one test's DOM leaks into the next — where the symptom is a
// duplicate-element error in a test that is perfectly correct.
// The session resets only after the unmount: a suite's own afterEach runs first.
afterEach(() => {
  cleanup();
  __setSessionState({ status: 'unknown' });
  __freshConnection();
  __forgetTab();
  __forgetAccountLanguage();
  forgetGate();
  forgetCancels();
});
