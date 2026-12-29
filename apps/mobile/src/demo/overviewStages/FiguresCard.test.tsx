// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FiguresCard } from './StageCards.tsx';
import { SAMPLES } from './overviewStagesSample.ts';

const device = vi.hoisted(() => ({ scale: 1 }));

vi.mock('react-native', () => {
  const Box = ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  );

  return {
    Platform: { OS: 'ios', select: (of: { ios?: unknown }) => of.ios },
    Pressable: Box,
    StyleSheet: { create: (styles: object) => styles },
    View: Box,
    useWindowDimensions: () => ({ fontScale: device.scale }),
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  TitleCap: (await import('react')).createContext<number | null>(null),
}));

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

const budgetAt = (scale: number, phone: boolean) => {
  device.scale = scale;
  act(() =>
    root.render(
      <FiguresCard
        figures={SAMPLES.planning.figures}
        phone={phone}
        pairs={phone}
        open={() => undefined}
      />,
    ),
  );
  const budget = host.querySelector('[data-testid="demo.overviewStages.figure.budget"]');

  return [...(budget?.querySelectorAll('p') ?? [])].map((words) => words.textContent);
};

describe('Budget in the figures (sc-190512)', () => {
  it.each([
    ['in columns on an iPad', 1, false],
    ['two to a line on a phone', 1, true],
    ['as a row on a phone at larger text', 1.353, true],
    ['as a row on a phone at the largest text', 3.571, true],
    ['as a row on an iPad at the largest text', 3.571, false],
  ] as const)('says which amount is settled and which is if all come, %s', (_, scale, phone) => {
    expect(budgetAt(scale, phone)).toEqual(['Budget', '£18,400', 'settled', '£24,900 if all come']);
  });
});
