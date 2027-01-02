// @vitest-environment jsdom
import { act, useRef } from 'react';
import type { ViewInstance } from 'react-native';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useBusyInBrowser } from './useBusyInBrowser.ts';

const device = vi.hoisted(() => ({ OS: 'web' }));
vi.mock('react-native', () => ({ Platform: device }));

function Button({ busy }: { busy: boolean }) {
  const view = useRef<HTMLButtonElement>(null);
  useBusyInBrowser(view as unknown as { current: ViewInstance | null }, busy);

  return <button ref={view} />;
}

beforeEach(() => void vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => void vi.unstubAllGlobals());

it.each([
  ['web', 'true'],
  ['ios', null],
])('on %s, says a busy button is unavailable with %s', (os, said) => {
  device.OS = os;
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const draw = (busy: boolean) => act(() => root.render(<Button busy={busy} />));
  draw(true);
  const button = host.querySelector('button');
  button?.focus();
  expect([button?.getAttribute('aria-disabled'), document.activeElement]).toEqual([said, button]);
  draw(false);
  expect(button?.hasAttribute('aria-disabled')).toBe(false);
  act(() => root.unmount());
  host.remove();
});
