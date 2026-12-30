// @vitest-environment jsdom
import { type ReactNode, type Ref, act, createContext, useEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { OfflineBandBox, useBrokenAtDot } from './OfflineBandBox.tsx';
import { isPressedRow } from './pressedRow.tsx';

interface Box {
  onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
  accessibilityLabel?: string;
  accessible?: boolean;
  onPress?: () => void;
  testID?: string;
  children?: ReactNode;
}

const LINE = vi.hoisted(() => 30);
const drawn = vi.hoisted(() => ({ wide: 353, scale: 1, laysOut: () => undefined as void }));

vi.mock('react-native', () => ({
  Pressable: ({ children, onPress, testID, ref }: Box & { ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, onLayout, accessible, accessibilityLabel }: Box) => {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
      const height = (box.current?.querySelectorAll('p').length ?? 0) * LINE;
      onLayout?.({ nativeEvent: { layout: { width: drawn.wide, height } } });
    }, [onLayout]);

    return (
      <div ref={box} aria-label={accessible ? accessibilityLabel : undefined}>
        {children}
      </div>
    );
  },
  useWindowDimensions: () => ({ fontScale: drawn.scale }),
}));
vi.mock('../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../components/Title.tsx', () => ({
  MeasuredWords: ({
    words,
    size,
    onWidth,
  }: {
    words: readonly string[];
    size: number;
    onWidth: (word: string, width: number) => void;
  }) => {
    const told = useRef<Record<string, number>>({});
    useEffect(() => {
      drawn.laysOut = () => {
        for (const word of words) {
          const width = word.length * size * drawn.scale * 0.52;
          if (told.current[word] === width) continue;
          told.current[word] = width;
          onWidth(word, width);
        }
      };
      drawn.laysOut();
    });

    return null;
  },
}));
vi.mock('./overviewStages/StageMarks.tsx', () => ({
  Grown: createContext(1),
  Words: ({ children }: Box) => <p>{children}</p>,
}));
vi.mock('./overviewStages/overviewStagesTokens.ts', () => ({ JEWELS: { topaz: ['#000'] } }));
vi.mock('./WholeLine.tsx', () => ({ WholeLine: ({ children }: Box) => <p>{children}</p> }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  root = createRoot(host);
  Object.assign(drawn, { wide: 353, scale: 1 });
});
afterEach(() => act(() => root.unmount()));

const lines = () =>
  [...host.querySelectorAll('p')].map((p) => p.textContent.replaceAll('\u00a0', ' '));

function band(
  words: string,
  retry: string,
  onRetry = () => undefined,
  onFitted: (tall: number) => void = () => undefined,
) {
  act(() =>
    root.render(
      <OfflineBandBox
        {...{ words, retry, onRetry, onFitted }}
        start={14}
        end={6}
        pillPadding={14}
        least={44}
        style={null}
        testID="band"
      />,
    ),
  );
}

it('never cuts its words: one line, two, or the whole band with Try again under them', () => {
  band('Offline · as of 09:36', 'Try again');
  expect(lines()).toEqual(['Offline · as of 09:36', 'Try again']);

  band('Sin conexión · actualizado: 09:36', 'Reintentar');
  expect(lines()).toEqual(['Sin conexión', '· actualizado: 09:36', 'Reintentar']);

  drawn.scale = 3.571;
  band('Sin conexión · actualizado: 09:36', 'Reintentar');
  expect(lines()).toEqual(['Sin', 'conexión', '· actualizado: 09:36', 'Reintentar']);
});

it('is measured at another text size, though the phone laid its words out before the page knew of it', () => {
  band('Sin conexión · actualizado: 09:36', 'Reintentar');
  drawn.scale = 3.571;
  act(() => drawn.laysOut());
  band('Sin conexión · actualizado: 09:36', 'Reintentar');

  expect(lines()).toEqual(['Sin', 'conexión', '· actualizado: 09:36', 'Reintentar']);
});

it('says its words once, whole, apart from Try again, which works wherever it stands', () => {
  const tried = vi.fn();
  for (const scale of [1, 1.786, 3.571]) {
    drawn.scale = scale;
    band('Hors ligne · mis à jour à 09:36', 'Réessayer', tried);
    const said = [...host.querySelectorAll('[aria-label]')];

    expect(said.map((one) => one.getAttribute('aria-label'))).toEqual([
      'Hors ligne · mis à jour à 09:36',
    ]);
    const button = host.querySelector<HTMLElement>('[data-testid="band.retry"]');
    expect(said[0]?.contains(button)).toBe(false);
    expect(button != null && isPressedRow(button)).toBe(true);
    act(() => button?.click());
  }

  expect(tried).toHaveBeenCalledTimes(3);
});

it('says how tall it is only once its words are fitted', () => {
  const fitted = vi.fn();
  drawn.scale = 3.571;
  band('Sin conexión · actualizado: 09:36', 'Reintentar', undefined, fitted);

  expect(lines()).toHaveLength(4);
  expect(new Set(fitted.mock.calls.map(([tall]) => tall))).toEqual(new Set([4 * LINE]));
});

it('breaks a line of its own before the dot only where it needs two, and says once it has', () => {
  const words = 'Sem ligação · atualizado: 09:36';
  const said: [fitted: boolean, lines: number][] = [];
  function Line() {
    const { fitted, drawn: line } = useBrokenAtDot({ words });
    useEffect(() => void said.push([fitted, lines().length]));

    return line;
  }
  act(() => root.render(<Line />));
  expect(lines()).toEqual([words]);

  drawn.scale = 2;
  act(() => drawn.laysOut());
  act(() => root.render(<Line />));
  expect(lines()).toEqual(['Sem ligação', '· atualizado: 09:36']);
  expect(said).toContainEqual([false, 1]);
  expect(new Set(said.filter(([fitted]) => fitted).map(([, tall]) => tall))).toEqual(
    new Set([1, 2]),
  );
});
