// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { device, scrollTo } from '../laidOutForTests.tsx';
import { type Layout, LAYOUTS, on, pageForTests } from '../serviceForTests.tsx';
import { KEPT_GAP } from '../serviceNext/NextList.tsx';
import { SETTLE_MS } from '../serviceNext/settle.ts';
import { KitchenStationDemo } from './KitchenStationDemo.tsx';
import { AT } from './stationEvening.ts';
import type { StateKey } from './stationStates.ts';

const parts = vi.hoisted(() => () => import('../serviceForTests.tsx'));
vi.mock('react-native', () => import('../laidOutForTests.tsx'));
vi.mock('expo-router', async () => (await parts()).router);
vi.mock('react-native-svg', async () => (await parts()).svg);
vi.mock('react-native-safe-area-context', async () => (await parts()).safeArea);
vi.mock('../../components/settingsShell.ts', async () => (await parts()).settingsShell);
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

const { begin, draw, drawn, end, find, there, topOf, wait, press, point, rest } = pageForTests();
const show = (state: StateKey, layout: Layout = 'phone') =>
  draw(<KitchenStationDemo state={state} language="en" />, layout);
const turn = () => press('station.demo.turn');
const card = (dish: string) => `station.dish.${dish}`;
const isCard = (id: string) => /^station\.(tray\.\d+|dish\.\w+|notSent)$/.test(id);
const order = (within: HTMLElement) =>
  [...within.querySelectorAll<HTMLElement>('[data-testid]')]
    .map((node) => node.dataset.testid ?? '')
    .filter(isCard);

beforeEach(begin);
afterEach(end);

describe('what stands where', () => {
  const TRAYS = ['station.tray.2', 'station.tray.10'];
  const DISHES = ['jollof', 'curry', 'plantain', 'suya', 'catfish', 'groundnut'].map(card);

  it.each(['phone', 'portrait'] as const)(
    'has the trays over the dishes in one list, %s',
    (layout) => {
      show('hot-kitchen', layout);

      expect(order(there('station.page'))).toEqual([...TRAYS, ...DISHES]);
    },
  );

  it('has the trays beside the dishes on an iPad on its side, each in a list of its own', () => {
    show('hot-kitchen', 'landscape');

    expect(order(there('station.here'))).toEqual(TRAYS);
    expect(order(there('station.left'))).toEqual(DISHES);
  });

  it('has the dishes two a row on an iPad upright', () => {
    show('hot-kitchen', 'portrait');

    expect(topOf(card('curry'))).toBe(topOf(card('jollof')));
    expect(topOf(card('plantain'))).toBeGreaterThan(topOf(card('jollof')));
  });
});

describe.each(LAYOUTS)('what is being worked on, %s', (layout) => {
  it('stays where it is as a tray arrives, which goes under the others', () => {
    show('tray-arrives', layout);
    const was = topOf('station.tray.2');
    turn();

    expect(topOf('station.tray.2')).toBe(was);
    expect(
      drawn()
        .filter(isCard)
        .filter((id) => id.includes('tray')),
    ).toEqual(['station.tray.2', 'station.tray.10', 'station.tray.5']);
  });

  it('keeps the plates in their places as the flagged one goes on and the instruction goes', () => {
    show('plate-marked', layout);
    const plate = () =>
      [...there('station.tray.2').querySelectorAll('span')]
        .find((node) => node.textContent === 'Seat 5 · Plain')
        ?.getBoundingClientRect().top;
    const was = plate();
    expect(find('station.dishFirst')).not.toBeNull();
    turn();

    expect(find('station.dishFirst')).toBeNull();
    expect(plate()).toBe(was);
  });

  it('takes no press on a dish a new tray moved, until half a second after', () => {
    show('tray-arrives', layout);
    const was = topOf(card('jollof'));
    turn();
    const moved = topOf(card('jollof')) !== was;
    expect(moved).toBe(layout !== 'landscape');
    press('station.mark.jollof.preparing');
    expect(find('station.eta.jollof') == null).toBe(moved);

    wait(SETTLE_MS);
    press('station.mark.jollof.preparing');
    expect(find('station.eta.jollof')).not.toBeNull();
  });

  it('keeps a dish in its place as its mark is turned down, and as Got it goes back to it', () => {
    const list = layout === 'landscape' ? 'station.left' : 'station.page';
    show('turned-down', layout);
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    wait(SETTLE_MS);
    const was = topOf(card('jollof'));
    turn();
    expect(find('station.notSent')).not.toBeNull();
    expect(topOf(card('jollof'))).toBe(was);

    wait(SETTLE_MS);
    press('station.update.jollof');
    expect(topOf('station.notSent')).toBeGreaterThan(there(list).getBoundingClientRect().top);
    press('station.gotIt');
    expect(find('station.notSent')).not.toBeNull();
    expect(on.focus.at(-1)).toMatch(/^Jollof rice is now Preparing/);
    wait(SETTLE_MS);
    press('station.gotIt');
    expect(find('station.notSent')).toBeNull();
    expect(topOf(card('jollof'))).toBe(was);
    expect(on.focus.at(-1)).toMatch(/^Jollof rice/);
  });

  it('does not come down as its card gets shorter at the end of the list', () => {
    show('undo', layout);
    press('station.mark.groundnut.preparing');
    press('station.eta.groundnut.5');
    const was = topOf(card('groundnut'));
    wait(SETTLE_MS);
    press('station.mark.groundnut.ready');

    expect(topOf(card('groundnut'))).toBe(was);
  });
});

it.each(LAYOUTS)(
  'leaves the tray in front alone as the connection goes and comes back, %s',
  (layout) => {
    show('tray-arrives', layout);
    turn();
    const was = topOf('station.tray.2');
    for (const word of ['Go offline', 'Back online']) {
      expect(there('station.demo.turn').textContent).toBe(word);
      turn();
      expect(topOf('station.tray.2')).toBe(was);
    }
  },
);

it('keeps the tray in front where it is rather than the dish last pressed, with both in view', () => {
  show('hot-kitchen', 'portrait');
  scrollTo(there('station.page'), 200);
  rest();
  press('station.mark.jollof.preparing');
  const [tray, dish] = [topOf('station.tray.2'), topOf(card('jollof'))];
  expect(dish).toBeLessThan(device.height);
  turn();

  expect(topOf('station.tray.2')).toBe(tray);
  expect(topOf(card('jollof'))).toBeGreaterThan(dish);
});

describe('as the connection comes back and a dish waits to be sent no longer', () => {
  it.each(['phone', 'portrait'] as const)('the next one stays where it is, %s', (layout) => {
    show('offline', layout);
    press('station.mark.curry.preparing');
    const was = topOf(card('curry'));
    turn();

    expect(topOf(card('curry'))).toBe(was);
  });

  it('the next one stays where it is where the list has no room to keep it, at its top', () => {
    show('offline', 'landscape');
    press('station.mark.curry.preparing');
    const was = topOf(card('curry'));
    turn();

    expect(topOf(card('curry'))).toBe(was);
  });
});

describe.each(LAYOUTS)('the time last chosen for a dish, %s', (layout) => {
  const given = () => {
    show('turned-down', layout);
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.10');
    wait(SETTLE_MS);
    const list = there(layout === 'landscape' ? 'station.left' : 'station.page');
    const inList = list.firstElementChild?.getBoundingClientRect().top ?? 0;
    scrollTo(list, topOf(card('plantain')) - inList - 200);
    rest();
    press('station.eta.plantain.5');
    wait(SETTLE_MS);
    expect(there(card('plantain')).textContent).toMatch(/Waiting to send/);
  };

  it.each(['5', '10', '15', 'none'])('stays under the finger as it is sent: %s', (eta) => {
    given();
    const row = `station.eta.plantain.${eta}`;
    const [name, was] = [topOf(card('plantain')), topOf(row)];
    turn();

    expect(there(card('plantain')).textContent).not.toMatch(/Waiting to send/);
    expect([topOf(card('plantain')), topOf(row)]).toEqual([name, was]);
  });

  it('gives up the room of Waiting to send once another dish is pressed', () => {
    given();
    turn();
    const tall = () => there(card('plantain')).getBoundingClientRect().height;
    const was = tall();
    wait(SETTLE_MS);
    press('station.eta.plantain.15');
    expect(tall()).toBe(was);

    press('station.mark.curry.preparing');
    expect(tall()).toBeLessThan(was);
  });
});

describe('what a question or a sheet is over', () => {
  it.each([
    ['run-out', 'station.mark.plantain.ready', card('plantain')],
    ['run-out', 'station.mark.jollof.preparing', card('jollof')],
    ['stations', 'station.runOut.curry', 'station.page'],
    ['print-tickets', 'station.print.tray.2', 'station.page'],
  ] as const)('takes no press, %s, %s', (state, button, part) => {
    show(state);
    wait(2 * SETTLE_MS);
    const was = there(part).textContent;
    press(button);

    expect(there(part).textContent).toBe(was);
    expect(find('toast')).toBeNull();
    expect(find('station.question') != null).toBe(state === 'run-out');
  });
});

it('puts away the last print’s notice as the tickets are opened again', () => {
  show('print-tickets');
  wait(2 * SETTLE_MS);
  press('station.tickets.print');
  expect(find('toast')).not.toBeNull();
  wait(SETTLE_MS);
  press('station.print.tickets');

  expect(find('station.tickets')).not.toBeNull();
  expect(find('toast')).toBeNull();
});

describe('Kitchen stations', () => {
  const people = (id: string) => there(`station.open.${id}`).ariaLabel;

  it.each([
    ['stations', /Bisi Okon, you/, /nobody/i],
    ['moved', /nobody/i, /Bisi Okon, you/],
    ['as-well', /Bisi Okon, you/, /Bisi Okon, you/],
  ] as const)('has people where the floor lead put them: %s', (state, hot, pastry) => {
    show(state);
    if (find('station.stations') == null) press('station.list');

    expect(people(AT.hot)).toMatch(hot);
    expect(people(AT.pastry)).toMatch(pastry);
  });

  it('has them where they were while another station is open', () => {
    show('moved');
    press('station.list');
    wait(SETTLE_MS);
    press(`station.open.${AT.pass}`);
    press('station.list');

    expect(people(AT.pastry)).toMatch(/Bisi Okon, you/);
    expect(people(AT.pass)).not.toMatch(/Bisi/);
  });
});

it('leaves the trays alone as Not sent opens and closes beside them', () => {
  show('turned-down', 'landscape');
  press('station.mark.jollof.preparing');
  press('station.eta.jollof.5');
  const was = topOf('station.tray.2');
  turn();
  expect(topOf('station.tray.2')).toBe(was);
  wait(SETTLE_MS);
  press('station.gotIt');

  expect(topOf('station.tray.2')).toBe(was);
});

describe('a dish that runs out elsewhere while its times are open', () => {
  it('takes the focus that was on them to its notice', () => {
    show('runs-out-elsewhere');
    turn();

    expect(on.focus).toEqual([there('station.note').firstElementChild?.ariaLabel]);
    expect(on.focus.at(-1)).toMatch(/Tariq/);
  });

  it('leaves the focus where it is once another dish is worked on', () => {
    show('runs-out-elsewhere');
    press('station.mark.curry.preparing');
    turn();

    expect(find('station.note')).not.toBeNull();
    expect(on.focus).toEqual([]);
  });
});

describe('a dish at larger text, under the list’s edge', () => {
  const ETAS = ['5', '10', '15', 'none'].map((key) => `station.eta.plantain.${key}`);
  const hidden = (id: string) => there(id).closest('[data-pointers="none"]') != null;

  it('loses its choices one by one, and never shows one partly under its name', () => {
    on.larger = true;
    show('left-to-dish');
    const at = there('station.page');
    const name = there(`${card('plantain')}.name`);
    const seen = new Set<number>();
    scrollTo(at, 0);
    rest();
    const edge = topOf('station.page') + KEPT_GAP;
    const reached = Math.floor(topOf(card('plantain')) - edge);
    const gone = reached + there(card('plantain')).getBoundingClientRect().height;
    for (let y = reached; y < gone; y += 9) {
      scrollTo(at, y);
      rest();
      const shown = ETAS.filter((id) => !hidden(id));
      const foot =
        Math.max(edge, topOf(`${card('plantain')}.name`)) + name.getBoundingClientRect().height;
      if (topOf(card('plantain')) < edge)
        for (const id of shown) expect(topOf(id)).toBeGreaterThanOrEqual(foot);
      seen.add(shown.length);
    }

    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('a press', () => {
  it('that began before its mark was turned down does nothing, however long it is held', () => {
    show('turned-down');
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    wait(SETTLE_MS);
    const button = there('station.runOut.jollof');
    act(() => void point(button, 'pointerdown'));
    act(() => there('station.demo.turn').click());
    rest();
    wait(SETTLE_MS * 4);
    const update = there('station.update.jollof');
    act(() => {
      point(update, 'pointerup');
      update.click();
    });

    expect(on.focus).toEqual([]);
  });

  it('on Show update waits for half a second after the refusal', () => {
    show('turned-down');
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    turn();
    wait(SETTLE_MS - 1);
    press('station.update.jollof');
    expect(on.focus).toEqual([]);

    wait(1);
    press('station.update.jollof');
    expect(on.focus).toHaveLength(1);
  });

  it('on Run out takes half a second from the question, and Cancel none', () => {
    show('left-to-dish');
    press('station.runOut.curry');
    wait(SETTLE_MS - 1);
    press('station.question.go');
    expect(find('station.question')).not.toBeNull();

    press('station.question.stay');
    expect(find('station.question')).toBeNull();

    wait(SETTLE_MS);
    press('station.runOut.curry');
    press('station.question.stay');
    expect(find('station.question')).toBeNull();

    wait(SETTLE_MS);
    press('station.runOut.curry');
    wait(SETTLE_MS);
    press('station.question.go');
    wait(3000);
    expect(there(card('curry')).textContent).toContain('Run out · 20:21');
  });

  it('waits after Got it in the dishes’ list, and not over the trays beside it', () => {
    show('turned-down', 'landscape');
    press('station.mark.jollof.preparing');
    press('station.eta.jollof.5');
    turn();
    wait(SETTLE_MS);
    press('station.gotIt');
    press('station.runOut.curry');
    expect(find('station.question')).toBeNull();

    press('station.list');
    expect(find('station.stations')).not.toBeNull();
  });

  it.each(LAYOUTS)('waits everywhere once the question is put away, %s', (layout) => {
    show('left-to-dish', layout);
    press('station.runOut.curry');
    press('station.question.stay');
    press('station.list');
    press('station.runOut.jollof');
    expect(find('station.stations')).toBeNull();
    expect(find('station.question')).toBeNull();

    wait(SETTLE_MS);
    press('station.runOut.jollof');
    expect(find('station.question')).not.toBeNull();
  });

  it('on Mark available again waits once the dish has run out elsewhere', () => {
    show('runs-out-elsewhere');
    turn();
    press('station.available.plantain');
    expect(there(card('plantain')).textContent).toContain('Run out · 20:21');

    wait(SETTLE_MS);
    press('station.available.plantain');
    expect(there(card('plantain')).textContent).toContain('5 to dish');
  });
});

describe('an Undo with no connection', () => {
  it('is counted as waiting, said so, and there once the connection is back', () => {
    show('undo');
    turn();
    press('station.undo.jollof');

    expect(there('station.offline').textContent).toContain('1 tap waiting');
    expect(there(card('jollof')).textContent).toContain('Waiting to send');
    expect(on.said.at(-1)).toMatch(/^Undone\b.*Waiting to send/);
    turn();
    expect(there(card('jollof')).textContent).not.toContain('Preparing ·');
    expect(find('station.notSent')).toBeNull();
    expect(find('station.undo.jollof')).toBeNull();
  });

  it('says it came too late, in the dish and in the box', () => {
    show('undo-late');

    for (const where of [card('jollof'), 'station.notSent'])
      expect(there(where).textContent).toContain('Too late to undo: 2 minutes had passed.');
  });
});

it('has not started until a course is fired, and is up to date from then', () => {
  show('not-started');
  expect(there('station.fresh').ariaLabel).toBe('Not started yet');
  turn();

  expect(there('station.fresh').ariaLabel).toMatch(/^Connected/);
});

it('says each tray that arrives once, and none of those there as it opens', () => {
  show('hot-kitchen');
  expect(on.said).toEqual([]);
  turn();
  wait(2000);

  expect(on.said.filter((words) => words.includes('Table 5'))).toHaveLength(1);
});
