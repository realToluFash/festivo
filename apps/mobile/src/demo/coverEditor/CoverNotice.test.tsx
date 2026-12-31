// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DescribeField, Notice, PillButton, SwitchRow } from './CoverEditorKit.tsx';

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

const drawn = vi.hoisted(() => ({
  size: 0,
  room: Infinity,
  beside: null as number | null,
  sizes: {} as Record<string, number>,
}));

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
        onLayout?.({ nativeEvent: { layout: { width: drawn.beside ?? ROOM } } });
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
      if (rest.lineAsDrawn && typeof children === 'string') drawn.sizes[children] = at;
      const natural = typeof children === 'string' ? children.length * at * LETTER : null;
      const width = natural != null && rest.lineAsDrawn ? Math.min(natural, drawn.room) : natural;
      const told = useRef<number | null>(null);
      useLayoutEffect(() => {
        if (width == null || told.current === width) return;
        told.current = width;
        rest.onLayout?.({ nativeEvent: { layout: { width } } });
      });

      return <div aria-label={rest.accessibilityLabel}>{children}</div>;
    },
  };
});
vi.mock('../../layout/useLayout.ts', () => ({ useWindowFrame: () => ({ width: 375 }) }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: () => null,
  Words: ({
    children,
    accessibilityLabel,
  }: {
    children: ReactNode;
    accessibilityLabel?: string;
  }) => <i aria-label={accessibilityLabel}>{children}</i>,
  useStacked: () => true,
  useTextScale: () => SCALE,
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
  drawn.room = Infinity;
  drawn.beside = null;
  drawn.sizes = {};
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

const wholeAt = (words: string, size: number, room: number) => {
  const drawnAt = drawn.sizes[words] ?? NaN;
  const longest = Math.max(...words.split(' ').map((word) => word.length));

  expect(drawnAt).toBeGreaterThanOrEqual(size);
  expect(longest * drawnAt * LETTER).toBeLessThanOrEqual(room);
};

it('steps a switch’s words down beside it until the longest fits whole', () => {
  const label = 'Los invitados pueden abrir la imagen completa';
  const help = 'Cualquiera con el enlace puede verla y compartirla';
  drawn.beside = 220;
  act(() =>
    root.render(
      <SwitchRow {...{ label, help }} on onChange={() => undefined} testID="guestsCanOpen" />,
    ),
  );

  wholeAt(label, 17, 220);
  wholeAt(help, 13, 220);
});

it('keeps the words over and under the description whole', () => {
  const label = 'Descreva-a detalhadamente';
  const help = 'Se a deixar em branco, indicaremos que está personalizadamente recortada';
  drawn.beside = 280;
  act(() =>
    root.render(
      <DescribeField
        {...{ label, help }}
        value=""
        counter="0"
        onChange={() => undefined}
        testID="describe"
      />,
    ),
  );

  wholeAt(label, 15, 280);
  wholeAt(help, 13, 280);
});

it.each([
  ['plain', {}],
  ['whole', { whole: true }],
  ['led by its mark', { leads: true }],
] as const)('says a notice as it is written where its breaks are held: %s', (_form, form) => {
  act(() =>
    root.render(
      <Notice kind="heed" words={'e-\u2060mails'} says="e-mails" {...form} testID="notice" />,
    ),
  );

  expect(host.textContent).toContain('e-\u2060mails');
  expect(host.querySelector('[aria-label]')?.ariaLabel).toBe('e-mails');
});
