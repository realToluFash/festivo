import { describe, expect, it } from 'vitest';

import {
  NOBODY_ELSE,
  type PresenceState,
  QUIET_MS,
  type SayChosen,
  beat,
  chairChosenBy,
  chairMarksOf,
  changed,
  chose,
  chosenBy,
  colleaguesOf,
  departed,
  listed,
  quieted,
  ringsOf,
  ringsOnChair,
  woke,
} from './planPresence.ts';
import { type ColleagueChoice, type PlanSubscriber } from './seatingPresence.ts';

const ME = 'u_me';
const say = (key: 'joinedPlan' | 'leftPlan', name: string) => `${key} ${name}`;
const tab = (subscriber: string, userId: string, name: string): PlanSubscriber => ({
  subscriber,
  userId,
  name,
  editor: true,
  active: true,
});
const KEMI = tab('k1', 'u_kemi', 'Kemi Adeyemi');
const PRIYA = tab('p1', 'u_priya', 'Priya Shah');
const SELF = tab('m1', ME, 'Ngozi Eze');

function withKemiChoosing(at: number): PresenceState {
  const here = listed(NOBODY_ELSE, [SELF, KEMI], at);

  return {
    ...here,
    chosen: [{ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } }],
  };
}

describe('a connection that dies without a word (sc-4719, #62200)', () => {
  it('keeps a colleague heard within the quiet time, and lets them go after it, well inside 30 seconds', () => {
    const state = withKemiChoosing(0);

    expect(quieted(state, QUIET_MS, ME, say)).toBe(state);
    const gone = quieted(state, QUIET_MS + 1, ME, say);

    expect(QUIET_MS).toBeLessThanOrEqual(15_000);
    expect(colleaguesOf(gone, ME)).toEqual([]);
    expect(ringsOf(gone, ME, 'en')).toEqual({});
    expect(gone.spoken).toBe('leftPlan Kemi Adeyemi');
  });

  it('names everyone who went quiet in the same moment, not only the last', () => {
    const gone = quieted(listed(NOBODY_ELSE, [SELF, KEMI, PRIYA], 0), 20_000, ME, say);

    expect(gone.spoken).toBe('leftPlan Kemi Adeyemi leftPlan Priya Shah');
  });

  it('keeps a colleague who keeps saying they are here', () => {
    let state = withKemiChoosing(0);
    for (let at = 5_000; at <= 60_000; at += 5_000) {
      state = quieted(beat(state, 'u_kemi', at, say), at + 1_000, ME, say);
    }

    expect(colleaguesOf(state, ME).map((one) => one.name)).toEqual(['Kemi Adeyemi']);
    expect(Object.keys(ringsOf(state, ME, 'en'))).toEqual(['t1']);
  });

  it('brings a quiet colleague back, ring and all, when they are heard again', () => {
    const gone = quieted(withKemiChoosing(0), 20_000, ME, say);
    const back = beat(gone, 'u_kemi', 21_000, say);

    expect(colleaguesOf(back, ME).map((one) => one.name)).toEqual(['Kemi Adeyemi']);
    expect(Object.keys(ringsOf(back, ME, 'en'))).toEqual(['t1']);
    expect(back.spoken).toBe('joinedPlan Kemi Adeyemi');
  });

  it('brings them back on a new connection of theirs, and says nothing when their last tab then closes', () => {
    const gone = quieted(withKemiChoosing(0), 20_000, ME, say);
    const renewed = changed(gone, tab('k2', 'u_kemi', 'Kemi Adeyemi'), ME, say, 21_000);

    expect(colleaguesOf(renewed, ME)).toHaveLength(1);
    expect(renewed.spoken).toBe('joinedPlan Kemi Adeyemi');

    const closedQuiet = changed(gone, { ...KEMI, active: false }, ME, say, 22_000);
    expect(closedQuiet.spoken).toBe(gone.spoken);
  });

  it('lets nobody go while your own connection is lost, and draws no colleague’s ring then', () => {
    const lost = { ...withKemiChoosing(0), connection: 'lost' as const };

    expect(quieted(lost, 60_000, ME, say)).toBe(lost);
    expect(ringsOf(lost, ME, 'en')).toEqual({});
  });

  it('gives everyone listed afresh on reconnecting the quiet time again, but not one already quiet', () => {
    const gone = quieted(listed(NOBODY_ELSE, [SELF, KEMI, PRIYA], 0), 20_000, ME, say);
    const kemiBack = beat(gone, 'u_kemi', 20_000, say);
    const relisted = listed(kemiBack, [SELF, KEMI, PRIYA], 40_000);

    expect(colleaguesOf(quieted(relisted, 50_000, ME, say), ME).map((one) => one.name)).toEqual([
      'Kemi Adeyemi',
    ]);
  });

  it('lets nobody go on waking from a held-back page, and gives everyone not already quiet the quiet time again', () => {
    const kemiQuiet = quieted(listed(NOBODY_ELSE, [SELF, KEMI], 0), 20_000, ME, say);
    const withPriya = listed(kemiQuiet, [SELF, KEMI, PRIYA], 20_000);
    const awake = woke(withPriya, 80_000);

    expect(awake.spoken).toBe(withPriya.spoken);
    expect(quieted(awake, 80_000 + QUIET_MS, ME, say)).toBe(awake);
    expect(colleaguesOf(awake, ME).map((one) => one.name)).toEqual(['Priya Shah']);
  });

  it('never lets yourself go', () => {
    const state = listed(NOBODY_ELSE, [SELF], 0);

    expect(quieted(state, 60_000, ME, say)).toBe(state);
  });
});

describe('one person on a desk and a tablet (sc-60716)', () => {
  const KEMI_TABLET = tab('k2', 'u_kemi', 'Kemi Adeyemi');

  it('shows them once, and says nothing when their second device arrives', () => {
    const desk = changed(listed(NOBODY_ELSE, [SELF], 0), KEMI, ME, say, 1);
    const both = changed({ ...desk, spoken: '' }, KEMI_TABLET, ME, say, 2);

    expect(colleaguesOf(both, ME).map((one) => one.name)).toEqual(['Kemi Adeyemi']);
    expect(both.spoken).toBe('');
  });

  it('outlines only the item they chose last, on either device, and clearing it on either removes it', () => {
    const both = listed(NOBODY_ELSE, [SELF, KEMI, KEMI_TABLET], 0);
    const atDesk = chose(both, {
      userId: 'u_kemi',
      chosen: { kind: 'table', id: 't1', chair: null },
    });
    const onTablet = chose(atDesk, {
      userId: 'u_kemi',
      chosen: { kind: 'row', id: 'r1', chair: null },
    });

    expect(Object.keys(ringsOf(onTablet, ME, 'en'))).toEqual(['r1']);
    expect(ringsOf(chose(onTablet, { userId: 'u_kemi', chosen: null }), ME, 'en')).toEqual({});
  });

  it('keeps their chip and outline, unannounced, when one device leaves, and lets them go when the last does', () => {
    const both = chose(listed(NOBODY_ELSE, [SELF, KEMI, KEMI_TABLET], 0), {
      userId: 'u_kemi',
      chosen: { kind: 'table', id: 't1', chair: null },
    });
    const tabletGone = changed(both, { ...KEMI_TABLET, active: false }, ME, say, 1);

    expect(colleaguesOf(tabletGone, ME)).toHaveLength(1);
    expect(Object.keys(ringsOf(tabletGone, ME, 'en'))).toEqual(['t1']);
    expect(tabletGone.spoken).toBe('');

    const closing = changed(tabletGone, { ...KEMI, active: false }, ME, say, 2);
    const gone = departed(closing, KEMI.subscriber, ME, say);

    expect(colleaguesOf(gone, ME)).toEqual([]);
    expect(ringsOf(gone, ME, 'en')).toEqual({});
    expect(gone.spoken).toBe('leftPlan Kemi Adeyemi');
  });

  it('keeps the choice of one the hub leaves out, for when they are shown again, and drops it when they arrive afresh (sc-157931)', () => {
    const choosing = chose(listed(NOBODY_ELSE, [SELF, KEMI], 0), {
      userId: 'u_kemi',
      chosen: { kind: 'table', id: 't1', chair: null },
    });
    const leftOut = listed(choosing, [SELF], 1);

    expect(ringsOf(leftOut, ME, 'en')).toEqual({});
    expect(Object.keys(ringsOf(listed(leftOut, [SELF, KEMI], 2), ME, 'en'))).toEqual(['t1']);
    expect(ringsOf(changed(leftOut, KEMI, ME, say, 2), ME, 'en')).toEqual({});
  });

  it('never lists you among your colleagues, though you are on two devices', () => {
    const state = listed(NOBODY_ELSE, [SELF, tab('m2', ME, 'Ngozi Eze'), KEMI], 0);

    expect(colleaguesOf(state, ME).map((one) => one.userId)).toEqual(['u_kemi']);
  });

  it('never outlines a viewer’s choice', () => {
    const viewer = { ...PRIYA, editor: false };
    const state = chose(listed(NOBODY_ELSE, [SELF, viewer], 0), {
      userId: 'u_priya',
      chosen: { kind: 'table', id: 't1', chair: null },
    });

    expect(colleaguesOf(state, ME).map((one) => one.editor)).toEqual([false]);
    expect(ringsOf(state, ME, 'en')).toEqual({});
  });
});

describe('colleagues on one item, in the order they chose it (sc-60717)', () => {
  const NGOZI = tab('n1', 'u_ngozi', 'Ngozi Eze');
  const TOM = tab('t1', 'u_tom', 'Tom Baker');
  const table4 = { kind: 'table' as const, id: 't4', chair: null };
  const inOrder = (state: PresenceState) =>
    (ringsOf(state, ME, 'en')['t4'] ?? []).map((one) => one.name);
  const both = (): PresenceState =>
    [
      { userId: 'u_tom', chosen: table4, since: '2026-12-08T17:00:01.000+00:00' },
      { userId: 'u_ngozi', chosen: table4, since: '2026-12-08T17:00:02.000+00:00' },
    ].reduce(chose, listed(NOBODY_ELSE, [SELF, TOM, NGOZI], 0));

  it('keeps a choice told again to a newcomer where it was, whoever tells it again first', () => {
    const toldAgain = [
      { userId: 'u_ngozi', chosen: table4, since: '2026-12-08T17:00:02.000+00:00' },
      { userId: 'u_tom', chosen: table4, since: '2026-12-08T17:00:01.000+00:00' },
    ].reduce(chose, both());

    expect(inOrder(both())).toEqual(['Tom Baker', 'Ngozi Eze']);
    expect(inOrder(toldAgain)).toEqual(['Tom Baker', 'Ngozi Eze']);
  });

  it('orders choices heard in any order by when they were made, so a newcomer sees the same order', () => {
    const newcomer = [
      { userId: 'u_ngozi', chosen: table4, since: '2026-12-08T17:00:02.000+00:00' },
      { userId: 'u_tom', chosen: table4, since: '2026-12-08T17:00:01.000+00:00' },
    ].reduce(chose, listed(NOBODY_ELSE, [SELF, TOM, NGOZI], 0));

    expect(inOrder(newcomer)).toEqual(['Tom Baker', 'Ngozi Eze']);
  });

  it('puts a colleague who chooses again, anew, after those already there', () => {
    const away = chose(both(), {
      userId: 'u_tom',
      chosen: { kind: 'table', id: 't5', chair: null },
      since: '2026-12-08T17:00:03.000+00:00',
    });
    const back = chose(away, {
      userId: 'u_tom',
      chosen: table4,
      since: '2026-12-08T17:00:04.000+00:00',
    });

    expect(inOrder(back)).toEqual(['Ngozi Eze', 'Tom Baker']);
  });

  it('puts a choice that says nothing of when it was made last, as it is heard', () => {
    const unsaid = chose(both(), { userId: 'u_tom', chosen: table4 });

    expect(inOrder(unsaid)).toEqual(['Ngozi Eze', 'Tom Baker']);
  });
});

describe('colleagues who chose one item in the same instant, by name (sc-154013)', () => {
  const seat6 = { kind: 'seat' as const, id: 't2', chair: 6 };
  const INSTANT = '2026-12-12T10:00:00.000+00:00';
  const PRIYA_SHAH = tab('p1', 'u_priya', 'Priya Shah');
  const JULIEN = tab('j1', 'u_julien', 'Julien Moreau');
  const onSeat6 = (state: PresenceState, locale = 'en') =>
    (ringsOf(state, ME, locale)['t2'] ?? []).map((one) => one.name);
  const at = (userId: string, since?: string): ColleagueChoice =>
    since == null ? { userId, chosen: seat6 } : { userId, chosen: seat6, since };
  const tied = (...people: PlanSubscriber[]) =>
    people
      .map((one) => at(one.userId, INSTANT))
      .reduce(chose, listed(NOBODY_ELSE, [SELF, ...people], 0));

  it('puts two choices with the same since in order by name', () => {
    expect(onSeat6(tied(PRIYA_SHAH, JULIEN))).toEqual(['Julien Moreau', 'Priya Shah']);
    expect(onSeat6(tied(JULIEN, PRIYA_SHAH))).toEqual(['Julien Moreau', 'Priya Shah']);
  });

  it('keeps that order while each choice is told again ten times, in turns', () => {
    let state = tied(JULIEN, PRIYA_SHAH);
    for (let told = 0; told < 10; told++) {
      state = chose(state, at('u_priya', INSTANT));
      expect(onSeat6(state)).toEqual(['Julien Moreau', 'Priya Shah']);
      state = chose(state, at('u_julien', INSTANT));
      expect(onSeat6(state)).toEqual(['Julien Moreau', 'Priya Shah']);
    }
  });

  it('sorts names as the language does, not by code point', () => {
    const elodie = tab('e1', 'u_elodie', 'Élodie Martin');
    const emma = tab('e2', 'u_emma', 'Emma Clark');

    expect('Élodie Martin' < 'Emma Clark').toBe(false);
    expect(onSeat6(tied(emma, elodie), 'en')).toEqual(['Élodie Martin', 'Emma Clark']);
    expect(onSeat6(tied(emma, elodie), 'fr')).toEqual(['Élodie Martin', 'Emma Clark']);
  });

  it('keeps two colleagues with the same name in one order, whoever is heard first', () => {
    const first = tab('a1', 'u_a', 'Sam Okafor');
    const second = tab('b1', 'u_b', 'Sam Okafor');
    const ids = (state: PresenceState) =>
      (ringsOf(state, ME, 'en')['t2'] ?? []).map((one) => one.userId);

    expect(ids(tied(first, second))).toEqual(['u_a', 'u_b']);
    expect(ids(tied(second, first))).toEqual(['u_a', 'u_b']);
    expect(ids(chose(tied(first, second), at('u_a', INSTANT)))).toEqual(['u_a', 'u_b']);
  });

  it('puts a choice with no since after every one that has one, and several by name', () => {
    const kemi = tab('k1', 'u_kemi', 'Kemi Adeyemi');
    const state = [at('u_priya'), at('u_kemi'), at('u_julien', INSTANT)].reduce(
      chose,
      listed(NOBODY_ELSE, [SELF, PRIYA_SHAH, JULIEN, kemi], 0),
    );

    expect(onSeat6(state)).toEqual(['Julien Moreau', 'Kemi Adeyemi', 'Priya Shah']);
  });

  it('orders choices a millisecond apart by time, not by name', () => {
    const state = [
      at('u_priya', '2026-12-12T10:00:00.000+00:00'),
      at('u_julien', '2026-12-12T10:00:00.001+00:00'),
    ].reduce(chose, listed(NOBODY_ELSE, [SELF, PRIYA_SHAH, JULIEN], 0));

    expect(onSeat6(state)).toEqual(['Priya Shah', 'Julien Moreau']);
  });
});

describe('who chose an item, in its accessible name (sc-60716)', () => {
  const words: SayChosen = (key, { name, by, seat }) =>
    key === 'chosenBy' ? `${name}, chosen by ${by}` : `${name}, seat ${seat} chosen by ${by}`;
  const ring = (name: string, chair: number | null) => ({
    userId: name,
    name,
    initials: name.slice(0, 1),
    tone: 0,
    editor: true,
    chair,
  });

  it('names who chose it whole, then who chose each seat, listing names in the locale', () => {
    expect(
      chosenBy(words, 'en', 'Table 1', [
        ring('Kemi', null),
        ring('Priya', null),
        ring('Ana', 3),
        ring('Leo', 1),
        ring('Sam', 3),
      ]),
    ).toBe('Table 1, chosen by Kemi and Priya, seat 3 chosen by Ana and Sam, seat 1 chosen by Leo');
    expect(chosenBy(words, 'es', 'Mesa 1', [ring('Kemi', null), ring('Priya', null)])).toBe(
      'Mesa 1, chosen by Kemi y Priya',
    );
  });

  it('leaves an item nobody chose as it is', () => {
    expect(chosenBy(words, 'en', 'Table 1', [])).toBe('Table 1');
  });

  it('names a seat with only those who chose that seat', () => {
    const rings = [ring('Kemi', 3), ring('Priya', null)];

    expect(chairChosenBy(words, 'en', 'Seat 3', rings, 3)).toBe('Seat 3, chosen by Kemi');
    expect(chairChosenBy(words, 'en', 'Seat 2', rings, 2)).toBe('Seat 2');
  });
});

describe('a chair on a Tables card counts past three (sc-139836)', () => {
  const on = (names: string, chair: number | null = 1) =>
    names.split(' ').map((name) => ({ name, chair }));
  const marks = (rings: readonly { name: string; chair: number | null }[]) => {
    const { rings: ringed, more } = chairMarksOf(rings, 1);

    return { ringed: ringed.map((one) => one.name).join(' '), more };
  };

  it('rings one to three in the order they chose it, with no +n', () => {
    expect(marks(on('Priya'))).toEqual({ ringed: 'Priya', more: 0 });
    expect(marks(on('Priya Ana Julien'))).toEqual({ ringed: 'Priya Ana Julien', more: 0 });
  });

  it('rings the first two of four and counts the other two', () => {
    expect(marks(on('Priya Ana Julien Tom'))).toEqual({ ringed: 'Priya Ana', more: 2 });
  });

  it('rings the first two of five and counts the other three, while every name is still read', () => {
    const five = on('Priya Ana Julien Tom Ngozi').map((one) => ({
      ...one,
      userId: one.name,
      initials: one.name.slice(0, 1),
      tone: 0,
      editor: true,
    }));
    const words: SayChosen = (_key, { name, by }) => `${name}, chosen by ${by}`;

    expect(marks(five)).toEqual({ ringed: 'Priya Ana', more: 3 });
    expect(chairChosenBy(words, 'en', 'Seat 1', five, 1)).toBe(
      'Seat 1, chosen by Priya, Ana, Julien, Tom and Ngozi',
    );
  });

  it('rings all three left when one of the first two of four clears', () => {
    expect(marks(on('Ana Julien Tom'))).toEqual({ ringed: 'Ana Julien Tom', more: 0 });
  });

  it('leaves five on one chair uncapped for a List row, an open row and the Seats sheet', () => {
    expect(ringsOnChair(on('Priya Ana Julien Tom Ngozi'), 1).map((one) => one.name)).toEqual([
      'Priya',
      'Ana',
      'Julien',
      'Tom',
      'Ngozi',
    ]);
  });

  it('counts only those on that chair, not the whole card or another chair', () => {
    expect(marks([...on('Kemi Leo', null), ...on('Sam', 2), ...on('Priya Ana Julien')])).toEqual({
      ringed: 'Priya Ana Julien',
      more: 0,
    });
  });
});
