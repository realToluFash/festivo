// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GuestNotFound } from './GuestNotFound.tsx';

const { readOut } = vi.hoisted(() => ({ readOut: vi.fn() }));

vi.mock('react-native', () => ({
  StyleSheet: { create: <T,>(sheet: T) => sheet },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: readOut }));
vi.mock('./Text.tsx', () => ({
  Text: ({ children, accessibilityRole }: { children: ReactNode; accessibilityRole?: string }) =>
    accessibilityRole === 'header' ? <h1>{children}</h1> : <p>{children}</p>,
}));
vi.mock('./SettingsParts.tsx', () => ({
  Pill: ({ label, kind, onPress }: { label: string; kind: string; onPress: () => void }) => (
    <button type="button" data-kind={kind} onClick={onPress}>
      {label}
    </button>
  ),
}));

let root: Root;
let host: HTMLElement;
const onBack = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  host = document.createElement('div');
  root = createRoot(host);
  act(() =>
    root.render(
      <GuestNotFound
        title="Not here"
        line="Removed since."
        back="Back to editing"
        onBack={onBack}
      />,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('shows and reads out the heading and why the guest is gone', () => {
  expect(host.querySelector('h1')?.textContent).toBe('Not here');
  expect(host.querySelector('p')?.textContent).toBe('Removed since.');
  expect(readOut).toHaveBeenCalledWith('Not here. Removed since.');
});

it('goes back from an outlined button', () => {
  const button = host.querySelector('button');
  expect(button?.textContent).toBe('Back to editing');
  expect(button?.dataset['kind']).toBe('secondary');

  act(() => button?.click());

  expect(onBack).toHaveBeenCalledOnce();
});
