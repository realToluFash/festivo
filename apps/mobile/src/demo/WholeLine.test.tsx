// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Wording } from './WholeLine.tsx';

const page = vi.hoisted(() => ({ stacked: false, styles: [] as unknown[] }));

type Drawn = { children: ReactNode; style?: unknown };

const asWords = ({ children, style }: Drawn) => {
  page.styles.push(style);

  return <span>{children}</span>;
};

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: Drawn) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: page.stacked ? 3.571 : 1 }),
}));
vi.mock('../components/Title.tsx', () => ({ WholeWords: (drawn: Drawn) => asWords(drawn) }));
vi.mock('./overviewStages/StageMarks.tsx', () => ({
  Words: (drawn: Drawn) => asWords(drawn),
  useStacked: () => page.stacked,
}));

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => vi.unstubAllGlobals());

function alignOf(stacked: boolean, centred: boolean) {
  page.stacked = stacked;
  page.styles = [];
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <Wording size={20} centred={centred}>
        No events yet
      </Wording>,
    ),
  );
  act(() => root.unmount());
  const flat = [page.styles.at(-1)].flat(3) as (false | undefined | { textAlign?: string })[];

  return flat.map((style) => (style ? style.textAlign : undefined)).findLast(Boolean);
}

it.each([false, true])(
  'centres its words at every text size where asked: stacked %s',
  (stacked) => {
    expect(alignOf(stacked, true)).toBe('center');
    expect(alignOf(stacked, false)).toBeUndefined();
  },
);
