import { describe, expect, it } from 'vitest';

import {
  CANT_BOARDS,
  CANT_ORG,
  CANT_STATES,
  CM,
  EVENT_OVERVIEW,
  ORGANISER_LINE,
  PUSH_CASES,
  STAFF_AREA,
  actionShown,
  arrivalQuestion,
  askOnArrival,
  cantStart,
  cantStateOf,
  graceShifts,
  lineOf,
  offered,
  organiserPush,
  pressOutcome,
  pushCaseOf,
  pushLanding,
  setMark,
  shiftLine,
  soonestFirst,
} from './cantMakeItModel.ts';

describe('the shift line (sc-4333)', () => {
  it('gives the end its weekday only on another day', () => {
    expect(shiftLine(17 * 60, 23 * 60)).toBe('Saturday 17:00 to 23:00');
    expect(shiftLine(17 * 60, 25 * 60)).toBe('Saturday 17:00 to Sunday 01:00');
  });

  it('adds the date on an event over seven days', () => {
    expect(shiftLine(17 * 60, 23 * 60, true)).toBe('Saturday 28 Nov 17:00 to 23:00');
  });
});

describe('the words', () => {
  it('asks once, naming the organisation, the job and the shift', () => {
    const [one] = graceShifts(1);

    expect(CM.question(CANT_ORG, one!.job, lineOf(one!))).toBe(
      'Tell Ire Events you can’t make your Waiter shift, Saturday 17:00 to Sunday 01:00?',
    );
    expect(CM.told(CANT_ORG)).toBe('Ire Events has been told you can’t make it.');
  });

  it('tells the organiser of a mark and of an unmark, the event as the title', () => {
    expect(organiserPush('mark', 'Adaeze & Tunde’s wedding')).toEqual({
      title: 'Adaeze & Tunde’s wedding',
      line: 'Grace Udo can’t make their Waiter shift, Saturday 16:00 to 23:00.',
    });
    expect(organiserPush('unmark', 'X')?.line).toBe(
      'Grace Udo can make their Waiter shift after all, Saturday 16:00 to 23:00.',
    );
    expect(organiserPush('one', 'X')).toBeNull();
    expect(ORGANISER_LINE).toBe('Can’t make their Waiter shift, Saturday 16:00 to 23:00.');
  });

  it('reads the chip once, as the name and the word', () => {
    expect(CM.chipName('Grace Udo')).toBe('Grace Udo, Can’t make it');
  });
});

describe('the reminder’s action', () => {
  it('shows while a shift that day is unmarked, and is gone once each is marked', () => {
    const two = graceShifts(2);

    expect(actionShown(two)).toBe(true);
    expect(actionShown(setMark(two, 'w1', true))).toBe(true);
    expect(actionShown(setMark(setMark(two, 'w1', true), 'bar', true))).toBe(false);
  });

  it('counts only shifts starting that day', () => {
    const three = setMark(setMark(graceShifts(3), 'w1', true), 'bar', true);

    expect(actionShown(three, 0)).toBe(false);
    expect(actionShown(three, 1)).toBe(true);
  });

  it('opens the question with one unmarked shift, and none with several', () => {
    expect(askOnArrival(graceShifts(1))).toBe('w1');
    expect(askOnArrival(graceShifts(2))).toBeNull();
    expect(askOnArrival(setMark(graceShifts(2), 'w1', true))).toBe('bar');
  });

  it('lands each case where the AC says', () => {
    expect(pushLanding('one', false)).toEqual({
      action: '/demo/my-night?state=closed_ask',
      tap: '/demo/my-night?state=closed',
    });
    expect(pushLanding('two', false)).toEqual({
      action: '/demo/my-night?state=closed_two',
      tap: '/demo/my-night?state=closed_two',
    });
    expect(pushLanding('all', false)).toEqual({
      action: null,
      tap: '/demo/my-night?state=closed_marked',
    });
    expect(pushLanding('signedOut', false)).toEqual({
      action: '/demo/my-night?state=closed_signed_out',
      tap: '/demo/my-night?state=closed_signed_out_tap',
    });
    expect(pushLanding('other', false)).toEqual({ action: null, tap: null });
    expect(pushLanding('mark', true).tap).toBe(STAFF_AREA);
    expect(pushLanding('mark', false).tap).toBe(EVENT_OVERVIEW);
    expect(pushCaseOf('nope')).toBeNull();
    expect(PUSH_CASES.map(pushCaseOf)).toEqual(PUSH_CASES);
  });

  it('opens the question from the action with one shift, and never from the tap', () => {
    expect(cantStart('closed_ask').asking).toBe('w1');
    expect(cantStart('closed_two').asking).toBeNull();
    expect(cantStart('closed').asking).toBeNull();
    expect(arrivalQuestion('tap', graceShifts(1))).toBeNull();
    expect(arrivalQuestion('action', graceShifts(1))).toBe('w1');
  });

  it('asks nothing while signed out, and asks once signed in only from the action', () => {
    const action = cantStart('closed_signed_out');
    const tap = cantStart('closed_signed_out_tap');

    expect([action.signedIn, action.asking, tap.signedIn, tap.asking]).toEqual([
      false,
      null,
      false,
      null,
    ]);
    expect(arrivalQuestion(action.reached, action.shifts)).toBe('w1');
    expect(arrivalQuestion(tap.reached, tap.shifts)).toBeNull();
  });
});

describe('a press', () => {
  const [one] = graceShifts(1);

  it('is saved before the start', () => {
    expect(pressOutcome(one!, { startedNow: false, overNow: false })).toEqual({ kind: 'saved' });
  });

  it('is refused after the start, and once the event is over', () => {
    expect(pressOutcome(one!, { startedNow: true, overNow: false })).toEqual({
      kind: 'refused',
      words: 'This shift has already started, so nothing was changed.',
    });
    expect(pressOutcome(one!, { startedNow: false, overNow: true })).toEqual({
      kind: 'refused',
      words: 'This event is already over, so nothing was changed.',
    });
  });

  it('offers neither button after the start or once Finished', () => {
    expect(offered(one!, false)).toBe(true);
    expect(offered({ ...one!, started: true }, false)).toBe(false);
    expect(offered(one!, true)).toBe(false);
  });
});

describe('the states', () => {
  it('lists the closed page soonest first', () => {
    expect(soonestFirst(graceShifts(3)).map((one) => one.id)).toEqual(['w1', 'bar', 'clear']);
  });

  it('parses only known states, and links every one', () => {
    expect(cantStateOf('closed')).toBe('closed');
    expect(cantStateOf('night')).toBeNull();
    expect(CANT_STATES.every((state) => cantStart(state).title.length > 0)).toBe(true);
    expect(CANT_BOARDS.length).toBe(CANT_STATES.length + PUSH_CASES.length + 1);
  });
});
