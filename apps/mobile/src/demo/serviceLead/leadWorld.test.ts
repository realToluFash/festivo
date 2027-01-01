import { floorTables, roomSections, roomWord } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { chooseFor, fire, moveOn, moveTable, pauseTray, start } from './leadActs.ts';
import { KUNLE, MAIN, at, tableKey } from './leadEvening.ts';
import {
  alertsOf,
  beforeService,
  boardOf,
  floorOf,
  goingOf,
  onMain,
  panelOf,
  roomOf,
} from './leadWorld.ts';

const NOW = at('20:16');
const ALL = { course: MAIN, scope: { kind: 'all' }, ticked: [] } as const;

describe('the evening the floor lead runs', () => {
  const world = onMain();
  const going = goingOf(world, NOW);

  it('counts the course as the boards have it', () => {
    expect(going.counts).toEqual({
      due: 54,
      served: 26,
      onTray: 7,
      kitchen: 5,
      choice: 3,
      toServe: 13,
      notHere: 12,
    });
  });

  it('puts the section with the most left for each person first', () => {
    expect(
      going.sections.map(({ name, people, served, due, leftEach, behind }) => [
        name,
        people,
        served,
        due,
        leftEach,
        behind,
      ]),
    ).toEqual([
      ['Garden room', 1, 6, 24, 14, true],
      ['Main hall', 2, 20, 30, 3, false],
    ]);
  });

  it('has the kitchen and the course before it', () => {
    expect(
      going.kitchen.map(({ name, state, readyIn, waiting }) => [name, state, readyIn, waiting]),
    ).toEqual([
      ['Jollof rice', 'ready', null, 0],
      ['Coconut curry', 'ready', null, 0],
      ['Fried plantain', 'preparing', 8, 5],
      ['Suya wrap', 'runOut', null, 3],
    ]);
    expect(going.earlier).toEqual([
      { course: { id: 'starters', name: 'Starters' }, served: 54, due: 64, minutes: 58 },
    ]);
  });

  it('has three alerts, newest first', () => {
    expect(alertsOf(world, NOW).map((one) => one.kind)).toEqual(['request', 'behind', 'runOut']);
    expect(alertsOf(world, at('20:12')).map((one) => one.kind)).toEqual(['behind', 'runOut']);
  });

  it('gives each table the word its plates make', () => {
    const tables = floorTables(floorOf(world, NOW));
    expect(
      tables.map((table) => [table.name, roomWord(table), table.wait, table.flagged.length]),
    ).toEqual([
      ['Table 1', 'served', null, 0],
      ['Table 2', 'onATray', 14, 1],
      ['Table 5', 'toServe', 14, 0],
      ['Table 7', 'toServe', 11, 0],
      ['Table 9', 'onATray', 16, 1],
      ['Table 10', 'toServe', 16, 0],
      ['Table 11', 'behind', 26, 1],
      ['Table 12', 'notHereYet', null, 0],
    ]);
    expect(tables.find((one) => one.name === 'Table 7')?.earlierCourse).toBe('Starters');
    expect(roomSections(floorOf(world, NOW), 'en').map((one) => one.name)).toEqual([
      'Garden room',
      'Main hall',
    ]);
  });

  it('has the queue each section’s trays follow', () => {
    const [garden] = boardOf(world).sections;
    expect(
      garden?.places.map(({ name, course, toServe, trays }) => [
        name,
        course,
        toServe,
        trays.length,
      ]),
    ).toEqual([
      ['Table 9', { due: 6, served: 2, choice: 0, onTray: 3, kitchen: 1 }, 0, 1],
      ['Table 11', { due: 8, served: 0, choice: 3, onTray: 0, kitchen: 0 }, 5, 0],
      ['Table 10', { due: 10, served: 4, choice: 0, onTray: 0, kitchen: 0 }, 6, 0],
    ]);
  });
});

describe('what the floor lead does', () => {
  const world = onMain();

  it('fires what is left of the course once, at the one table that had not had it', () => {
    const { world: next, result } = fire(world, ALL, NOW);
    expect(result.fired).toEqual([tableKey(7)]);
    expect(roomOf(next).tables.find((one) => one.key === tableKey(7))?.fired[MAIN]).toBe(NOW);
    expect(fire(next, ALL, NOW).result.fired).toEqual([]);
    expect(goingOf(next, NOW).counts).toMatchObject({ due: 64, served: 26, toServe: 23 });
  });

  it('moves the room on with a later course, and with Next course alone', () => {
    const { world: next, result } = fire(world, { ...ALL, course: 'dessert' }, NOW);
    expect([next.course, result.movedTo, result.fired.length]).toEqual(['dessert', 'dessert', 8]);
    expect(moveOn(world, NOW)).toMatchObject({ course: 'dessert', since: NOW });
    expect(goingOf(moveOn(world, NOW), NOW).counts).toMatchObject({ due: 0 });
  });

  it('starts on the first course with nothing fired', () => {
    const on = start(beforeService(), at('18:53'));
    expect(roomOf(on).course).toMatchObject({ name: 'Starters', number: 1 });
    expect(goingOf(on, at('18:53')).counts).toMatchObject({ due: 0, notHere: 0 });
  });

  it('takes one guest off the choice, and says so everywhere', () => {
    const next = chooseFor(world, [KUNLE], 'jollof', NOW);
    expect(goingOf(next, NOW).counts).toMatchObject({ choice: 2, toServe: 14 });
    expect(goingOf(next, NOW).sections[0]?.leftEach).toBe(15);
    const panel = panelOf(next);
    expect(panel?.asking).toEqual({ chosen: 0, asked: 2 });
    expect(panel?.waiting.map((one) => one.seat)).toEqual(['5', '6']);
    expect(panel?.changed.map((one) => [one.guestId, one.withName])).toEqual([
      [KUNLE, 'Jollof rice'],
    ]);
  });

  it('moves a table in its queue, and leaves one that cannot go further', () => {
    const order = (one: ReturnType<typeof moveTable>) => one.queues['garden']?.places;
    expect(order(moveTable(world, 'garden', tableKey(10), 'forward'))).toEqual(
      [10, 9, 11].map(tableKey),
    );
    expect(order(moveTable(world, 'garden', tableKey(9), 'down'))).toEqual(
      [11, 9, 10].map(tableKey),
    );
    expect(moveTable(world, 'garden', tableKey(10), 'down')).toBe(world);
  });

  it('turns a paused tray into an alert', () => {
    const [first] = alertsOf(pauseTray(world, 'tray.wale', NOW), NOW);
    expect(first).toMatchObject({ kind: 'paused', waiter: { name: 'Wale Akande' } });
  });
});
