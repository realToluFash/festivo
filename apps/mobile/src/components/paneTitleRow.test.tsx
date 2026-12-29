// @vitest-environment jsdom
import { act, type ReactNode, type Ref, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PaneTitleRow } from './PaneTitleRow.tsx';

interface Drawn {
  ref?: Ref<HTMLDivElement>;
  children?: ReactNode;
  testID?: string;
  onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
}

const native = vi.hoisted(() => ({ late: false }));

const ROOM = 670;
const TITLE = 90;
const ASSISTANT = 184;

/** What a box holding only `beside` is laid out at. */
const widthIn = (box: Element) =>
  Number(box.querySelector('[data-width]')?.getAttribute('data-width') ?? 0);

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ fontScale: 1.5 }),
  View: function View({ ref, children, testID, onLayout }: Drawn) {
    useLayoutEffect(() => {
      if (native.late) return;
      const width = testID === 'row' ? ROOM : ASSISTANT;
      onLayout?.({ nativeEvent: { layout: { width } } });
    });
    return (
      <div ref={ref} data-testid={testID}>
        {children}
      </div>
    );
  },
}));
vi.mock('../layout/textSize.ts', () => ({ titleSize: (size: number) => size }));
vi.mock('../theme/tokens.ts', () => ({ tokens: { sizeHit: 44, spaceSm: 8 } }));
vi.mock('./BellButton.tsx', () => ({
  PaneBell: () => null,
  usePaneAssistant: () => ({ assistant: <i />, bell: <i /> }),
}));
vi.mock('./ReadOut.tsx', async () => {
  const { createContext } = await import('react');
  return { ReadsAloud: createContext(true) };
});
vi.mock('./Title.tsx', () => ({
  MeasuredWords: function MeasuredWords({
    onWidth,
  }: {
    onWidth: (word: string, width: number) => void;
  }) {
    useLayoutEffect(() => {
      onWidth('', TITLE);
    });
    return null;
  },
}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  native.late = false;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return { width: widthIn(this) } as DOMRect;
  });
  root = createRoot(document.body.appendChild(document.createElement('div')));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function under(besideWidth: number) {
  act(() =>
    root.render(
      <PaneTitleRow
        title={<b>Mesas</b>}
        words="Mesas"
        size={24}
        beside={<span data-width={besideWidth} />}
        gap={14}
        rowStyle={{}}
        testID="row"
      />,
    ),
  );

  return document.querySelector('[data-testid="row.under"]') != null;
}

it('moves what is beside the title under it before any late onLayout, when Offline takes its place', () => {
  expect(under(80)).toBe(false);

  native.late = true;
  expect(under(364)).toBe(true);
  expect(under(80)).toBe(false);
});
