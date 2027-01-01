// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GrowsUp, NextList } from './NextList.tsx';

const sentTo = vi.hoisted(() => vi.fn());

/** As Animated's on a device: the list is out of reach while what is in it is being drawn, even by a handle that was kept. */
function ScrollView({ ref, children }: { ref?: Ref<object>; children?: ReactNode }) {
  const there = useRef(false);
  useImperativeHandle(ref, () => ({
    getNativeScrollRef: () => (there.current ? {} : null),
    scrollTo: ({ y }: { y: number }) => {
      if (there.current) sentTo(y);
    },
  }));
  useLayoutEffect(() => {
    there.current = true;

    return () => {
      there.current = false;
    };
  });

  return <div>{children}</div>;
}

vi.mock('react-native', () => ({
  Animated: {
    Value: vi.fn(),
    event: () => () => undefined,
    ScrollView: (props: object) => <ScrollView {...props} />,
  },
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ ref, children }: { ref?: Ref<HTMLDivElement>; children?: ReactNode }) => (
    <div ref={ref}>{children}</div>
  ),
}));
vi.mock('../../components/intoView.ts', () => ({ bringIntoView: vi.fn() }));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => false }));
vi.mock('../overviewStages/overviewStagesTokens.ts', () => ({ BOARD: {} }));

const SCROLLED = 200;
let host: HTMLElement;
let root: Root;

const draw = (as: string, tall: number, of = 'the table') =>
  act(() =>
    root.render(
      <NextList foot={0} from={SCROLLED} testID="list">
        <GrowsUp as={as} of={of}>
          <p data-tall={tall} />
        </GrowsUp>
      </NextList>,
    ),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const tall = this.querySelector<HTMLElement>('[data-tall]')?.dataset.tall ?? 0;

    return { height: Number(tall) } as DOMRect;
  });
  sentTo.mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('goes down with lines that grow over what is being used, and up again with them', () => {
  draw('going', 60);
  expect(sentTo).not.toHaveBeenCalled();
  draw('paused', 96);
  expect(sentTo.mock.calls).toEqual([[SCROLLED + 36]]);
  draw('going', 60);
  expect(sentTo).toHaveBeenLastCalledWith(SCROLLED - 36);
});

it('stays where it is when other lines take their place', () => {
  draw('going', 60);
  draw('paused', 96, 'the next table');
  expect(sentTo).not.toHaveBeenCalled();
});
