// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { DayPanel, type DayProps } from './CalendarDay.tsx';

vi.mock('react-native', () => {
  interface Held {
    style?: unknown;
    contentContainerStyle?: unknown;
    children?: ReactNode;
  }
  const Box = ({ style, contentContainerStyle = style, children }: Held) => {
    const { paddingHorizontal } = Object.assign(
      {},
      ...[contentContainerStyle].flat(3).filter(Boolean),
    ) as { paddingHorizontal?: number };

    return <div data-side={paddingHorizontal}>{children}</div>;
  };

  return { StyleSheet: { create: (styles: unknown) => styles }, View: Box, ScrollView: Box };
});
vi.mock('../layerHooks.ts', () => ({ useArrival: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ useStacked: () => false }));
vi.mock('../WholeLine.tsx', () => ({ Wording: () => null }));
vi.mock('./CalendarLayer.tsx', () => ({}));
vi.mock('./CalendarParts.tsx', () => ({ CloseButton: () => null }));
vi.mock('./CalendarRow.tsx', () => ({}));
vi.mock('./calendarSpeech.ts', () => ({ dayTitle: () => '', emptyDaySaid: () => '' }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ANSWERS = { onOpen: () => undefined, onShowAll: () => undefined, onClose: () => undefined };
const reading = { speech: { t: (key: string) => key } } as unknown as DayProps['reading'];

it.each([
  ['beside the month', false],
  ['where the month was, at the largest text', true],
])('lines up a day’s name with what it holds, %s', (_, whole) => {
  const box = document.createElement('div');
  const root = createRoot(box);
  act(() =>
    root.render(
      <DayPanel day="2026-10-24" rows={[]} hidden={null} {...{ whole, reading, ...ANSWERS }} />,
    ),
  );
  const sides = [...box.querySelectorAll('[data-side]')].map((at) => at.getAttribute('data-side'));
  act(() => root.unmount());

  expect(sides).toHaveLength(2);
  expect(sides[0]).toBe(sides[1]);
});
