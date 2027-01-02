// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  Platform,
  Pressable,
  TextInput,
  View,
  device,
  scrollTo,
  settle,
} from '../laidOutForTests.tsx';
import { on } from '../serviceForTests.tsx';
import { GrowsUp, KEPT_GAP, KeptCard, NextList, StaysAtTop } from './NextList.tsx';

const parts = vi.hoisted(() => () => import('../serviceForTests.tsx'));
vi.mock('react-native', () => import('../laidOutForTests.tsx'));
vi.mock('../../components/settingsShell.ts', async () => (await parts()).settingsShell);
const brought = vi.hoisted(() => vi.fn());
vi.mock('../../components/intoView.ts', () => ({ bringIntoView: brought }));
vi.mock('../../components/Screen.tsx', async () => (await parts()).screen);
vi.mock('../../components/screenReaderFocus.ts', async () => (await parts()).screenReaderFocus);

let host: HTMLElement;
let root: Root;

const draw = (as: string, tall: number, of = 'the table') => {
  act(() =>
    root.render(
      <View style={{ height: device.height }}>
        <NextList foot={0} from={200} style={{ height: device.height }} testID="list">
          <GrowsUp as={as} of={of}>
            <View style={{ height: tall }} />
          </GrowsUp>
          <View style={{ height: 2000 }} testID="rows" />
        </NextList>
      </View>,
    ),
  );
  settle((told) => act(told));
};
const there = (id: string) => {
  const node = host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (node == null) throw new Error(`${id} is not there`);

  return node;
};
const down = (to: number) => {
  scrollTo(there('list'), to);
  settle((told) => act(told));
};
const rows = () => host.querySelector('[data-testid="rows"]')?.getBoundingClientRect().top;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('leaves the rows where they are as the lines over them grow, and as they shrink again', () => {
  draw('going', 60);
  const before = rows();
  draw('paused', 96);
  expect(rows()).toBe(before);
  draw('going', 60);
  expect(rows()).toBe(before);
});

it('stays where it is when other lines take their place', () => {
  draw('going', 60);
  const before = rows() ?? 0;
  draw('paused', 96, 'the next table');
  expect(rows()).toBe(before + 36);
});

it.each([
  ['stays at the edge', 120, KEPT_GAP],
  ['scrolls away where it would take over half the list', 500, -400],
])('has a notice that %s', (_, tall, top) => {
  act(() =>
    root.render(
      <NextList foot={0} style={{ height: device.height }} testID="list">
        <StaysAtTop testID="stays">
          <View style={{ height: tall }} testID="notice" />
        </StaysAtTop>
        <View style={{ height: 2000 }} />
      </NextList>,
    ),
  );
  settle((told) => act(told));
  down(400);

  expect(host.querySelector('[data-testid="notice"]')?.getBoundingClientRect().top).toBeCloseTo(
    top,
  );
});

it('has a card’s lines and buttons stop under a notice that stays', () => {
  const [notice, head] = [120, 60];
  act(() =>
    root.render(
      <NextList foot={0} style={{ height: device.height }} testID="list">
        <StaysAtTop testID="stays">
          <View style={{ height: notice }} />
        </StaysAtTop>
        <KeptCard
          head={<View style={{ height: head }} />}
          decisions={<View style={{ height: 48 }} />}
          testID="card"
        >
          <View style={{ height: 200 }} />
        </KeptCard>
        <View style={{ height: 2000 }} />
      </NextList>,
    ),
  );
  settle((told) => act(told));
  down(150);
  expect(there('card.lines').getBoundingClientRect().top).toBeCloseTo(notice + 2 * KEPT_GAP);
  expect(there('card.decisions').getAttribute('aria-hidden')).toBe('false');
  down(250);
  expect(there('card.decisions').getAttribute('aria-hidden')).toBe('true');
});

it('knows where a card is once something over it has grown', () => {
  const drawUnder = (over: number) => {
    act(() =>
      root.render(
        <NextList foot={0} style={{ height: device.height }} testID="list">
          <View style={{ height: over }} />
          <View>
            <KeptCard
              head={<View style={{ height: 60 }} />}
              decisions={<View style={{ height: 48 }} />}
              testID="card"
            >
              <View style={{ height: 200 }} />
            </KeptCard>
          </View>
          <View style={{ height: 2000 }} />
        </NextList>,
      ),
    );
    settle((told) => act(told));
  };
  const takes = () => there('card.decisions').dataset.pointers;
  drawUnder(0);
  const whole = device.height - there('card.decisions').getBoundingClientRect().bottom;
  drawUnder(whole);
  expect(takes()).toBe('auto');
  drawUnder(whole + 20);
  expect(takes()).toBe('none');
  down(20);
  expect(takes()).toBe('auto');
  down(whole + 20 + 100);
  expect(there('card.lines').getBoundingClientRect().top).toBeCloseTo(KEPT_GAP);
});

it('takes no browser’s word that a screen reader is on', () => {
  on.reader = true;
  Platform.OS = 'web';
  act(() =>
    root.render(
      <NextList foot={0} style={{ height: device.height }} testID="list">
        <View style={{ height: device.height }} />
        <KeptCard head={<View />} decisions={<View style={{ height: 48 }} />} testID="card">
          <View />
        </KeptCard>
      </NextList>,
    ),
  );
  settle((told) => act(told));
  const takes = there('card.decisions').dataset.pointers;
  on.reader = false;
  Platform.OS = 'ios';

  expect(takes).toBe('none');
});

const drawButton = () => {
  act(() =>
    root.render(
      <NextList foot={64} testID="list">
        <Pressable testID="button" />
      </NextList>,
    ),
  );

  return there('button');
};

it.each(['phone', 'portrait', 'landscape'] as const)(
  'goes to its top from the system’s bar on a phone alone: %s',
  (layout) => {
    on.layout = layout;
    drawButton();
    on.layout = 'phone';

    expect(there('list').dataset.toTop).toBe(`${layout === 'phone'}`);
  },
);

describe('what a keyboard reaches', () => {
  afterEach(() => {
    Platform.OS = 'ios';
    brought.mockClear();
  });

  it('is brought clear of the foot on Android', () => {
    Platform.OS = 'android';
    const button = drawButton();
    act(() => button.focus());

    expect(brought.mock.calls.map(([sight, node]) => [sight.bottomInset, node])).toEqual([
      [64, button],
    ]);
  });

  it.each([
    ['on iOS, which does so itself', 'ios', false],
    ['a field, which has the keys to stay over', 'android', true],
  ])('is left alone %s', (_, OS, isField) => {
    Platform.OS = OS;
    const button = drawButton();
    const field = vi.spyOn(TextInput.State, 'currentlyFocusedInput');
    field.mockReturnValue(isField ? button : null);
    act(() => button.focus());
    field.mockRestore();

    expect(brought).not.toHaveBeenCalled();
  });
});
