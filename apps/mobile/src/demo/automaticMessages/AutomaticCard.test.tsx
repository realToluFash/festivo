// @vitest-environment jsdom
import { type PropsWithChildren, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { longestWordAt } from '../../kit/longestWord.ts';
import { AutomaticCard } from './AutomaticCard.tsx';
import { startFlow } from './automaticFlow.ts';
import { AutomaticSpeech } from './AutomaticSpeech.tsx';
import { STARTS } from './automaticStates.ts';

const XXXL = 23 / 17;
const device = vi.hoisted(() => ({ scale: 1, stacked: false }));

const { Box } = vi.hoisted(() => {
  type Style = Record<string, unknown>;
  const flat = (style: unknown): Style =>
    Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style || {}) as Style);

  return {
    Box: ({ style, testID, children }: PropsWithChildren<{ style?: unknown; testID?: string }>) => (
      <div data-testid={testID} data-laid={JSON.stringify(flat(style))}>
        {children}
      </div>
    ),
  };
});

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: Box,
}));
vi.mock('../../components/HeardAsOne.tsx', () => ({
  HeardAsOne: ({ place, children }: PropsWithChildren<{ place?: unknown }>) => (
    <Box style={place}>{children}</Box>
  ),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: Box,
  useStacked: () => device.stacked,
  useTextScale: () => device.scale,
}));
vi.mock('../pressedRow.tsx', () => ({ Pressable: Box, useWholeRow: () => null }));
vi.mock('../writeToGuests/WriteList.tsx', () => ({ useUnbroken: () => String }));
vi.mock('../writeToGuests/WriteParts.tsx', () => ({ Card: Box, WideButton: () => null }));
vi.mock('./AutomaticParts.tsx', () => ({
  FactLine: () => null,
  LinkRow: () => null,
  StateWord: () => null,
  SwitchPicture: () => null,
  useDayHeld: () => String,
}));

let host: HTMLElement;
let root: Root;

const laid = (node: Element | null | undefined) =>
  JSON.parse((node as HTMLElement).dataset['laid'] ?? '{}') as Record<string, unknown>;
const draw = (state: 'draft' | 'timeline') => {
  act(() =>
    root.render(
      <AutomaticSpeech language="es" event={undefined}>
        <AutomaticCard
          message="reminders"
          flow={startFlow(STARTS[state]())}
          act={() => {}}
          hold={() => () => {}}
          onElse={() => {}}
        />
      </AutomaticSpeech>,
    ),
  );
  const head = host.querySelector('[data-testid="demo.automatic.reminders"]')?.firstElementChild;

  return {
    head: laid(head),
    name: laid(head?.children[0]),
    words: head?.children[0]?.textContent ?? '',
    state: laid(head?.children[1]),
  };
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.scale = XXXL;
  device.stacked = false;
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it.each(['draft', 'timeline'] as const)(
  'gives the heading room for its longest word, and what stands beside it goes under where the two do not fit (%s)',
  (state) => {
    const { head, name, words, state: beside } = draw(state);

    expect(words).toContain('Recordatorios');
    expect(head).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    expect(name['minWidth']).toBe(longestWordAt(17 * XXXL, 'Recordatorios'));
    expect(beside).toMatchObject({ marginLeft: 'auto' });
  },
);

it('stacks the heading over its state at the left once larger text stacks the card', () => {
  device.stacked = true;
  const { head, name, state } = draw('draft');

  expect(head).toMatchObject({ flexDirection: 'column', alignItems: 'flex-start' });
  expect(name).not.toHaveProperty('minWidth');
  expect(state).not.toHaveProperty('marginLeft');
});
