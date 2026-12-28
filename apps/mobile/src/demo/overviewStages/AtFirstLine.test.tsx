// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TitleCap } from '../../components/Text.tsx';
import { AtFirstLine } from './StageMarks.tsx';
import { capUnderName } from './overviewStagesFit.ts';

const drawn = vi.hoisted(() => ({ scale: 1, top: undefined as number | undefined }));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: object) => styles },
  View: ({ children, style }: { children: ReactNode; style: false | { marginTop: number } }) => {
    drawn.top = style ? style.marginTop : undefined;

    return children;
  },
  useWindowDimensions: () => ({ fontScale: drawn.scale }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  Text: () => null,
  TitleCap: (await import('react')).createContext<number | null>(null),
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const topAt = (scale: number, cap: number | null, on = true) => {
  drawn.scale = scale;
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <TitleCap.Provider value={cap}>
        <AtFirstLine on={on} words={17} line={1.25} mark={18}>
          {null}
        </AtFirstLine>
      </TitleCap.Provider>,
    ),
  );
  act(() => root.unmount());

  return drawn.top;
};

describe('a mark beside the first line of its words (sc-190518)', () => {
  it('stands at the middle of the line where no title caps the words', () => {
    expect([1.786, 2.643, 3.143, 3.571].map((scale) => topAt(scale, null))).toEqual([
      10, 19, 24, 29,
    ]);
  });

  it('stands at the middle of the capped line under a title', () => {
    expect([1.786, 3.571].map((scale) => topAt(scale, capUnderName(scale)))).toEqual([10, 18]);
  });

  it('is left where it is when it is off', () => {
    expect(topAt(3.571, null, false)).toBeUndefined();
  });
});
