// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { wordsIn } from '../../layout/textSize.ts';
import { CountedWords, FittedWords, NameWords, PinnedWords } from './WholeNames.tsx';
import { headingRoom } from './wholeNamesRules.ts';

const LARGEST = 3.12;
const FIRST = 1.786;

const drawn = vi.hoisted(() => ({
  fontScale: 1,
  plain: [] as Record<string, unknown>[],
  whole: null as Record<string, unknown> | null,
  asked: null as { size: number; start: number; texts: readonly string[]; room?: number } | null,
  fits: 1,
  layout: null as ((event: { nativeEvent: { layout: { width: number } } }) => void) | null,
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: object) => styles },
  View: ({
    onLayout,
    children,
  }: {
    onLayout?: NonNullable<typeof drawn.layout>;
    children: ReactNode;
  }) => {
    if (onLayout != null) drawn.layout = onLayout;

    return children;
  },
  useWindowDimensions: () => ({ fontScale: drawn.fontScale }),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: (props: Record<string, unknown>) => {
    drawn.plain.push(props);

    return null;
  },
  useMarkSize: (size: number) => size,
  useTextScale: () => drawn.fontScale,
}));
vi.mock('../../components/Title.tsx', () => ({
  CappedWholeWords: (props: Record<string, unknown>) => {
    drawn.whole = props;

    return null;
  },
  useWholeWords: (size: number, start: number, texts: readonly string[], look: object) => {
    drawn.asked = { size, start, texts, ...look };

    return { measure: null, drawn: start * drawn.fits, drawnAtStart: drawn.fits === 1 };
  },
}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, {
    fontScale: 1,
    plain: [],
    whole: null,
    asked: null,
    fits: 1,
    layout: null,
  });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const draw = (node: ReactNode) => act(() => root.render(node));

describe('a name in the guest list (sc-190518)', () => {
  it('is drawn as it was below the accessibility sizes', () => {
    draw(<NameWords size={17}>Farid Mansour</NameWords>);

    expect(drawn.whole).toBeNull();
    expect(drawn.plain.at(-1)).toMatchObject({ size: 17, children: 'Farid Mansour' });
  });

  it.each([FIRST, LARGEST])('is fitted whole to the room its fold leaves at %s', (fontScale) => {
    drawn.fontScale = fontScale;
    draw(
      <NameWords size={17} beside={90}>
        Farid Mansour
      </NameWords>,
    );
    act(() => drawn.layout?.({ nativeEvent: { layout: { width: 242 } } }));

    expect(drawn.plain).toEqual([]);
    expect(drawn.whole).toMatchObject({ size: 17, room: 152, children: 'Farid Mansour' });
  });
});

it('fits a button’s or a heading’s words to where they wrap, never to a width they give it themselves', () => {
  draw(<FittedWords size={15}>Sin respuesta</FittedWords>);
  expect(drawn.plain.at(-1)).toMatchObject({ size: 15, children: 'Sin respuesta' });

  drawn.fontScale = LARGEST;
  draw(<FittedWords size={15}>Sin respuesta</FittedWords>);
  expect(drawn.whole).toMatchObject({ size: 15, children: 'Sin respuesta' });
  expect(drawn.whole).not.toHaveProperty('room');

  draw(
    <FittedWords size={20} weight="bold">
      Sin respuesta
    </FittedWords>,
  );
  expect(drawn.whole).toMatchObject({ size: 20, weight: 'bold' });
  expect(drawn.whole).not.toHaveProperty('room');
});

describe('the pinned heading (board 60)', () => {
  const heading = <PinnedWords word="Sin respuesta" count="1.000" bar={402} />;

  it('is measured with its count as one word, so no line can break it', () => {
    drawn.fontScale = LARGEST;
    draw(heading);

    expect(wordsIn(drawn.asked?.texts ?? [])).toHaveLength(1);
    expect(drawn.asked).toMatchObject({ start: 18 * LARGEST, room: headingRoom(402, 20) });
  });

  it('steps its count down with it where the two are wider than the bar', () => {
    drawn.fontScale = LARGEST;
    drawn.fits = 0.5;
    draw(heading);
    const [word, count] = drawn.plain.slice(-2);

    expect(word).toMatchObject({ size: 9 * LARGEST, allowFontScaling: false });
    expect(count).toMatchObject({ size: 8 * LARGEST, allowFontScaling: false });
  });

  it('is left to the text size where it fits', () => {
    draw(heading);

    expect(drawn.plain.slice(-2).map((props) => [props.size, 'allowFontScaling' in props])).toEqual(
      [
        [18, false],
        [16, false],
      ],
    );
  });
});

describe('a heading on the phone with its count', () => {
  it('keeps its word whole and its dot with the count, out of sight where the count takes the next line', () => {
    drawn.fontScale = LARGEST;
    draw(<CountedWords word="Sin respuesta" count="214" />);

    expect(drawn.whole).toMatchObject({ children: 'Sin respuesta', size: 20 });
    expect(drawn.plain.map(({ children }) => children)).toEqual(['·', '214']);
  });
});
