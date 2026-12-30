// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Grown } from './StageMarks.tsx';
import { StageToast } from './StageToast.tsx';

const SCALE = 3.12;
const ROOM = 284;
const LETTER = 0.56;
const SIZE = 15;

type Layout = (event: { nativeEvent: { layout: { width: number } } }) => void;
interface TextProps {
  children: ReactNode;
  size: number;
  maxFontSizeMultiplier?: number;
  lineAsDrawn?: boolean;
  onLayout?: Layout;
}

const drawn = vi.hoisted(() => ({ size: 0, first: 0, plain: '' }));

vi.mock('react-native', async () => {
  const { useLayoutEffect, useRef } = await import('react');
  const View = ({ children, onLayout, ...rest }: Record<string, unknown>) => {
    const told = useRef(false);
    useLayoutEffect(() => {
      if (told.current) return;
      told.current = true;
      (onLayout as Layout | undefined)?.({ nativeEvent: { layout: { width: ROOM } } });
    });

    return <div aria-label={rest.accessibilityLabel as string}>{children as ReactNode}</div>;
  };

  return {
    AccessibilityInfo: { isScreenReaderEnabled: () => new Promise(() => undefined) },
    Animated: {
      Value: class {
        setValue() {}
      },
      View,
      parallel: () => ({ start: () => undefined, stop: () => undefined }),
    },
    PixelRatio: { get: () => 2 },
    Platform: { OS: 'ios' },
    Pressable: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    StyleSheet: { create: (styles: unknown) => styles },
    View,
    useWindowDimensions: () => ({ width: 375, height: 667, fontScale: SCALE }),
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../motion.ts', () => ({ glide: () => null }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext, useLayoutEffect, useRef } = await import('react');

  return {
    TitleCap: createContext(null),
    Text: ({ children, size, maxFontSizeMultiplier = 1, ...rest }: TextProps) => {
      const at = size * maxFontSizeMultiplier;
      if (rest.lineAsDrawn) drawn.size = at;
      const width = typeof children === 'string' ? children.length * at * LETTER : null;
      const told = useRef<number | null>(null);
      useLayoutEffect(() => {
        if (width == null || told.current === width) return;
        told.current = width;
        rest.onLayout?.({ nativeEvent: { layout: { width } } });
      });

      return <span>{children}</span>;
    },
  };
});
vi.mock('../../layout/useLayout.ts', () => ({ useWindowFrame: () => ({ width: 375 }) }));
vi.mock('./StageMarks.tsx', async () => ({
  AtFirstLine: ({ words }: { words: number }) => {
    drawn.first = words * SCALE;

    return null;
  },
  Grown: (await import('react')).createContext(1),
  JewelDisc: () => null,
  Words: ({ children }: { children: string }) => {
    drawn.plain = children;

    return null;
  },
  useStacked: () => true,
  useTextScale: () => SCALE,
}));

let root: Root;
let page: HTMLElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  page = document.createElement('div');
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  drawn.size = 0;
  drawn.plain = '';
});

const toast = (words: string, { heard, grown = 1 }: { heard?: string; grown?: number } = {}) =>
  act(() =>
    root.render(
      <Grown.Provider value={grown}>
        <StageToast
          words={words}
          {...(heard != null && { heard })}
          good
          onUndo={null}
          onClose={() => undefined}
          onHeight={() => undefined}
          bottom={0}
          wide={false}
        />
      </Grown.Provider>,
    ),
  );

it('steps its words down until the longest fits whole, with its mark still in their first line', () => {
  toast('Modifications enregistrées');

  expect(drawn.size).toBeLessThan(SIZE * SCALE);
  expect(drawn.size).toBeGreaterThan(SIZE);
  expect('Modifications'.length * drawn.size * LETTER).toBeLessThanOrEqual(ROOM);
  expect(drawn.first).toBeCloseTo(drawn.size);
});

it('keeps them at the host’s text size where every word fits', () => {
  toast('Changes saved');

  expect(drawn.size).toBeCloseTo(SIZE * SCALE);
  expect(drawn.first).toBeCloseTo(SIZE * SCALE);
});

it('is read by the words it is given to be heard', () => {
  toast('Live', { heard: 'The event is live' });

  expect(page.querySelectorAll('[aria-label="The event is live"]')).toHaveLength(1);
});

it('leaves a page drawn larger than the device to that page’s own words', () => {
  toast('Changes saved', { grown: 2 });

  expect(drawn.plain).toBe('Changes saved');
  expect(drawn.size).toBe(0);
});
