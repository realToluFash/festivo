// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Holds, Part } from '../kitchenStation/HeldList.tsx';
import { ButtonRow, NamedCard } from '../kitchenStation/NamedCard.tsx';
import { Platform, Pressable, View, device, scrollTo } from '../laidOutForTests.tsx';
import { pageForTests } from '../serviceForTests.tsx';
import { KeptCard, NextList, StaysAtTop } from './NextList.tsx';

const parts = vi.hoisted(() => () => import('../serviceForTests.tsx'));
vi.mock('react-native', () => import('../laidOutForTests.tsx'));
vi.mock('react-native-svg', async () => (await parts()).svg);
vi.mock('../../components/settingsShell.ts', async () => (await parts()).settingsShell);
vi.mock('../../components/Screen.tsx', async () => (await parts()).screen);
vi.mock('../../components/screenReaderFocus.ts', async () => (await parts()).screenReaderFocus);
vi.mock('../../components/keyboardWatch.ts', () => ({ keyboardTopNow: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await parts()).stageMarks);

const FOOT = 64;
const { begin, draw, end, rest, there } = pageForTests();
const box = (id: string) => there(id).getBoundingClientRect();
const list = (children: ReactNode) =>
  draw(
    <NextList
      foot={FOOT}
      style={{ height: device.height }}
      content={{ paddingTop: 8 }}
      testID="list"
    >
      {children}
      <View style={{ height: 2000 }} />
    </NextList>,
    'phone',
  );
const reach = (id: string, from: number) => {
  scrollTo(there('list'), from);
  rest();
  act(() => void there(id).dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
  rest();
};
const button = (id: string) => <Pressable style={{ height: 48 }} testID={id} />;
const clearOfFoot = (id: string) =>
  expect(box(id).bottom).toBeLessThanOrEqual(box('list').bottom - FOOT);

beforeEach(begin);
afterEach(() => {
  end();
  Platform.OS = 'ios';
});

describe.each(['ios', 'android'])('a key going back up to buttons put away, %s', (OS) => {
  beforeEach(() => {
    Platform.OS = OS;
  });

  it.each([0, 120])('has a request’s whole under its lines, a notice of %i over them', (notice) => {
    list(
      <>
        {notice > 0 && (
          <StaysAtTop testID="stays">
            <View style={{ height: notice }} />
          </StaysAtTop>
        )}
        <KeptCard head={<View style={{ height: 60 }} />} decisions={button('take')} testID="card">
          <View style={{ height: 200 }} />
        </KeptCard>
      </>,
    );
    reach('take', 700);

    expect(box('take').top).toBeGreaterThanOrEqual(box('card.lines').bottom);
    expect(there('card.decisions').dataset.pointers).toBe('auto');
    clearOfFoot('take');
  });

  it('has a dish’s whole under its name', () => {
    list(
      <Holds worked={null}>
        <Part name="dish">
          <NamedCard
            name="dish"
            title={<View style={{ height: 40 }} />}
            count={null}
            end={null}
            testID="dish"
          >
            <ButtonRow name="first">{button('first')}</ButtonRow>
            <View style={{ height: 300 }} />
            <ButtonRow name="last">{button('last')}</ButtonRow>
          </NamedCard>
        </Part>
      </Holds>,
    );
    scrollTo(there('list'), 250);
    rest();
    expect(there('first').parentElement?.dataset.pointers).toBe('none');
    reach('first', 250);

    expect(box('first').top).toBeGreaterThanOrEqual(box('dish.name').bottom);
    expect(there('first').parentElement?.dataset.pointers).toBe('auto');
    clearOfFoot('first');
  });
});

describe('a key on Android', () => {
  beforeEach(() => {
    Platform.OS = 'android';
  });

  it('brings a control out from under a notice that stays', () => {
    list(
      <>
        <StaysAtTop testID="stays">
          <View style={{ height: 120 }} testID="notice" />
        </StaysAtTop>
        {button('under')}
      </>,
    );
    reach('under', 700);

    expect(box('under').top).toBeGreaterThanOrEqual(box('notice').bottom);
  });

  it('brings a control in a card’s body out from under its lines', () => {
    list(
      <KeptCard head={<View style={{ height: 60 }} />} decisions={null} testID="card">
        {button('inside')}
        <View style={{ height: 600 }} />
      </KeptCard>,
    );
    reach('inside', 300);

    expect(box('inside').top).toBeGreaterThanOrEqual(box('card.lines').bottom);
  });

  it('brings a control up over the foot', () => {
    list(
      <>
        <View style={{ height: device.height - 60 }} />
        {button('low')}
      </>,
    );
    reach('low', 0);

    clearOfFoot('low');
  });
});
