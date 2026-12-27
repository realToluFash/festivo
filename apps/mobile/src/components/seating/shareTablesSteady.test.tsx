// @vitest-environment jsdom
import { act, type ReactNode, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SHARING_KNOWN, type ShareStanding } from '../../kit/tableSharing.ts';
import { type SharePlace, ShareTablesCard } from './ShareTables.tsx';

interface Drawn {
  style?: unknown;
  children?: ReactNode;
  testID?: string;
  onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
}

const native = vi.hoisted(() => ({
  card: 700,
  fontScale: 1,
  faceHeight: 20,
  styles: {} as Record<string, Record<string, unknown>>,
}));

const CHAR = 8;

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('react-native', () => {
  const flat = (style: unknown): Record<string, unknown> =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map(flat))
      : ((style || {}) as Record<string, unknown>);
  const useLaid = (props: Drawn, width: number, height: number) =>
    useLayoutEffect(() => {
      props.onLayout?.({ nativeEvent: { layout: { width, height } } });
    });

  return {
    Platform: { OS: 'android' },
    StyleSheet: { create: (styles: unknown) => styles, flatten: flat },
    useWindowDimensions: () => ({ fontScale: native.fontScale, width: 800, height: 1200 }),
    View: function View(props: Drawn) {
      const card = props.testID === 'seating.share';
      if (props.testID != null) native.styles[props.testID] = flat(props.style);
      useLaid(props, card ? native.card : 0, native.faceHeight);
      return <div data-testid={props.testID}>{props.children}</div>;
    },
    Pressable: function Pressable(
      props: Omit<Drawn, 'style'> & { style: (state: { pressed: boolean }) => unknown },
    ) {
      const style = flat(props.style({ pressed: false }));
      if (props.testID != null) native.styles[props.testID] = style;
      useLaid(props, typeof style.width === 'number' ? style.width : 150, 44);
      return <button data-testid={props.testID}>{props.children}</button>;
    },
  };
});
vi.mock('../Text.tsx', async () => {
  const { createContext } = await import('react');
  return {
    TitleCap: createContext(null),
    Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  };
});
vi.mock('../Title.tsx', () => ({
  MeasuredWords: function MeasuredWords({
    words,
    onWidth,
  }: {
    words: readonly string[];
    onWidth: (word: string, width: number) => void;
  }) {
    useLayoutEffect(() => {
      for (const word of words) onWidth(word, word.length * CHAR);
    });
    return null;
  },
}));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../Initials.tsx', () => ({}));
vi.mock('../ReadOut.tsx', () => ({
  ReadOut: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useReadOut: () => undefined,
  useTurningWords: () => undefined,
}));
vi.mock('../Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => undefined }));
vi.mock('../StatusMark.tsx', () => ({ ShapeMark: () => null }));
vi.mock('../Summary.tsx', () => ({ Ask: () => null }));
vi.mock('../SummaryRows.tsx', () => ({ TurningMark: () => <i data-testid="turning" /> }));
vi.mock('./SeatingSheets.tsx', () => ({ OfflineNote: () => null }));
vi.mock('../../layout/useLayout.ts', () => ({}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(native, { card: 700, fontScale: 1, faceHeight: 20, styles: {} });
  root = createRoot(document.body.appendChild(document.createElement('div')));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function draw(stage: ShareStanding['stage'], place: SharePlace) {
  const noop = () => undefined;
  act(() =>
    root.render(
      <ShareTablesCard
        standing={{ ...SHARING_KNOWN, stage }}
        sharedOn={null}
        by={null}
        today="2026-12-27"
        unseated={0}
        readOnly={false}
        offline={false}
        place={place}
        arriving={false}
        onArrived={noop}
        setAction={noop}
        onAsk={noop}
        onCheck={noop}
      />,
    ),
  );
  const check = native.styles['seating.share.check'];

  return {
    beside: native.styles['seating.share']?.flexDirection === 'row',
    width: check?.width,
    minHeight: check?.minHeight,
  };
}

it.each<[string, number, boolean]>([
  ['beside', 700, true],
  ['below', 500, false],
])('keeps the actions %s the words, at one size, while the check is out', (_, card, beside) => {
  native.card = card;
  const before = draw('unsure', 'upright');
  const during = draw('checking', 'upright');

  expect(document.querySelector('[data-testid="turning"]')).not.toBeNull();
  expect(before.beside).toBe(beside);
  expect(before.width).toBeGreaterThan('seating.share.checking'.length * CHAR);
  expect(during).toEqual(before);
});

it('holds the taller label’s height on a phone, whose button fills the card', () => {
  native.faceHeight = 60;
  const before = draw('unsure', 'phone');

  expect(before.width).toBeUndefined();
  expect(before.minHeight).toBeGreaterThan(60);
  expect(draw('checking', 'phone')).toEqual(before);
});

it('lets the measured room alone decide at the accessibility text sizes while unconfirmed', () => {
  native.fontScale = 3;
  native.card = 500;
  expect(draw('unsure', 'upright').beside).toBe(false);

  native.card = 5000;
  expect(draw('unsure', 'upright').beside).toBe(true);
  expect(draw('known', 'upright').beside).toBe(false);
});

it('leaves a confirmed state beside its action where the unconfirmed title would not fit', () => {
  native.card = 500;

  expect(draw('known', 'upright').beside).toBe(true);
});
