// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { startFlow } from './automaticFlow.ts';
import { Rail } from './AutomaticRail.tsx';
import { AutomaticSpeech } from './AutomaticSpeech.tsx';
import { STARTS } from './automaticStates.ts';

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: (props: {
    children?: ReactNode;
    accessible?: boolean;
    importantForAccessibility?: string;
  }) => (
    <div
      data-stop={props.accessible}
      data-hidden={props.importantForAccessibility === 'no-hide-descendants'}
    >
      {props.children}
    </div>
  ),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: (props: { children: ReactNode; accessible?: boolean; accessibilityLabel?: string }) => (
    <span aria-label={props.accessibilityLabel} data-heard={props.accessible}>
      {props.children}
    </span>
  ),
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
  vi.unstubAllGlobals();
});

it('says a day whole on its first line, and marks no part of it that would stop a keyboard', () => {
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

  expect(day?.dataset['heard']).toBe('true');
  expect(day?.textContent).toBe('Wed 28 Oct · 26 guests');
  expect(day?.nextElementSibling?.textContent).toBe('7 days before replies close');
  expect(day?.nextElementSibling?.getAttribute('data-hidden')).toBe('true');
  expect(host.querySelector('[data-stop="true"]')).toBeNull();
});
