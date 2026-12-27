import { describe, expect, it } from 'vitest';

import {
  amountOf,
  cardThing,
  categoryState,
  comparedCeilings,
  isStaffPayErased,
  owed,
  startOf,
  totalsOf,
  wholeState,
} from './budget/BudgetModel.ts';
import {
  RUN_STATES,
  RW,
  finishItem,
  lengthAndOwner,
  ownerWords,
  runAt,
  startItem,
  trackView,
} from './runView/runViewModel.ts';
import { hoursStart, sampleRows } from './shiftClock/staffHoursModel.ts';
import { ROSTER_STATES, holdsNobody, isStaffErased } from './staffLink/StaffRosterModel.ts';
import { STAFF_ERASED, erasedTotal } from './staffingErased.ts';
import { seed, showsDoor } from './whosHere/WhosHereModel.ts';

describe('an event whose staffing was erased (sc-206777)', () => {
  it('holds nobody on the roster, with or without staff.manage', () => {
    const erased = ROSTER_STATES.filter(isStaffErased);

    expect(erased).toEqual(['staffErased', 'staffErasedReadOnly']);
    for (const state of erased) expect(holdsNobody(state)).toBe(true);
    expect(holdsNobody('erased')).toBe(false);
  });

  it('keeps no row on Hours, and says whether the total could stay', () => {
    for (const state of ['staff_erased', 'staff_erased_read_only'] as const)
      expect(hoursStart(state)).toMatchObject({ rows: [], open: null, erased: 'total' });
    for (const state of ['staff_erased_no_total', 'staff_erased_no_total_read_only'] as const)
      expect(hoursStart(state)).toMatchObject({ rows: [], open: null, erased: 'noTotal' });
    expect(hoursStart('list').erased).toBeNull();
  });

  it('writes the exact worked total and names nobody', () => {
    expect(erasedTotal()).toMatch(/^\d+ h( \d+ min)? worked in all$/);
    const words = [STAFF_ERASED.title, STAFF_ERASED.line, STAFF_ERASED.hidden, erasedTotal()];
    for (const { name } of sampleRows()) expect(words.join(' ')).not.toContain(name);
  });

  it('has nobody to add at the door on Who’s here', () => {
    const s = seed('staff_erased');

    expect(s.system).toBe('staffErased');
    expect(showsDoor(s)).toBe(false);
  });
});

describe('the Budget once staff pay was erased (sc-206777)', () => {
  it.each(['staff_erased', 'staff_erased_range'] as const)(
    'counts nothing for Staff and prices every other cost in %s',
    (state) => {
      const { lines, ledger } = startOf(state, '');
      const others = lines.filter((line) => !line.erased);

      expect(isStaffPayErased(state)).toBe(true);
      expect(lines.filter((line) => line.erased).map((line) => amountOf(line).kind)).toEqual([
        'nothingYet',
      ]);
      expect(others.every((line) => amountOf(line).kind === 'priced')).toBe(true);
      expect(totalsOf(lines)).toEqual(totalsOf(others));
      expect(owed(ledger)).toEqual([]);
    },
  );

  it('gives one figure once everybody replied, and a range where somebody has not', () => {
    const one = totalsOf(startOf('staff_erased', '').lines);
    const range = totalsOf(startOf('staff_erased_range', '').lines);

    expect(one.settled).toBe(one.ifAll);
    expect(range.settled).toBeLessThan(range.ifAll);
  });

  it('compares neither the whole event’s ceiling nor Staffing’s, and still compares the rest', () => {
    const { lines, ledger, ceilings } = startOf('staff_erased', '');
    const compared = comparedCeilings(ceilings, lines);

    expect(ceilings.whole).not.toBeNull();
    expect(ceilings.categories.Staffing).toBeGreaterThan(0);
    expect(wholeState(compared, totalsOf(lines))).toBeNull();
    expect(cardThing(ledger, totalsOf(lines), compared)).toEqual({ kind: 'nothing' });
    expect(categoryState('Staffing', lines, ceilings)).toBeNull();
    expect(categoryState('Catering', lines, ceilings)).not.toBeNull();
  });
});

describe('the run view once owner names were erased (sc-206777)', () => {
  it('names nobody, and leaves every item and time as it was', () => {
    const run = runAt('ownersErased');
    const items = run.tracks.flatMap((track) => track.items);
    const before = runAt('allDone').tracks.flatMap((track) => track.items);

    expect(run.erased).toBe(true);
    expect(items.map((one) => one.owner).filter((one) => one != null)).toEqual([]);
    expect(items.map(ownerWords)).not.toContain(RW.noOwner);
    expect(items.map(({ title, planned, length }) => [title, planned, length])).toEqual(
      before.map(({ title, planned, length }) => [title, planned, length]),
    );
  });

  it('leaves the role alone where the name was, and nothing where there is no role', () => {
    const items = runAt('ownersErased').tracks.flatMap((track) => track.items);
    const of = (id: string) => items.find((one) => one.id === id)!;

    expect(ownerWords(of('welcome'))).toBe('MC');
    expect(lengthAndOwner(of('welcome'))).toBe('10 min · MC');
    expect(ownerWords(of('dance'))).toBeNull();
    expect(lengthAndOwner(of('dance'))).toBe('15 min');
  });

  it('keeps each recorded mark and its time, and a skipped item has no start', () => {
    const { tracks, clock } = runAt('ownersMarks');
    const hall = trackView(
      tracks.find((track) => track.id === 'hall')!,
      clock,
    );
    const of = (id: string) => hall.rows.find((row) => row.item.id === id)!;

    expect(of('welcome').item.phase).toBe('done');
    expect(of('speeches')).toMatchObject({
      item: { phase: 'now' },
      second: { kind: 'started', time: '20:05' },
    });
    expect(of('cake')).toMatchObject({ item: { phase: 'skipped' }, second: null });
    expect(of('lastSong')).toMatchObject({ item: { phase: 'waiting' }, second: null });
    expect(hall.now.map((row) => row.item.id)).toEqual(['speeches']);
    expect(hall.next?.item.id).toBe('lastSong');
  });

  it('starts and finishes an item with its time, no name and no message', () => {
    const run = finishItem(startItem(runAt('ownersMarks'), 'hall', 'lastSong'), 'hall', 'speeches');
    const items = run.tracks.flatMap((track) => track.items);
    const of = (id: string) => items.find((one) => one.id === id);

    expect(of('lastSong')).toMatchObject({ phase: 'now', started: run.clock, owner: null });
    expect(of('speeches')).toMatchObject({ phase: 'done', ended: run.clock, owner: null });
    expect(run.refused).toBeNull();
  });

  it('refuses a Start on an item already started, and names nobody', () => {
    const run = runAt('ownersRefused');
    const after = startItem(run, 'hall', 'lastSong');
    const words = after.tracks.flatMap((track) => track.items).map(ownerWords);

    expect(run.refused).toBeNull();
    expect(after.refused).toBe('This item has already started.');
    expect(words).not.toContain(RW.noOwner);
    expect(finishItem(after, 'hall', 'lastSong').refused).toBeNull();
  });

  it('still says No owner yet on a run whose names are kept', () => {
    for (const state of Object.keys(RUN_STATES))
      if (!runAt(state).erased)
        expect(
          runAt(state)
            .tracks.flatMap((track) => track.items)
            .map(ownerWords),
        ).toContain(RW.noOwner);
  });
});
