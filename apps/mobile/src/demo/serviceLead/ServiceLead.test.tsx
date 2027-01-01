// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Layout, LAYOUTS, on, pageForTests } from '../serviceForTests.tsx';
import { SETTLE_MS } from '../serviceNext/settle.ts';
import { ServiceLeadDemo } from './ServiceLeadDemo.tsx';
import { TABLE_BESIDE } from './TablePanel.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import type { StateKey } from './leadStates.ts';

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

const { begin, draw, drawn, end, find, there, markup, press, point, rest, topOf, wait, wordsOf } =
  pageForTests();
const ANSWER = 1100;
const READ = 1400;
const show = (state: StateKey, layout: Layout = 'phone', language: Language = 'en') =>
  draw(<ServiceLeadDemo state={state} language={language} />, layout);
const turn = () => press('lead.demo.turn');
const settled = (id: string) => {
  wait(SETTLE_MS);
  press(id);
};
const words = (id = 'lead.page') => wordsOf(id);
const laid = (node: HTMLElement | null) => JSON.parse(node?.dataset.laid ?? '{}') as object;
const isOff = (id: string) => (there(id) as HTMLButtonElement).disabled;
const ids = (start: string, last = '') =>
  drawn().filter((id) => id.startsWith(start) && id.endsWith(last));
const saidTimes = (part: string) => on.said.filter((line) => line.includes(part)).length;

beforeEach(begin);
afterEach(end);

describe.each(LAYOUTS)('a step, %s', (layout) => {
  it('fires once for two presses before its answer, and says once what it came to', () => {
    show('fire', layout);
    wait(SETTLE_MS);
    const go = there('lead.fire.go');
    act(() => {
      go.click();
      go.click();
    });
    rest();
    wait(ANSWER);

    expect(find('lead.fireSheet')).toBeNull();
    expect(words('lead.result')).toBe('Main course fired at 1 table.');
    expect(saidTimes('fired at 1 table')).toBe(1);
    expect(words('lead.service')).toContain('Every table already fired');
  });

  it.each(['fire', 'lost-fired'] as const)('leaves its card where it stands after %s', (state) => {
    show(state, layout);
    const was = topOf('lead.service');
    settled('lead.fire.go');
    wait(ANSWER);
    expect(find('lead.fireSheet')).toBeNull();
    expect(topOf('lead.service')).toBe(was);
    wait(READ);
    expect(topOf('lead.service')).toBe(was);
  });

  it('takes no press in its first half second, so that a second press on the page is not one', () => {
    show('fire', layout);
    wait(SETTLE_MS - 1);
    press('lead.fire.go');
    wait(ANSWER);
    expect(find('lead.fireSheet')).not.toBeNull();

    settled('lead.fire.go');
    wait(ANSWER);
    expect(find('lead.fireSheet')).toBeNull();
  });

  it('changes nothing that was asked while it is unanswered', () => {
    show('fire', layout);
    settled('lead.fire.go');
    const was = words('lead.fireSheet');
    press('lead.fire.course.dessert');
    press('lead.fire.scope.choose');
    press('lead.fireSheet.close');

    expect(words('lead.fireSheet')).toBe(was);
    expect(there('lead.fire.go').getAttribute('aria-busy')).toBe('true');
  });

  it('keeps the one unanswered busy and the other off, in the same words', () => {
    show('next-lost', layout);
    settled('lead.next');
    settled('lead.question.go');
    wait(ANSWER);

    expect(there('lead.next').getAttribute('aria-busy')).toBe('true');
    expect(there('lead.fire').getAttribute('aria-busy')).toBe('false');
    expect([isOff('lead.fire'), isOff('lead.next')]).toEqual([true, true]);
    expect(words('lead.steps')).toContain('Fire main course\nNext course');
  });

  it('has neither with no connection, and says why', () => {
    show('offline', layout);

    expect([isOff('lead.fire'), isOff('lead.next')]).toEqual([true, true]);
    expect(words('lead.steps.offline')).toContain('need a connection');
  });
});

describe.each(LAYOUTS)('no answer, %s', (layout) => {
  const lose = (state: StateKey) => {
    show(state, layout);
    settled('lead.fire.go');
    wait(ANSWER);
  };

  it('reads the room, and finds the table fired', () => {
    lose('lost-fired');
    expect(words('lead.service')).toContain('Table 7 · Checking if it was fired…');

    wait(READ);
    expect(words('lead.service')).toMatch(/Table 7 · Fired at 20:\d\d\nEvery table already fired/);
  });

  it('reads the room, and finds it still to fire', () => {
    lose('lost-not-fired');
    wait(READ);

    expect(words('lead.service')).toContain('1 table still to fire · Table 7');
    settled('lead.fire');
    expect(words('lead.fireSheet')).toContain('Table 7');
  });

  it('names what was fired of two', () => {
    lose('lost-partly');
    wait(READ);

    expect(words('lead.service')).toMatch(/Table 1 · Fired at/);
    expect(words('lead.service')).not.toContain('Table 5');
  });

  it('only reads again, a second failure too, and gives the steps back half a second later', () => {
    lose('lost-read-fails');
    wait(READ);
    expect(find('lead.fire')).toBeNull();
    settled('lead.checkAgain');
    wait(READ);
    settled('lead.checkAgain');
    expect(find('lead.fireSheet')).toBeNull();
    wait(READ);

    wait(SETTLE_MS - 1);
    press('lead.fire');
    expect(find('lead.fireSheet')).toBeNull();
    settled('lead.fire');
    expect(find('lead.fireSheet')).not.toBeNull();
  });

  it('lets go of a finger that was down on Check again as the steps came back', () => {
    lose('lost-read-fails');
    wait(READ);
    settled('lead.checkAgain');
    wait(READ);
    wait(SETTLE_MS);
    act(() => {
      point(there('lead.checkAgain'), 'pointerdown');
      there('lead.checkAgain').click();
    });
    rest();
    wait(READ);
    wait(SETTLE_MS + 200);
    act(() => {
      point(there('lead.fire'), 'pointerup');
      there('lead.fire').click();
    });
    rest();
    expect(find('lead.fireSheet')).toBeNull();

    settled('lead.fire');
    expect(find('lead.fireSheet')).not.toBeNull();
  });

  it('has Check again off with no connection, and reads once it is back', () => {
    show('start-lost', layout);
    settled('lead.start');
    wait(ANSWER);
    wait(READ);
    turn();
    expect(isOff('lead.checkAgain')).toBe(true);
    expect(words('lead.steps.offline')).toContain('needs a connection');

    turn();
    settled('lead.checkAgain');
    wait(READ);
    expect(words('lead.service')).toContain('Starters');
  });

  it('keeps the steps off while a read takes long', () => {
    lose('lost-read-waits');
    wait(READ * 4);
    expect([isOff('lead.fire'), isOff('lead.next')]).toEqual([true, true]);

    turn();
    wait(READ);
    wait(SETTLE_MS);
    expect(isOff('lead.next')).toBe(false);
  });

  it.each([
    ['start-lost', 'lead.start', null, 'lead.fire', 'Starters'],
    ['next-lost', 'lead.next', 'lead.question.go', 'lead.end', 'Dessert'],
    ['end-lost', 'lead.end', 'lead.question.go', null, 'ended'],
  ] as const)('reads after %s what it came to', (state, step, question, then, says) => {
    show(state, layout);
    settled(step);
    if (question != null) settled(question);
    wait(ANSWER);
    wait(READ);
    if (state !== 'end-lost') {
      expect(find('lead.checkAgain')).not.toBeNull();
      settled('lead.checkAgain');
      wait(READ);
    }

    expect(find('lead.checkAgain')).toBeNull();
    expect(words('lead.service')).toContain(says);
    expect(ids('lead.', then ?? 'nothing')).toHaveLength(then == null ? 0 : 1);
    if (then == null) return;
    press(then);
    expect([find('lead.fireSheet'), find('lead.question')]).toEqual([null, null]);
  });
});

describe.each(LAYOUTS)('while Next course has no answer, %s', (layout) => {
  const lose = () => {
    show('next-lost', layout);
    settled('lead.next');
    settled('lead.question.go');
    wait(ANSWER);
    wait(READ);
    expect(find('lead.checkAgain')).not.toBeNull();
  };
  const unread = () => {
    expect(find('lead.checkAgain')).not.toBeNull();
    expect(words('lead.service')).not.toContain('Dessert');
  };

  it('moves a table where it says it did', () => {
    lose();
    settled('lead.section.garden');
    settled('lead.move.forward.table-10');

    expect(ids('lead.place.')).toEqual([10, 9, 11].map((table) => `lead.place.table-${table}`));
    expect(saidTimes('Table 10')).toBe(1);
  });

  it('pauses a tray, and has its alert', () => {
    lose();
    settled('lead.pause.tray.chidi');

    expect(find('lead.pause.tray.chidi')).toBeNull();
    expect(find('lead.alert.paused.tray.chidi.go')).not.toBeNull();
    unread();
  });

  it('has who took a request', () => {
    lose();
    turn();

    expect(words('lead.alerts')).toContain('Chidi');
    unread();
  });
});

describe.each(LAYOUTS)('what is suggested, %s', (layout) => {
  it.each([
    ['prompt', 'lead.prompt'],
    ['suggested', 'lead.suggestion'],
  ] as const)('has both its buttons off with no connection, %s', (state, id) => {
    show(state, layout);
    turn();
    const said = on.said.length;
    expect([isOff(`${id}.fire`), isOff(`${id}.later`)]).toEqual([true, true]);
    settled(`${id}.later`);
    settled(`${id}.fire`);
    wait(ANSWER);
    expect(find(id)).not.toBeNull();
    expect(on.said).toHaveLength(said);

    turn();
    settled(`${id}.later`);
    expect(find(id)).toBeNull();
  });
});

describe.each(LAYOUTS)(
  'what has just opened takes no press in its first half second, %s',
  (layout) => {
    it('a name a tray can be given to', () => {
      show('paused', layout);
      settled('lead.alert.paused.tray.wale.go');
      press('lead.give.sade');
      expect(find('lead.give')).not.toBeNull();

      settled('lead.give.sade');
      expect(find('lead.give')).toBeNull();
    });

    it('a dish to mark available again', () => {
      show('on', layout);
      settled(ids('lead.alert.runOut', '.go')[0] ?? '');
      press('lead.available');
      expect(find('lead.runOut')).not.toBeNull();

      settled('lead.available');
      expect(find('lead.runOut')).toBeNull();
    });
  },
);

it('takes no press in a section’s sheet in its first half second', () => {
  show('on', 'phone');
  const order = () => ids('lead.place.');
  settled('lead.section.garden');
  const was = order();
  press('lead.move.forward.table-10');
  expect(order()).toEqual(was);

  settled('lead.move.forward.table-10');
  expect(order()[0]).toBe('lead.place.table-10');
});

describe.each(LAYOUTS)('what Fire is asked, %s', (layout) => {
  it('fires nothing with no table ticked, says so and shows it, each time', () => {
    show('fire', layout);
    press('lead.fire.scope.choose');
    settled('lead.fire.go');

    expect(words('lead.fire.refused')).toBe('Choose at least one table. Nothing was fired.');
    expect(on.shown).toEqual(['lead.fire.tables']);
    press('lead.fire.go');
    expect(on.shown).toHaveLength(2);
  });

  it('says what did not happen, then why', () => {
    show('fire-refused', layout);
    settled('lead.fire.go');
    wait(ANSWER);

    expect(words('lead.result')).toBe(
      'Nothing was fired.\nTable 7 was not fired: no one is seated there.',
    );
    expect(words('lead.service')).toContain('1 table still to fire · Table 7');
  });

  it('keeps what it came to until Fire is opened again', () => {
    show('fire-nothing', layout);
    settled('lead.fire.go');
    wait(ANSWER);
    wait(60_000);
    expect(find('lead.result')).not.toBeNull();

    press('lead.fire');
    expect(find('lead.result')).toBeNull();
  });
});

describe.each(LAYOUTS)('alerts, %s', (layout) => {
  const GARDEN = 'lead.alert.behind.garden.go';
  const WATER = 'lead.alert.request.water.go';
  const alerts = () => ids('lead.alert.', '.go');
  const opened = () =>
    layout === 'phone' ? find('toast') != null : find('lead.view.plan') != null && onPlan();
  const onPlan = () => ids('lead.table.').length > 0;

  it('has a request from its fifth minute, newest first, and says it once', () => {
    show('request-young', layout);
    expect(alerts()).not.toContain(WATER);

    turn();
    expect(alerts()[0]).toBe(WATER);
    expect(words('lead.alerts')).toContain('Nobody on it · open 5 min');
    wait(121_000);
    expect(words('lead.alerts')).toContain('open 7 min');
    expect(saidTimes('Nobody on it')).toBe(1);
  });

  it('changes in place as somebody takes it, without being said again', () => {
    show('alert-taken', layout);
    const [was, said] = [alerts(), on.said.length];
    turn();

    expect(alerts()).toEqual(was);
    expect(words('lead.alerts')).toContain('Chidi');
    expect(on.said).toHaveLength(said);
  });

  it.each([
    ['alert-yours', 'en', 'You’re on it'],
    ['alert-nameless', 'en', 'Someone is on it'],
    ['alert-nameless', 'es', 'La atiende alguien'],
  ] as const)('says who has the request, %s in %s', (state, language, line) => {
    show(state, layout, language);

    expect(words('lead.alerts').replaceAll("'", '’')).toContain(line);
  });

  it('takes no press for half a second after one clears', () => {
    show('alert-clears', layout);
    wait(SETTLE_MS);
    turn();
    expect(alerts()).not.toContain(WATER);

    wait(SETTLE_MS - 1);
    press(GARDEN);
    expect(opened()).toBe(false);
    wait(1);
    press(GARDEN);
    expect(opened()).toBe(true);
  });

  it('lets go of a finger that was down as one cleared', () => {
    show('alert-clears', layout);
    wait(SETTLE_MS);
    act(() => void point(there(GARDEN), 'pointerdown'));
    turn();
    wait(SETTLE_MS + 200);
    act(() => {
      point(there(GARDEN), 'pointerup');
      there(GARDEN).click();
    });
    rest();

    expect(opened()).toBe(false);
  });

  it('keeps its place with one line when nothing needs the lead', () => {
    show('no-alerts', layout);

    expect(words('lead.alerts')).toContain('Nothing needs you.');
    expect(alerts()).toEqual([]);
  });

  it('has one button for each other kind, and none that acts at once', () => {
    show('other-alerts', layout);
    wait(SETTLE_MS);

    expect(alerts().length).toBeGreaterThan(5);
    expect(new Set(alerts()).size).toBe(alerts().length);
    press(alerts().find((id) => id.includes('paused')) ?? '');
    expect(find('lead.give')).not.toBeNull();
  });
});

it('says an alert that comes while a table is open beside the page', () => {
  show('request-young', 'landscape');
  settled('lead.view.plan');
  settled('lead.table.table-9');
  expect([find('lead.opened') != null, find('lead.alerts')]).toEqual([true, null]);
  turn();
  expect(saidTimes('Nobody on it · open 5 min')).toBe(1);

  settled('lead.opened.close');
  expect(find('lead.alerts')).not.toBeNull();
  expect(saidTimes('Nobody on it')).toBe(1);
});

describe('the chosen section', () => {
  it.each(['landscape', 'portrait'] as const)('stays chosen as an alert clears, %s', (layout) => {
    show('alert-clears', layout);
    const was = ids('lead.section.');
    turn();

    expect(ids('lead.section.')).toEqual(was);
    expect(there('lead.section.garden').getAttribute('aria-selected')).toBe('true');
  });
});

describe.each(LAYOUTS)('a dish that ran out, %s', (layout) => {
  const asked = () => words('lead.question');

  it('has who waits with a flag, then everyone at once, then the others', () => {
    show('run-out', layout);

    expect(ids('lead.').filter((id) => /^lead\.(choose\.guest|all)\./.test(id))).toEqual([
      'lead.choose.guest.11.5',
      'lead.all.jollof',
      'lead.all.curry',
      'lead.all.without',
      'lead.choose.guest.11.2',
      'lead.choose.guest.11.6',
    ]);
  });

  it('names the one guest left out, before its button', () => {
    show('run-out-all', layout);

    expect(asked()).toContain('This choice leaves out Remi Balogun, who has a flag.');
    expect(asked().indexOf('leaves out')).toBeLessThan(asked().lastIndexOf('Serve Jollof rice'));
    expect(asked()).not.toContain('stay asked');
  });

  it('names three of five and counts the rest, and says who stays asked', () => {
    show('run-out-twelve', layout);

    expect(asked()).toContain('Amaka Obi, Ngozi Eze, Remi Balogun and 2 more guests');
    expect(asked()).toContain('Guests already asked at their tables stay asked');
  });

  it('says nothing of leaving out when each guest is asked', () => {
    show('run-out-all', layout);
    press('lead.question.stay');
    settled('lead.all.ask');
    expect(asked()).toContain('Ask');

    expect(asked()).not.toContain('leaves out');
  });

  it('chooses for everyone but who has a flag, half a second after it asks', () => {
    show('run-out-all', layout);
    wait(SETTLE_MS - 1);
    press('lead.question.go');
    expect(find('lead.question')).not.toBeNull();
    settled('lead.question.go');

    expect(find('lead.question')).toBeNull();
    expect(ids('lead.choose.guest.')[0]).toBe('lead.choose.guest.11.5');
    expect(words('lead.runOut')).toContain('Waiting for a choice · 1');
  });
});

describe.each(LAYOUTS)('a section’s queue, %s', (layout) => {
  const tables = () => ids('lead.place.').map((id) => id.replace('lead.place.table-', ''));

  it('brings a table forward once for two quick presses', () => {
    show('queue', layout);
    expect(tables()).toEqual(['9', '11', '10']);
    wait(SETTLE_MS);
    const forward = there('lead.move.forward.table-10');
    act(() => forward.click());
    act(() => forward.click());
    rest();

    expect(tables()).toEqual(['10', '9', '11']);
    expect(saidTimes('Table 10')).toBe(1);
  });

  it('gives a table’s words what its buttons leave of the row', () => {
    show('before', layout);
    if (layout === 'phone') settled('lead.section.garden');

    expect(
      laid(there('lead.place.table-11').querySelector<HTMLElement>('[aria-label]')),
    ).toMatchObject({
      flex: 1,
    });
  });

  it('keeps up and down together where larger text sends them to a line of their own', () => {
    show('queue', layout);
    const pair = there('lead.steps.table-11');

    expect(laid(there('lead.move.forward.table-11').parentElement)).toMatchObject({
      flexWrap: 'wrap',
    });
    expect(laid(pair)).not.toHaveProperty('flexWrap');
    for (const way of ['up', 'down']) {
      expect(pair.contains(there(`lead.move.${way}.table-11`))).toBe(true);
    }
  });

  it('keeps somebody else’s order when they saved first', () => {
    show('queue-taken', layout);
    turn();
    settled('lead.save');

    expect(tables()).toEqual(['10', '9', '11']);
    expect(words('lead.queue')).toContain('Sade');
  });
});

it('opens a table the whole height beside the page, and over it on an upright iPad', () => {
  show('table', 'landscape');
  const beside = there('lead.opened');
  expect(laid(beside)).toMatchObject({ flex: 1, width: TABLE_BESIDE });
  expect(beside.contains(there('lead.opened.body'))).toBe(true);
  end();
  begin();
  show('table', 'portrait');
  expect(laid(there('lead.opened'))).not.toMatchObject({ flex: 1, width: TABLE_BESIDE });
});

it('puts away what it said of another demo as something opens', () => {
  show('on');
  press('next.tab.floor');
  expect(find('toast')).not.toBeNull();
  press('lead.fire');

  expect(find('toast')).toBeNull();
});

it.each([
  ['phone', false, 320],
  ['portrait', false, 320],
  ['phone', true, 361],
  ['portrait', true, 520],
] as const)('asks as wide as its words need, %s, larger %s', (layout, larger, width) => {
  on.larger = larger;
  show('dessert', layout);
  press(find('lead.next') == null ? 'lead.end' : 'lead.next');
  const box = there('lead.question').firstElementChild as HTMLElement;

  expect(laid(box)).toMatchObject({ width });
});

describe('every state', () => {
  it.each(LAYOUTS)('draws, and none of its words is a key, %s', async (layout) => {
    const { STATE_KEYS } = await import('./leadStates.ts');
    for (const state of STATE_KEYS) {
      show(state, layout);
      const all = drawn().length;

      expect(all, state).toBeGreaterThan(3);
      expect(markup(), state).not.toMatch(/\bservice\.\w+\.\w+/);
      end();
      begin();
    }
  });
});
