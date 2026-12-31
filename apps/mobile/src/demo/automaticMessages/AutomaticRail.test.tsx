// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { startFlow } from './automaticFlow.ts';
import { Rail } from './AutomaticRail.tsx';
import { AutomaticSpeech } from './AutomaticSpeech.tsx';
import { STARTS } from './automaticStates.ts';

const phone = vi.hoisted(() => ({ OS: 'ios' }));

vi.mock('react-native', () => ({
  Platform: phone,
  StyleSheet: { create: (styles: unknown) => styles },
  View: (props: {
    children?: ReactNode;
    accessible?: boolean;
    accessibilityLabel?: string;
    importantForAccessibility?: string;
  }) => (
    <div
      aria-label={props.accessibilityLabel}
      data-stop={props.accessible}
      data-hidden={props.importantForAccessibility === 'no-hide-descendants'}
    >
      {props.children}
    </div>
  ),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
  useTextScale: () => 1,
}));
vi.mock('./AutomaticCard.tsx', () => ({ AutomaticCard: () => null }));
vi.mock('./AutomaticParts.tsx', () => ({ INK2: '' }));

const FIRST = 'Wed 28 Oct, 26 guests. 7 days before replies close';
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  phone.OS = 'ios';
  vi.unstubAllGlobals();
});

it.each([
  ['ios', 'true'],
  ['android', 'false'],
])('hears a day as one, and on Android leaves it off the keyboard’s way: %s', (os, stop) => {
  phone.OS = os;
  act(() =>
    root.render(
      <AutomaticSpeech language="en" event={undefined}>
        <Rail
          flow={startFlow(STARTS.timeline())}
          act={() => {}}
          hold={() => () => {}}
          onElse={() => {}}
        />
      </AutomaticSpeech>,
    ),
  );
  const day = host.querySelector<HTMLElement>(`[aria-label="${FIRST}"]`);

  expect(day?.dataset.stop).toBe(stop);
  expect(day?.querySelector<HTMLElement>('[data-hidden="true"]')?.textContent).toContain(
    'Wed 28 Oct',
  );
});
