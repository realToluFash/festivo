// @vitest-environment jsdom
import { type CSSProperties, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Facts } from './WriteFacts.tsx';
import { BarPill, SheetBar, WideButton, pressRound } from './WriteParts.tsx';

type Told = (event: { nativeEvent: { layout: { y: number; width: number } } }) => void;
type Lines = (event: { nativeEvent: { lines: readonly string[] } }) => void;
const laid = vi.hoisted(() => ({
  out: [] as Told[],
  stacked: false,
  title: null as Lines | null,
  scale: 1,
}));
const { Drawn } = vi.hoisted(() => ({
  Drawn: ({
    children,
    testID,
    onLayout,
    onTextLayout,
    style,
    accessibilityElementsHidden,
    accessibilityLabel,
    ...rest
  }: {
    children?: ReactNode;
    testID?: string;
    onLayout?: Told;
    onTextLayout?: Lines;
    style?: unknown;
    accessibilityElementsHidden?: boolean;
    accessibilityLabel?: string;
    nativeID?: string;
    pointerEvents?: string;
    experimental_accessibilityOrder?: readonly string[];
  }) => {
    if (onLayout != null) laid.out.push(onLayout);
    if (onTextLayout != null) laid.title = onTextLayout;
    const styles = [typeof style === 'function' ? style({ pressed: false }) : style]
      .flat(Infinity)
      .filter(Boolean) as (CSSProperties & { paddingVertical?: number; marginVertical?: number })[];
    const { opacity, minHeight, minWidth, paddingVertical, marginVertical } = Object.assign(
      {},
      ...styles,
    );

    return (
      <div
        data-testid={testID}
        aria-hidden={accessibilityElementsHidden}
        aria-label={accessibilityLabel}
        data-id={rest.nativeID}
        data-touch={rest.pointerEvents}
        data-order={rest.experimental_accessibilityOrder?.join(' ')}
        data-least={minWidth}
        data-room={[minHeight, paddingVertical, marginVertical].join(' ')}
        style={{ opacity }}
      >
        {children}
      </div>
    );
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Pressable: Drawn,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: Drawn,
}));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Text.tsx', () => ({ Text: Drawn }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  jewelled: () => ({}),
}));
vi.mock('../../components/Measured.tsx', () => ({
  Measured: ({ children }: { children: ReactNode }) => <aside>{children}</aside>,
}));
vi.mock('../SteadyWords.tsx', () => ({ SteadyWords: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  Hairline: () => null,
  Mark: () => null,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => laid.stacked,
  useTextScale: () => laid.scale,
}));
vi.mock('../WholeLine.tsx', () => ({
  WholeLine: ({ children }: { children: string }) => <q>{children}</q>,
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(laid, { out: [], stacked: false, scale: 1 });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('keeps the line under a bar’s title from the screen reader, which has it in To', () => {
  act(() =>
    root.render(
      <SheetBar
        title="New message"
        under={<p data-testid="who">To Coming</p>}
        back="Close"
        onBack={() => undefined}
        stacked={false}
        gutter={20}
        testID="bar"
      />,
    ),
  );

  expect(host.querySelector('[aria-hidden="true"] [data-testid="who"]')).not.toBeNull();
  expect(host.querySelector('[aria-hidden="true"]')?.textContent).toBe('To Coming');
});

it('leaves out the dot where the second fact goes to a line of its own', () => {
  act(() => root.render(<Facts facts={['To Coming', '64 guests']} size={13} />));
  const dot = () =>
    [...host.querySelectorAll<HTMLElement>('div')].find((one) => one.textContent === '·')?.style
      .opacity;
  const lineAt = (y: number) =>
    act(() => laid.out.at(-1)?.({ nativeEvent: { layout: { y, width: 90 } } }));
  expect(dot()).toBe('');
  lineAt(17);
  expect(dot()).toBe('0');
  lineAt(0);

  expect(dot()).toBe('');
});

it('draws every fact, and leaves out the dot of each that starts a line', () => {
  act(() =>
    root.render(<Facts facts={['To Coming', '64 guests', 'as of 09:36']} size={13} centred />),
  );
  const dots = () =>
    [...host.querySelectorAll<HTMLElement>('div')]
      .filter((one) => one.textContent === '·')
      .map((one) => (one.style.opacity === '0' ? 'gone' : 'drawn'));
  const linesAt = (second: number, third: number) => {
    act(() => laid.out.at(-2)?.({ nativeEvent: { layout: { y: second, width: 60 } } }));
    act(() => laid.out.at(-1)?.({ nativeEvent: { layout: { y: third, width: 80 } } }));

    return dots();
  };
  expect(host.textContent).toBe('To Coming·64 guests·as of 09:36');

  expect(linesAt(0, 0)).toEqual(['drawn', 'drawn']);
  expect(linesAt(0, 17)).toEqual(['drawn', 'gone']);
  expect(linesAt(17, 17)).toEqual(['gone', 'drawn']);
  expect(linesAt(17, 34)).toEqual(['gone', 'gone']);
});

it('has the event over the title, out of the way of a press, and read after it', () => {
  const draw = (event: ReactNode) =>
    act(() =>
      root.render(
        <SheetBar
          title="New message"
          event={event}
          back="Close"
          onBack={() => undefined}
          end={<p>Send</p>}
          stacked={false}
          gutter={20}
          testID="bar"
        />,
      ),
    );
  draw(<p>The event</p>);
  const order = host.querySelector<HTMLElement>('[data-order]')?.dataset['order']?.split(' ');
  const read = (order ?? []).map(
    (id) => host.querySelector<HTMLElement>(`[data-id="${id}"]`)?.textContent,
  );

  expect(read).toEqual(['Close', 'New message', 'The event', 'Send']);
  expect(host.textContent).toBe('The eventNewmessageCloseNew messageSend');
  expect(host.querySelector<HTMLElement>('[data-touch="none"]')?.textContent).toBe('The event');
  draw(false);
  expect([host.querySelector('[data-order]'), host.querySelector('[data-touch]')]).toEqual([
    null,
    null,
  ]);
});

it('stands its title in the middle, then beside it, then under the sides, as its words need', () => {
  act(() =>
    root.render(
      <SheetBar
        title="Date limite"
        back="Annuler"
        onBack={() => undefined}
        end={<p>Enregistrement…</p>}
        stacked={false}
        gutter={20}
        testID="bar"
      />,
    ),
  );
  const lay = (...widths: number[]) =>
    widths.forEach((width, at) =>
      act(() => laid.out.at(at - widths.length)?.({ nativeEvent: { layout: { y: 0, width } } })),
    );
  const sides = () =>
    ['backs', 'ends'].map(
      (id) => host.querySelector<HTMLElement>(`[data-id="bar.${id}"]`)?.dataset['least'],
    );
  const beside = () => {
    const title = host.querySelector('[data-id="bar.titled"]');

    return title?.parentElement === host.querySelector('[data-id="bar.ends"]')?.parentElement;
  };
  lay(45, 373, 62, 154);
  expect([sides(), beside()]).toEqual([['154', '154'], true]);
  lay(45, 335, 62, 154);
  expect([sides(), beside()]).toEqual([[undefined, undefined], true]);
  lay(61, 335, 84, 183);
  expect([sides(), beside()]).toEqual([[undefined, undefined], false]);
  lay(45, 335, 62, 154);
  const takes = (...lines: string[]) => act(() => laid.title?.({ nativeEvent: { lines } }));
  takes('Date', 'limite');
  expect(beside()).toBe(true);
  takes('Date', 'lim', 'ite');

  expect(beside()).toBe(false);
});

it('keeps a side as wide as it has been at one text size, and measures it again at another', () => {
  const draw = (scale: number) => {
    laid.scale = scale;
    act(() =>
      root.render(
        <SheetBar
          title="Date limite"
          back="Annuler"
          onBack={() => undefined}
          end={<p>Enregistrer</p>}
          stacked={false}
          gutter={20}
          testID="bar"
        />,
      ),
    );
  };
  const lay = (...widths: number[]) =>
    widths.forEach((width, at) =>
      act(() => laid.out.at(at - widths.length)?.({ nativeEvent: { layout: { y: 0, width } } })),
    );
  const side = () => host.querySelector<HTMLElement>('[data-id="bar.ends"]')?.dataset['least'];
  const beside = () =>
    host.querySelector('[data-id="bar.titled"]')?.parentElement ===
    host.querySelector('[data-id="bar.ends"]')?.parentElement;
  draw(1);
  lay(45, 373, 62, 120);
  lay(45, 373, 62, 100);
  expect([side(), beside()]).toEqual(['120', true]);
  draw(2);
  lay(90, 373, 124, 240);
  expect(beside()).toBe(false);
  draw(1);
  lay(45, 373, 62, 100);

  expect([side(), beside()]).toEqual(['100', true]);
});

it('keeps 8 over and under a title that has the event above it, and none without one', () => {
  const room = (event?: string) => {
    act(() =>
      root.render(
        <SheetBar
          title="Reply by"
          event={event}
          back="Cancel"
          onBack={() => undefined}
          stacked={false}
          gutter={20}
          testID="bar"
        />,
      ),
    );

    return host
      .querySelector<HTMLElement>('[data-id="bar.titled"]')
      ?.dataset['room']?.split(' ')
      .at(-1);
  };

  expect([room('Ada & Tobi'), room()]).toEqual(['8', '']);
});

it('gives a bar’s 36 high pill 44 to press, and no more room in its row', () => {
  act(() => root.render(<BarPill label="Send" onPress={() => undefined} testID="send" />));
  const button = host.querySelector<HTMLElement>('[data-testid="send"]');
  const [, over = 0, given = 0] = (button?.dataset['room'] ?? '').split(' ').map(Number);
  const pill = Number(
    button?.querySelector<HTMLElement>('[data-room]')?.dataset['room']?.split(' ')[0],
  );

  expect([pill, pill + 2 * over, pill + 2 * over + 2 * given]).toEqual([36, 44, 36]);
  expect(pressRound(36, 'android')).toEqual({ paddingVertical: 6, marginVertical: -6 });
});

it('never breaks a wide button’s word at its hyphen, and says it as written', () => {
  const label = 'Envoyer par e-mail uniquement';
  act(() =>
    root.render(<WideButton label={label} kind="tint" onPress={() => undefined} testID="only" />),
  );
  const button = host.querySelector('[data-testid="only"]');

  expect(button?.textContent).toBe('Envoyer par e-\u2060mail uniquement');
  expect(button?.getAttribute('aria-label')).toBe(label);
});

it.each([
  [false, null],
  [true, 'Continuar a editar'],
])('steps a wide button’s words down whole from the first accessibility size: %s', (on, whole) => {
  laid.stacked = on;
  act(() =>
    root.render(
      <WideButton label="Continuar a editar" kind="main" onPress={() => undefined} testID="only" />,
    ),
  );

  expect(host.textContent).toBe('Continuar a editar');
  expect(host.querySelector('q')?.textContent ?? null).toBe(whole);
});

it('has what stands between Close and Send there only while all of it fits (WG-13)', () => {
  const draw = (middle: ReactNode) =>
    act(() =>
      root.render(
        <SheetBar
          title="New message"
          titled={false}
          middle={middle}
          back="Close"
          onBack={() => undefined}
          end={<p>Send</p>}
          stacked
          gutter={20}
          testID="bar"
        />,
      ),
    );
  const inBar = () => host.querySelector('[data-id="bar.backs"] + b') != null;
  const measured = (row: number, back: number, middle: number, end: number) => {
    laid.out = [];
    draw(<b>Offline</b>);
    const [ofMiddle, ofRow, ofBack, ofEnd] = laid.out;
    for (const [told, width] of [
      [ofMiddle, middle],
      [ofRow, row],
      [ofBack, back],
      [ofEnd, end],
    ] as const)
      act(() => told?.({ nativeEvent: { layout: { y: 0, width } } }));

    return inBar();
  };
  draw(<b>Offline</b>);
  expect(inBar()).toBe(false);

  expect(measured(590, 110, 192, 172)).toBe(true);
  expect(measured(490, 110, 192, 172)).toBe(true);
  expect(measured(489, 110, 192, 172)).toBe(false);
  expect(host.querySelector('aside')?.textContent).toBe('Offline');
  draw(undefined);
  expect(host.textContent).toBe('CloseSend');
});
