import { describe, expect, it } from 'vitest';

import {
  CHIEF,
  GUESTS_PAGES,
  GUESTS_STATES,
  type Guest,
  addGuest,
  chiefHousehold,
  countsOf,
  guestsStart,
  recordReply,
  saveGuest,
  valuesOf,
  viewOf,
} from './guests.ts';
import {
  HW,
  answeredAsHousehold,
  comingWithout,
  holderTicked,
  householdCount,
  householdRefused,
  householdReplyOf,
  notComingRecorded,
  ownStateOf,
  recordRefused,
  settledPlaces,
  withHousehold,
  withMark,
} from './guestHousehold.ts';

const DAY = '2026-11-03';
const CHIEF_CASE = chiefHousehold('coming');
const [ADAEZE, KAMSI, PLACE] = valuesOf(CHIEF_CASE).companions;

function only(list: readonly Guest[], id: string): Guest {
  const found = list.find((one) => one.id === id);
  if (found == null) throw new Error(id);

  return found;
}

function holderRows(list: readonly Guest[], choice: 'coming' | 'notComing'): number {
  const { view } = viewOf(list, choice, '', new Set(), null);
  if (view.kind !== 'rows') throw new Error(view.kind);

  return view.rows.filter((row) => row.person.id === CHIEF).length;
}

describe('the named guest in a household (sc-5223)', () => {
  it('reads the Chief case: Not coming in a household on Coming, 3 of 4 coming', () => {
    expect(CHIEF_CASE.notComingByGuest).toBe(true);
    expect(comingWithout(CHIEF_CASE)).toBe(true);
    expect(ownStateOf(CHIEF_CASE)).toBe('notComing');
    expect(householdCount(CHIEF_CASE)).toEqual({ coming: 3, people: 4 });
    expect(HW.comingOf(3, 4)).toBe('3 of 4 coming');
    expect(answeredAsHousehold(CHIEF_CASE)).toBe(true);
  });

  it('gives everyone Not coming in a household Not coming, and the named guest Not sure yet with companions Held', () => {
    const notComing = chiefHousehold('notComing');
    const notSure = chiefHousehold('notSure');

    expect(ownStateOf(notComing)).toBe('notComing');
    expect(notComing.companions.every((one) => one.reply === 'notComing')).toBe(true);
    expect(householdCount(notComing)).toEqual({ coming: 0, people: 4 });
    expect(ownStateOf(notSure)).toBe('notSure');
    expect(notSure.companions.every((one) => one.reply === 'held')).toBe(true);
    expect(comingWithout(notComing) || comingWithout(notSure)).toBe(false);
    expect('notComingByGuest' in notComing || 'notComingByGuest' in notSure).toBe(false);
  });

  it('has no own state, and no Answered as a household, for any other guest', () => {
    const plain = withHousehold(CHIEF_CASE, false);

    expect(ownStateOf(plain)).toBeNull();
    expect(answeredAsHousehold(plain)).toBe(false);
    expect(answeredAsHousehold(withMark({ ...CHIEF_CASE, reply: 'noReply' }, false))).toBe(false);
  });

  it('derives the household’s reply: Coming when anyone is, Not coming when nobody is', () => {
    expect(householdReplyOf(false, 3)).toBe('coming');
    expect(householdReplyOf(true, 0)).toBe('coming');
    expect(householdReplyOf(false, 0)).toBe('notComing');
  });
});

describe('the guest form in the Chief case (sc-5223)', () => {
  const next = (household: boolean, companions: (typeof ADAEZE)[]) => ({
    household,
    companions: companions.filter((one) => one != null),
  });

  it('refuses the switch off, no places, and taking the last place on Coming', () => {
    expect(householdRefused(CHIEF_CASE, next(false, [ADAEZE, KAMSI, PLACE]))).toBe(true);
    expect(householdRefused(CHIEF_CASE, next(true, []))).toBe(true);
    expect(householdRefused(CHIEF_CASE, next(true, [{ id: null, name: '' }]))).toBe(true);
    expect(HW.comingWithout('Chief Okonkwo-Williams')).toBe(
      'Chief Okonkwo-Williams’s household is coming without them. Change the reply first.',
    );
  });

  it('lets every other change through while a place on Coming is left', () => {
    expect(householdRefused(CHIEF_CASE, next(true, [ADAEZE, KAMSI]))).toBe(false);
    expect(householdRefused(CHIEF_CASE, next(true, [PLACE]))).toBe(false);
  });

  it('refuses nothing outside the Chief case', () => {
    for (const reply of ['notComing', 'notSure'] as const)
      expect(householdRefused(chiefHousehold(reply), next(false, []))).toBe(false);
    expect(householdRefused(withMark(CHIEF_CASE, false), next(false, [ADAEZE, KAMSI, PLACE]))).toBe(
      false,
    );
  });

  it('turns the switch off when places go to 0, and leaves it alone otherwise', () => {
    const on = { ...valuesOf(CHIEF_CASE), household: true };

    expect(settledPlaces({ ...on, companions: [] }).household).toBe(false);
    expect(settledPlaces(on).household).toBe(true);
  });
});

describe('saving the switch keeps the reply (sc-5223)', () => {
  const plain = (reply: 'coming' | 'notComing' | 'notSure'): Guest =>
    withHousehold(chiefHousehold(reply), false);

  it('makes the named guest Coming when the reply is Coming', () => {
    const on = withHousehold(plain('coming'), true);

    expect(on.reply).toBe('coming');
    expect(ownStateOf(on)).toBe('coming');
    expect(on.notComingByGuest).toBeUndefined();
    expect(householdCount(on)).toEqual({ coming: 4, people: 4 });
  });

  it('makes everyone Not coming when the reply is Not coming, and Held again when turned off', () => {
    const off = plain('notComing');

    expect(off.companions.every((one) => one.reply === 'held')).toBe(true);
    const on = withHousehold(off, true);

    expect(on.reply).toBe('notComing');
    expect(on.companions.every((one) => one.reply === 'notComing')).toBe(true);
  });

  it('keeps Not sure yet as it is, and drops the named guest’s own state when off', () => {
    expect(withHousehold(plain('notSure'), true).companions).toEqual(plain('notSure').companions);
    expect(withHousehold(CHIEF_CASE, false).notComingByGuest).toBeUndefined();
  });

  it('is saved from the form, and forced off when the form has no places', () => {
    const list = [plain('coming')];
    const saved = saveGuest(list, CHIEF, { ...valuesOf(list[0] ?? null), household: true }, DAY);

    expect(only(saved, CHIEF).invitedAsHousehold).toBe(true);
    const none = saveGuest(saved, CHIEF, { ...valuesOf(only(saved, CHIEF)), companions: [] }, DAY);

    expect(only(none, CHIEF).invitedAsHousehold).toBe(false);
  });

  it('adds a household only with a place', () => {
    const one = { ...valuesOf(null), name: 'Ada Obi', household: true };
    const withPlace = addGuest([], { ...one, companions: [{ id: null, name: '' }] }, DAY);
    const without = addGuest([], one, DAY);

    expect(withPlace[0]?.invitedAsHousehold).toBe(true);
    expect(without[0]?.invitedAsHousehold).toBeUndefined();
  });
});

describe('Record a reply on a household (sc-5223)', () => {
  const companions = CHIEF_CASE.companions.map((one) => one.id);

  it('lists the named guest unticked in the Chief case, ticked otherwise', () => {
    expect(holderTicked(CHIEF_CASE)).toBe(false);
    expect(holderTicked(chiefHousehold('notSure'))).toBe(true);
    expect(holderTicked(withHousehold(CHIEF_CASE, false))).toBe(false);
  });

  it('refuses Coming with every row unticked, and only on a household', () => {
    expect(recordRefused(CHIEF_CASE, 'coming', new Set())).toBe(true);
    expect(recordRefused(CHIEF_CASE, 'notComing', new Set())).toBe(false);
    expect(recordRefused(CHIEF_CASE, 'coming', new Set([CHIEF]))).toBe(false);
    expect(recordRefused(withHousehold(CHIEF_CASE, false), 'coming', new Set())).toBe(false);
    expect(HW.tickWhoComing).toBe('Tick who is coming, or choose Not coming.');
  });

  it('records the household Coming and each person by their tick', () => {
    const list = recordReply([CHIEF_CASE], CHIEF, 'coming', 'By phone', new Set(companions), DAY);
    const after = only(list, CHIEF);

    expect(notComingRecorded(CHIEF_CASE, 'coming', new Set(companions))).toBe(true);
    expect(after.reply).toBe('coming');
    expect(after.notComingByGuest).toBe(true);
    expect(householdCount(after)).toEqual({ coming: 3, people: 4 });
  });

  it('records Not coming and Not sure yet as the household’s, with no own state', () => {
    const notComing = only(
      recordReply([CHIEF_CASE], CHIEF, 'notComing', 'By phone', new Set(), DAY),
      CHIEF,
    );
    const notSure = only(
      recordReply([CHIEF_CASE], CHIEF, 'notSure', 'By phone', new Set(), DAY),
      CHIEF,
    );

    expect(notComing.notComingByGuest).toBeUndefined();
    expect(ownStateOf(notComing)).toBe('notComing');
    expect(notSure.notComingByGuest).toBeUndefined();
    expect(notSure.companions.every((one) => one.reply === 'held')).toBe(true);
  });
});

describe('the states (sc-5223)', () => {
  const keys = GUESTS_STATES.map((one) => one.key).filter((key) => key.startsWith('household'));

  it('links every one from the demo’s home', () => {
    const linked = GUESTS_PAGES.flatMap((page) => page.states.map((state) => state.to));

    expect(keys).toHaveLength(14);
    for (const key of keys) expect(linked).toContain(`/demo/guests?state=${key}`);
  });

  it('opens each with the Chief’s household on the list, and the row on the household’s reply', () => {
    for (const key of keys) {
      const start = guestsStart(key, new URLSearchParams());

      expect(
        start.list.filter((one) => one.id === CHIEF),
        key,
      ).toHaveLength(1);
    }
    const { list } = guestsStart('householdList', new URLSearchParams());

    expect(only(list, CHIEF).reply).toBe('coming');
    expect(countsOf(list).all).toBe(countsOf(list.filter((one) => one.id !== CHIEF)).all + 4);
  });

  it('counts the named guest declined on sc-99’s card, and the row and its filter on Coming', () => {
    const { list } = guestsStart('householdList', new URLSearchParams());
    const others = countsOf(list.filter((one) => one.id !== CHIEF));
    const counts = countsOf(list);

    expect(counts.coming).toBe(others.coming + 3);
    expect(counts.notComing).toBe(others.notComing + 1);
    expect(holderRows(list, 'coming')).toBe(1);
    expect(holderRows(list, 'notComing')).toBe(0);
  });
});
