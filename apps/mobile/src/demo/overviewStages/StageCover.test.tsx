// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StageCover } from './StageCover.tsx';
import { across } from '../todayHome/homeWash.ts';
import { TOLD, staged } from './overviewStagesSample.ts';

const drawn = vi.hoisted(() => ({
  words: [] as string[],
  heard: [] as string[],
  room: (_width: number) => undefined as void,
  cover: [] as unknown[],
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {} },
  View: ({
    children,
    accessibilityLabel,
    onLayout,
    style,
    testID,
  }: {
    children?: ReactNode;
    accessibilityLabel?: string;
    onLayout?: (event: object) => void;
    style?: unknown;
    testID?: string;
  }) => {
    if (accessibilityLabel != null) drawn.heard.push(accessibilityLabel);
    if (testID === 'demo.overviewStages.cover') drawn.cover = [style].flat();
    if (testID === 'demo.overviewStages.cover.words')
      drawn.room = (width) => onLayout?.({ nativeEvent: { layout: { width } } });

    return children;
  },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  Text: ({ children }: { children: string }) => {
    drawn.words.push(children);

    return null;
  },
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/Title.tsx', () => ({
  useDrawnWidths: () => ({
    ready: true,
    widest: (line: string) => Math.max(...line.split(' ').map((piece) => piece.length * 10)),
    measure: null,
  }),
  usePageTitleDrawn: () => undefined,
}));
vi.mock('../../layout/useLayout.ts', () => ({ useAccessibilitySizes: () => false }));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { words: [], heard: [], cover: [] });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const draw = (layout: 'phone' | 'portrait' | 'landscape', room: number) => {
  act(() => root.render(<StageCover event={staged(TOLD.planning)} layout={layout} />));
  drawn.words = [];
  drawn.heard = [];
  act(() => drawn.room(room));

  return drawn.words;
};

describe('the cover’s dates and time (sc-190512)', () => {
  it('keep the dot with the day and the hour while the two fit a line', () => {
    const [, when = ''] = draw('phone', 130);

    expect(when.split(' ')).toEqual(['Thu', '5', 'to', 'Sat', '7', 'Nov\u00a0·\u00a018:00']);
  });

  it('take a line each, with no dot, where they do not, and are heard as before', () => {
    expect(draw('phone', 100).slice(1, 3)).toEqual(['Thu 5 to Sat 7 Nov', '18:00']);
    expect(drawn.heard).toContain('Thu 5 to Sat 7 Nov · 18:00');
  });

  it.each(['portrait', 'landscape'] as const)('keep the dot on an iPad: %s', (layout) => {
    act(() => root.render(<StageCover event={staged(TOLD.planning)} layout={layout} />));

    expect(drawn.words).toContain(
      'Thu 5 to Sat 7 Nov\u00a0·\u00a018:00 · The Ashcombe Rooms, London',
    );
  });
});

it('the cover is on the event’s own colours, where it has any (sc-204075)', () => {
  const colours = ['#0A7F5E', '#35B98A'] as const;
  const cover = (told: typeof TOLD.planning) => {
    act(() => root.render(<StageCover event={staged(told)} layout="phone" />));

    return drawn.cover;
  };

  expect(cover(TOLD.planning)).not.toContainEqual(across(colours));
  expect(cover({ ...TOLD.planning, colours })).toContainEqual(across(colours));
});
