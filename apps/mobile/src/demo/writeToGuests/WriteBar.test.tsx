// @vitest-environment jsdom
import { type CSSProperties, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Facts } from './WriteFacts.tsx';
import { SheetBar } from './WriteParts.tsx';

type Told = (event: { nativeEvent: { layout: { y: number; width: number } } }) => void;
const laid = vi.hoisted(() => ({ out: [] as Told[] }));
const { Drawn } = vi.hoisted(() => ({
  Drawn: ({
    children,
    testID,
    onLayout,
    style,
    accessibilityElementsHidden,
  }: {
    children?: ReactNode;
    testID?: string;
    onLayout?: Told;
    style?: unknown;
    accessibilityElementsHidden?: boolean;
  }) => {
    if (onLayout != null) laid.out.push(onLayout);
    const styles = [style].flat(Infinity).filter(Boolean) as CSSProperties[];

    return (
      <div
        data-testid={testID}
        aria-hidden={accessibilityElementsHidden}
        style={{ opacity: Object.assign({}, ...styles).opacity }}
      >
        {children}
      </div>
    );
  },
}));

vi.mock('react-native', () => ({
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
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  Hairline: () => null,
  Mark: () => null,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useTextScale: () => 1,
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  laid.out = [];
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
