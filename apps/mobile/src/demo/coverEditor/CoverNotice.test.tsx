// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Notice, PillButton } from './CoverEditorKit.tsx';

const SCALE = 3.12;
const ROOM = 303;
const LETTER = 0.56;
const IN_PILL = 236;

type Layout = (event: { nativeEvent: { layout: { width: number } } }) => void;
interface TextProps {
  children: ReactNode;
  size: number;
  maxFontSizeMultiplier?: number;
  accessibilityLabel?: string;
  lineAsDrawn?: boolean;
  onLayout?: Layout;
}

const drawn = vi.hoisted(() => ({ size: 0, room: Infinity }));

vi.mock('react-native', async () => {
  const { useLayoutEffect, useRef } = await import('react');

  return {
    PixelRatio: { get: () => 2 },
    Platform: { OS: 'ios' },
    Pressable: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    StyleSheet: { create: (styles: unknown) => styles },
    Switch: () => null,
    View: ({ children, onLayout }: { children?: ReactNode; onLayout?: Layout }) => {
      const told = useRef(false);
      useLayoutEffect(() => {
        if (told.current) return;
        told.current = true;
        onLayout?.({ nativeEvent: { layout: { width: ROOM } } });
      });

      return <div>{children}</div>;
    },
    useWindowDimensions: () => ({ width: 375, height: 667, fontScale: SCALE }),
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../../components/Field.tsx', () => ({ TextField: () => null }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', () => ({
  useFocusOnAnswer: () => ({ shown: null, read: null }),
}));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext, useLayoutEffect, useRef } = await import('react');

  return {
    TitleCap: createContext(null),
    Text: ({ children, size, maxFontSizeMultiplier = 1, ...rest }: TextProps) => {
      const at = size * maxFontSizeMultiplier;
      if (rest.accessibilityLabel != null || rest.lineAsDrawn) drawn.size = at;
      const natural = typeof children === 'string' ? children.length * at * LETTER : null;
      const width = natural != null && rest.lineAsDrawn ? Math.min(natural, drawn.room) : natural;
      const told = useRef<number | null>(null);
      useLayoutEffect(() => {
        if (width == null || told.current === width) return;
        told.current = width;
        rest.onLayout?.({ nativeEvent: { layout: { width } } });
      });

      return <div>{children}</div>;
    },
  };
});
vi.mock('../../layout/useLayout.ts', () => ({ useWindowFrame: () => ({ width: 375 }) }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: () => null,
  Words: () => null,
  useStacked: () => true,
  useTextScale: () => SCALE,
}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  drawn.room = Infinity;
});

const sizeOf = (words: string) => {
  act(() => root.render(<Notice kind="heed" words={words} leads testID="notice" />));

  return drawn.size;
};

it('steps the words under a leading mark down until the longest fits whole', () => {
  const size = sizeOf('Para seguir compartiendo la tarjeta entera');

  expect(size).toBeLessThan(15 * SCALE);
  expect(size).toBeGreaterThan(15);
  expect('compartiendo'.length * size * LETTER).toBeLessThanOrEqual(ROOM);
});

it('keeps them at the host’s text size where every word fits', () => {
  expect(sizeOf('Si guarda, no podrán abrirla')).toBeCloseTo(15 * SCALE);
});

const pillOf = (label: string, kind: 'primary' | 'secondary' = 'secondary') => {
  drawn.room = IN_PILL;
  drawn.size = 0;
  act(() =>
    root.render(<PillButton label={label} kind={kind} onPress={() => undefined} testID="pill" />),
  );

  return drawn.size;
};

it('steps a button’s words down until the longest fits whole', () => {
  for (const kind of ['primary', 'secondary'] as const) {
    const size = pillOf('Remover fotografia', kind);

    expect(size).toBeLessThan(15 * SCALE);
    expect(size).toBeGreaterThan(16);
    expect('fotografia'.length * size * LETTER).toBeLessThanOrEqual(IN_PILL);
  }
});

it('keeps a button’s words at the host’s text size where every word fits', () => {
  expect(pillOf('Quitar la foto')).toBeCloseTo(15 * SCALE);
});
