// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { device, scrollTo } from '../laidOutForTests.tsx';
import { LAYOUTS, on, pageForTests } from '../serviceForTests.tsx';
import { WEDDING } from './nextEvening.ts';
import { KEPT_GAP } from './NextList.tsx';
import type { StateKey } from './nextStates.ts';
import { ServiceNextDemo } from './ServiceNextDemo.tsx';

const parts = vi.hoisted(() => () => import('../serviceForTests.tsx'));
vi.mock('react-native', () => import('../laidOutForTests.tsx'));
vi.mock('expo-router', async () => (await parts()).router);
vi.mock('react-native-svg', async () => (await parts()).svg);
vi.mock('react-native-safe-area-context', async () => (await parts()).safeArea);
vi.mock('../../components/settingsShell.ts', async () => (await parts()).settingsShell);
vi.mock('../../components/TodayCover.tsx', async () => (await parts()).todayCover);
vi.mock('../../components/UndoBand.tsx', async () => (await parts()).undoBand);
vi.mock('../../components/Initials.tsx', async () => (await parts()).initials);
vi.mock('../../components/intoView.ts', async () => (await parts()).intoView);
vi.mock('../../components/Screen.tsx', async () => (await parts()).screen);
vi.mock('../../components/screenReaderFocus.ts', async () => (await parts()).screenReaderFocus);
vi.mock('../../components/ReadOut.tsx', async () => (await parts()).readOuts);
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('../layerHooks.ts', async () => (await parts()).layerHooks);
vi.mock('../DemoScreen.tsx', async () => (await parts()).demoScreen);
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => false }));
vi.mock('../DrawnField.tsx', () => ({ DrawnField: () => null }));
vi.mock('../underKeys.ts', () => ({ useStepsAsideForKeys: () => false }));
vi.mock('../Welcome.tsx', async () => (await parts()).welcome);
vi.mock('../pressedRow.tsx', async () => (await parts()).pressedRow);
vi.mock('../WholeLine.tsx', async () => (await parts()).wholeLine);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await parts()).stageMarks);
vi.mock('../overviewStages/StageToast.tsx', async () => (await parts()).stageToast);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await parts()).coverEditorKit);
vi.mock('../guestList/GuestListParts.tsx', async () => (await parts()).guestListParts);
vi.mock('../guestPage/GuestPageParts.tsx', async () => (await parts()).guestPageParts);
vi.mock('../writeToGuests/WriteLayer.tsx', async () => (await parts()).writeLayer);
vi.mock('../writeToGuests/WriteParts.tsx', async () => (await parts()).writeParts);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await parts()).automaticParts);

const { begin, draw, end, find, press, rest, there, topOf, wait, wordsOf } = pageForTests();
const READINGS: readonly StateKey[] = ['start', 'paused', 'offline', 'opening', 'did-not-load'];

beforeEach(begin);
afterEach(end);

describe.each(LAYOUTS)('the event the work is at, %s', (layout) => {
  it.each(READINGS)('is named over the title, %s', (state) => {
    draw(<ServiceNextDemo state={state} language="en" />, layout);

    expect(wordsOf('next.list')).toContain(`${WEDDING}\nNext`);
  });

  it('is not named to somebody who has no access to it', () => {
    draw(<ServiceNextDemo state="no-access" language="en" />, layout);

    expect(wordsOf('next.list')).toContain('Next');
    expect(wordsOf('next.list')).not.toContain(WEDDING);
  });
});

it.each(['phone', 'landscape'] as const)(
  'leaves out of a question opened again who the floor lead chose for, %s',
  (layout) => {
    draw(<ServiceNextDemo state="lead-chose" language="en" />, layout);
    there('next.late.kunle');
    wait(1000);
    press('next.ask.close');
    wait(1000);
    press('next.ask');

    there('next.asked.remi');
    expect(find('next.asked.kunle')).toBeNull();
  },
);

it.each([
  ['phone', 'closes'],
  ['landscape', 'closes'],
  ['portrait', 'leaves'],
] as const)('has Escape close a question that covers what is under it, %s: %s', (layout, does) => {
  draw(<ServiceNextDemo state="ask" language="en" />, layout);
  there('next.ask.close');
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  rest();

  expect(find('next.ask.close') == null).toBe(does === 'closes');
});

it.each(['phone', 'portrait'] as const)(
  'keeps a late answer in sight however far down Next is, %s',
  (layout) => {
    draw(<ServiceNextDemo state="last-answer-late" language="en" />, layout);
    scrollTo(there('next.list'), 300);
    rest();

    expect(topOf('next.toldStays')).toBeLessThan(0);
    expect(topOf('next.told') - topOf('next.list')).toBeCloseTo(KEPT_GAP);
  },
);

it.each(LAYOUTS)('lists what a guest can have first, and then what they cannot, %s', (layout) => {
  draw(<ServiceNextDemo state="ask" language="en" />, layout);
  const inOrder = (guest: string, answers: readonly string[]) =>
    answers.map((one) => topOf(`next.answer.${guest}.${one}`));
  const rising = (tops: readonly number[]) => [...tops].sort((one, other) => one - other);

  for (const [guest, answers] of [
    ['kunle', ['jollof', 'curry', 'without']],
    ['remi', ['jollof', 'without', 'curry']],
  ] as const)
    expect(inOrder(guest, answers)).toEqual(rising(inOrder(guest, answers)));
});

describe.each(LAYOUTS)('a late answer where Next was further down, %s', (layout) => {
  const list = layout === 'landscape' ? 'next.pane' : 'next.list';
  const answered = (room: number | null, down = 300) => {
    draw(<ServiceNextDemo state="last-answer" language="en" />, layout);
    if (room != null) device.height = topOf(list) + room;
    rest();
    scrollTo(there(list), down);
    rest();
    wait(1000);
    press('next.answer.remi.without');
  };
  const atTheTop = () => topOf('next.toldStays') - topOf(list);

  it('goes up once to a notice too tall to stay', () => {
    answered(60);
    expect(atTheTop()).toBeCloseTo(KEPT_GAP);

    scrollTo(there(list), 300);
    device.height += 10;
    wait(1000);
    expect(topOf('next.told')).toBeLessThan(0);
  });

  it('has the whole notice in sight where the list was at its start', () => {
    answered(60, 0);
    const notice = there('next.toldStays').getBoundingClientRect();

    expect(atTheTop()).toBeGreaterThanOrEqual(0);
    expect(notice.bottom).toBeLessThanOrEqual(there(list).getBoundingClientRect().bottom);
  });

  it('keeps its place under a notice that stays', () => {
    answered(layout === 'landscape' ? 200 : null);

    expect(atTheTop()).toBeLessThan(0);
    expect(topOf('next.told') - topOf(list)).toBeCloseTo(KEPT_GAP);
  });
});

describe.each(LAYOUTS)('an answer after the floor lead’s choice, %s', (layout) => {
  const late = (state: StateKey, answer: string) => {
    draw(<ServiceNextDemo state={state} language="en" />, layout);
    if (state === 'ask-alone') press('next.demo.turn');
    wait(1000);
    Object.assign(on, { said: [], focus: [] });
    press(answer);
  };

  it('is heard once, at the refusal, and moves no other guest', () => {
    draw(<ServiceNextDemo state="ask-alone" language="en" />, layout);
    const before = topOf('next.asked.remi');
    end();
    begin();
    late('ask-alone', 'next.answer.kunle.curry');

    expect(on).toMatchObject({ said: [], focus: ['Kunle Balogun: now Jollof rice.'] });
    expect(topOf('next.asked.remi')).toBe(before);
  });

  it('is told once over Next for the last guest, and opens no other question by itself', () => {
    late('last-answer-another', 'next.answer.remi.without');

    expect(on.said).toEqual([]);
    expect(on.focus).toEqual(['Table 11, seat 5. Remi Balogun: now Jollof rice.']);
    there('next.told');
    expect(find('next.asked.femi')).toBeNull();
    wait(1000);
    press('next.ask');
    there('next.asked.femi');
    expect(find('next.told')).toBeNull();
  });
});
