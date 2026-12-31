// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

import { HeardAsOne } from './HeardAsOne.tsx';

const phone = vi.hoisted(() => ({ OS: 'ios' }));

vi.mock('react-native', () => ({
  Platform: phone,
  View: (props: {
    children?: ReactNode;
    accessible?: boolean;
    screenReaderFocusable?: boolean;
    accessibilityLabel?: string;
    importantForAccessibility?: string;
    accessibilityState?: { busy?: boolean };
    accessibilityLanguage?: string;
    onLayout?: () => void;
  }) => (
    <div
      lang={props.accessibilityLanguage}
      aria-busy={props.accessibilityState?.busy}
      data-measured={props.onLayout != null}
      aria-label={props.accessibilityLabel}
      data-stop={props.accessible}
      data-heard={props.screenReaderFocusable}
      data-hidden={props.importantForAccessibility === 'no-hide-descendants'}
    >
      {props.children}
    </div>
  ),
}));

afterEach(() => {
  phone.OS = 'ios';
  vi.unstubAllGlobals();
});

it.each([
  ['ios', 'true', undefined],
  ['android', undefined, 'true'],
])('is one part to a reader, with its lines hidden behind it: %s', (os, stop, heard) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  phone.OS = os;
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <HeardAsOne said="Arrived at 18:45">
        <p>18:45</p>
      </HeardAsOne>,
    ),
  );
  const part = host.querySelector<HTMLElement>('[aria-label="Arrived at 18:45"]');

  expect([part?.dataset['stop'], part?.dataset['heard']]).toEqual([stop, heard]);
  expect(part?.querySelector('[data-hidden="true"]')?.textContent).toBe('18:45');
  act(() => root.unmount());
});

it('hands what else it is told to the part that is heard', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <HeardAsOne
        said="Lieu: Salle Eko"
        accessibilityLanguage="fr"
        accessibilityState={{ busy: true }}
        onLayout={() => undefined}
      >
        <p>Salle Eko</p>
      </HeardAsOne>,
    ),
  );
  const part = host.querySelector<HTMLElement>('[aria-label="Lieu: Salle Eko"]');

  expect([part?.lang, part?.ariaBusy, part?.dataset['measured']]).toEqual(['fr', 'true', 'true']);
  act(() => root.unmount());
});
