// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FiguresCard, RunCard, WentCard } from './StageCards.tsx';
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

const drawn = (card: ReactNode) => {
  device.scale = 1;
  act(() => root.render(card));

  return [...host.querySelectorAll('p')];
};

describe('an event of the list on its own Overview (sc-204075)', () => {
  it.each([
    ['beside its title for an hour', '19:10', true],
    ['under it for an hour of another day', '2026-11-05T23:40', false],
  ] as const)('says when Run of show was last read %s', (_, offlineAsOf, beside) => {
    const { run, now, zone } = SAMPLES.day;
    if (run == null) throw new Error('the day has no run of show');
    const [title, read] = drawn(<RunCard {...{ run, now, zone, offlineAsOf }} open={vi.fn()} />);

    expect(read?.textContent).toContain('as of');
    expect(title?.parentElement === read?.parentElement).toBe(beside);
  });

  it('says its own day for how service went', () => {
    const { finished } = SAMPLES;
    const event = {
      ...finished,
      event: { ...finished.event, endsAt: '2026-10-10T22:00:00.000Z' },
    };
    const words = drawn(<WentCard event={event} open={vi.fn()} />).map((one) => one.textContent);

    expect(words.join(' ')).toContain('Service ended Sat 10 Oct');
  });
});
