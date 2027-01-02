// @vitest-environment jsdom
import { type PropsWithChildren, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LinkRow } from './AutomaticParts.tsx';

const device = vi.hoisted(() => ({ stacked: false }));

const { Box } = vi.hoisted(() => {
  type Style = Record<string, unknown>;
  const flat = (style: unknown): Style =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map(flat))
      : typeof style === 'function'
        ? flat((style as (state: object) => unknown)({ pressed: false }))
        : ((style || {}) as Style);

  return {
    Box: ({ style, children }: PropsWithChildren<{ style?: unknown }>) => (
      <div data-laid={JSON.stringify(flat(style))}>{children}</div>
    ),
  };
});

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles },
  Switch: () => null,
  View: Box,
}));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ KitMark: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Box,
  PillWords: Box,
  Words: Box,
  useMarkSize: (size: number) => size,
  useStacked: () => device.stacked,
  useTextScale: () => (device.stacked ? 2 : 1),
}));
vi.mock('../pressedRow.tsx', () => ({ Pressable: Box, useWholeRow: () => null }));
vi.mock('../writeToGuests/WriteList.tsx', () => ({ OnMark: () => null, useUnbroken: () => null }));
vi.mock('./AutomaticSpeech.tsx', () => ({ useWords: () => ({}) }));

let host: HTMLElement;
let root: Root;

const laid = (node: Element | null | undefined) =>
  JSON.parse((node as HTMLElement).dataset['laid'] ?? '{}') as Record<string, unknown>;
const draw = () => {
  act(() =>
    root.render(
      <LinkRow
        words="Lembretes de prazos"
        link="Pré-visualização"
        whole
        spoken="Pré-visualização, Lembretes"
        onPress={() => {}}
        testID="row"
      />,
    ),
  );
  const row = host.firstElementChild;

  return { row: laid(row), words: laid(row?.children[0]), link: laid(row?.children[1]) };
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.stacked = false;
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('measures the summary at its own width, so that Preview goes under it where the two do not fit', () => {
  const { row, words, link } = draw();

  expect(row).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
  expect(words).toMatchObject({ flexShrink: 1, flexBasis: 'auto' });
  expect(words).not.toHaveProperty('flex');
  expect(words).not.toHaveProperty('flexGrow');
  expect(link).toMatchObject({ marginLeft: 'auto' });
});

it('puts Preview under the summary at every width once larger text stacks the card', () => {
  device.stacked = true;
  const { row, link } = draw();

  expect(row).toMatchObject({ flexDirection: 'column', alignItems: 'flex-start' });
  expect(link).not.toHaveProperty('marginLeft');
});
