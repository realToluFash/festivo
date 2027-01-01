// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LAYOUTS, type Layout, on, pageForTests } from '../serviceForTests.tsx';
import { SUNDAY, WEDDING } from '../serviceNext/nextEvening.ts';
import { SETTLE_MS } from '../serviceNext/settle.ts';
import type { Role } from './events.ts';
import { ServiceEventsDemo } from './ServiceEventsDemo.tsx';

const parts = vi.hoisted(() => () => import('../serviceForTests.tsx'));
vi.mock('react-native', () => import('../laidOutForTests.tsx'));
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
const goesBack = vi.hoisted(() => vi.fn());
vi.mock('../DemoScreen.tsx', () => ({ goBack: goesBack }));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');

  return {
    useFocusEffect: (effect: () => undefined) => useEffect(effect, [effect]),
    useNavigation: () => ({ setOptions: () => undefined }),
  };
});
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

const { begin, draw, end, find, markup, press, wait, wordsOf } = pageForTests();
const BACK = { waiter: 'next.back', disher: 'station.back', lead: 'lead.back' } as const;
const show = (role: Role, layout: Layout) =>
  draw(<ServiceEventsDemo {...{ role }} language="en" />, layout);
const seen = () =>
  markup()
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/&amp;/g, '&');
const settled = (id: string) => {
  wait(SETTLE_MS);
  press(id);
};
/** Out to Your night, across to the other event's, and into its work. */
const change = (role: Role) => {
  settled(BACK[role]);
  settled('events.demo.other');
  settled('night.open');
};

beforeEach(() => {
  begin();
  goesBack.mockClear();
});
afterEach(end);

describe.each(LAYOUTS)('the waiter, %s', (layout) => {
  it('leaves the taps that wait and the step to undo at the wedding', () => {
    show('waiter', layout);
    expect(seen()).toContain('2 taps waiting');
    expect(find('next.undo')).not.toBeNull();

    change('waiter');

    expect(seen()).toContain(SUNDAY);
    expect(wordsOf('next.offer')).toContain('Ngozi Bello');
    expect(seen()).not.toMatch(/waiting|Yusuf/);
    expect(find('next.undo')).toBeNull();
    expect(find('next.tray')).toBeNull();
  });

  it('finds them as they were on coming back, and sends them to their own Table 9', () => {
    show('waiter', layout);
    change('waiter');
    settled('next.start');
    expect(wordsOf('next.tray')).toContain('Ngozi Bello');
    change('waiter');

    expect(seen()).toContain('2 taps waiting');
    expect(wordsOf('next.tray')).toContain('Halima Yusuf');
    settled('next.demo.turn');
    expect(seen()).not.toContain('waiting');

    change('waiter');
    expect(wordsOf('next.tray')).toContain('Ngozi Bello');
    expect(wordsOf('next.tray')).not.toContain('Yusuf');
  });

  it('takes the step back at the event it was made at, for its own two minutes', () => {
    show('waiter', layout);
    change('waiter');
    change('waiter');
    expect(find('next.undo')).not.toBeNull();

    settled(BACK.waiter);
    wait(120_000);
    press('night.open');
    expect(find('next.undo')).toBeNull();
  });
});

describe.each(LAYOUTS)('the disher, %s', (layout) => {
  it('leaves the Not sent box at the wedding, and finds it there again', () => {
    show('disher', layout);
    expect(find('station.notSent')).not.toBeNull();

    change('disher');
    expect(seen()).toContain(SUNDAY);
    expect(find('station.notSent')).toBeNull();
    expect(seen()).toMatch(/Table 9[^]*here since 19:48[^]*Grilled fish[^]*Egusi/);
    expect(seen()).not.toMatch(/Jollof|Pounded yam/);
    settled('station.mark.egusi.preparing');
    settled('station.eta.egusi.5');
    expect(find('station.undo.egusi')).not.toBeNull();

    change('disher');
    expect(seen()).toContain(WEDDING);
    expect(seen()).not.toContain('Egusi');
    expect(wordsOf('station.notSent')).toContain('Jollof rice is now Preparing');
    settled('station.gotIt');

    change('disher');
    expect(find('station.undo.egusi')).not.toBeNull();
  });
});

describe.each(LAYOUTS)('the floor lead, %s', (layout) => {
  it('leaves the last Fire and the alerts at the wedding', () => {
    show('lead', layout);
    expect(seen()).toContain('Fired at 20:16');
    expect(find('lead.alerts')).not.toBeNull();

    change('lead');
    expect(seen()).toContain(SUNDAY);
    expect(seen()).toContain('Service hasn’t started');
    expect(seen()).not.toMatch(/Fired|run out/);
    expect(find('lead.alerts')).toBeNull();
  });

  it('starts service at the one event only, though the page closes before the answer', () => {
    show('lead', layout);
    change('lead');
    settled('lead.start');
    change('lead');
    wait(3000);
    expect(seen()).toContain('Fired at 20:16');

    change('lead');
    wait(1100);
    expect(seen()).not.toContain('Service hasn’t started');
  });
});

it.each(['waiter', 'disher', 'lead'] as const)(
  'goes one page back for two quick presses: %s',
  (role) => {
    show(role, 'phone');
    wait(SETTLE_MS);
    press(BACK[role]);
    press('night.back');
    press('night.open');

    expect(goesBack).not.toHaveBeenCalled();
    expect(find('night.page')).not.toBeNull();
    expect(wordsOf('night.page')).toContain(WEDDING);
  },
);

it('starts a screen reader at the title of each page it opens', () => {
  show('waiter', 'phone');
  expect(on.focus).toEqual([]);
  change('waiter');

  expect(on.focus).toEqual(['Waiter', 'Waiter', 'Next']);
});
