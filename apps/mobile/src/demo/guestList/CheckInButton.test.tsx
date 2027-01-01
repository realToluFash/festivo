// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CheckInButton } from './CheckInButton.tsx';

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({
    children,
    testID,
    accessibilityElementsHidden,
  }: {
    children: ReactNode;
    testID?: string;
    accessibilityElementsHidden?: boolean;
  }) => (
    <div data-testid={testID} aria-hidden={accessibilityElementsHidden}>
      {children}
    </div>
  ),
}));
vi.mock('../WholeLine.tsx', () => ({
  Wording: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('./GuestListSpeech.tsx', () => ({
  useListWords: () => ({ WORDS: { checkIn: 'Open check-in' } }),
}));
vi.mock('./GuestListParts.tsx', () => ({
  FilledButton: ({
    label,
    said,
    onPress,
  }: {
    label: string;
    said: string;
    onPress: () => void;
  }) => (
    <button aria-label={said} onClick={onPress}>
      {label}
    </button>
  ),
}));

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => vi.unstubAllGlobals());

it.each([true, false])(
  'says before a press that check-in is not in this demo, once to a listener (GL-11): full %s',
  (full) => {
    const box = document.createElement('div');
    const root = createRoot(box);
    const onElse = vi.fn();
    act(() => root.render(<CheckInButton full={full} onElse={onElse} />));

    const button = box.querySelector('button');
    const line = box.querySelector('[data-testid="demo.guestList.checkInStops"]');
    expect(line?.textContent).toBe('Check-in is not part of this demo.');
    expect(line?.getAttribute('aria-hidden')).toBe('true');
    expect(button?.getAttribute('aria-label')).toBe(
      'Open check-in. Check-in is not part of this demo.',
    );
    expect(onElse).not.toHaveBeenCalled();
    button?.click();
    expect(onElse).toHaveBeenCalledExactlyOnceWith('Open check-in');
    act(() => root.unmount());
  },
);
