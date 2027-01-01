import type { Seating, SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  bringsNewGuests,
  keepAccessRequests,
  partyTitle,
  peopleInParties,
  pickedParty,
  seatingName,
  sharedCounts,
  shownParties,
  unseatedComing,
  waitingParties,
} from './seatingGuests.ts';

function guest(id: string, over: Partial<SeatingGuest> = {}): SeatingGuest {
  return {
    id,
    fullName: id,
    leadId: null,
    position: 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
    ...over,
  };
}

describe('waitingParties', () => {
  it('waits a household coming without its named guest, who is not on the plan, as one party', () => {
    const guests = [
      guest('your-guest', { fullName: null, leadId: 'chief', position: 3 }),
      guest('kamsi', { leadId: 'chief', position: 2 }),
      guest('ifeoma', { leadId: 'chief', position: 1 }),
      guest('ada', { position: 0 }),
    ];

    expect(
      waitingParties(guests).map((party) => [party.lead.id, party.companions.map((one) => one.id)]),
    ).toEqual([
      ['ada', []],
      ['ifeoma', ['kamsi', 'your-guest']],
    ]);
    expect(unseatedComing(guests).map((one) => one.id)).toEqual([
      'ada',
      'ifeoma',
      'kamsi',
      'your-guest',
    ]);
  });

  it('leads with a named companion while one waits, and with the unnamed place once they are seated', () => {
    const seated = { kind: 'table' as const, id: 't', seat: 1 };
    const guests = [
      guest('ifeoma', { leadId: 'chief', position: 1, seat: seated }),
      guest('your-guest', { fullName: null, leadId: 'chief', position: 2 }),
    ];

    expect(waitingParties(guests).map((party) => party.lead.id)).toEqual(['your-guest']);
  });

  it('groups a seated lead’s waiting unnamed companions first, with named companions still separate', () => {
    const seat = { kind: 'table', id: 't', seat: 1 } as const;
    const companion = { fullName: null, leadId: 'chief' };
    const guests = [
      guest('other'),
      guest('chief', { fullName: 'Ada Obi', seat }),
      guest('first', { ...companion, position: 1 }),
      guest('second', { ...companion, position: 2 }),
      guest('already-seated', { ...companion, seat: { ...seat, seat: 2 }, position: 3 }),
      guest('Chidi', { leadId: 'chief', position: 4 }),
      guest('unsure', { reply: 'maybe', position: 5 }),
      guest('unsure-lead', { reply: 'maybe', seat: { ...seat, seat: 3 } }),
      guest('unsure-companion', { ...companion, leadId: 'unsure-lead', reply: 'maybe' }),
    ];
    const parties = waitingParties(guests);
    const first = parties[0]!;
    const t = (key: string, values?: Record<string, string | number>) =>
      key === 'guestList.guestOf'
        ? `Guest of ${values?.host}`
        : `${values?.name} + ${values?.count}`;

    expect(parties.map((party) => party.lead.id)).toEqual(['first', 'other', 'Chidi', 'unsure']);
    expect(partyTitle(t, first)).toBe('Guest of Ada Obi + 1');
    expect(first.companions.map((one) => one.id)).toEqual(['second']);
    expect(pickedParty({ guests } as Parameters<typeof pickedParty>[0], 'first')).toEqual(first);
    expect(unseatedComing(guests).map((one) => one.id)).toEqual([
      'first',
      'second',
      'other',
      'Chidi',
    ]);
    expect(peopleInParties(shownParties(parties, { unsure: false, search: '', groups: [] }))).toBe(
      4,
    );
    expect(peopleInParties(shownParties(parties, { unsure: true, search: '', groups: [] }))).toBe(
      5,
    );
    const afterOne = guests.map((one) =>
      one.id === 'first' ? { ...one, seat: { ...seat, seat: 4 } } : one,
    );
    expect(partyTitle(t, waitingParties(afterOne)[0]!)).toBe('Guest of Ada Obi');
    const afterBoth = afterOne.map((one) =>
      one.id === 'second' ? { ...one, seat: { ...seat, seat: 5 } } : one,
    );
    expect(waitingParties(afterBoth).map((party) => party.lead.id)).toEqual([
      'other',
      'Chidi',
      'unsure',
    ]);
  });
});

describe('seatingName', () => {
  const t = (key: string, values?: Record<string, string | number>) =>
    `${key}:${JSON.stringify(values ?? {})}`;

  it('reads an unnamed place of a household coming without its named guest as theirs', () => {
    expect(
      seatingName(t, guest('your-guest', { fullName: null, leadId: 'chief', household: 'Chief' })),
    ).toBe('guestList.guestOf:{"host":"Chief"}');
  });

  it('keeps a name, and leaves an unnamed place whose named guest is on the plan blank', () => {
    expect(seatingName(t, guest('ifeoma', { household: 'Chief' }))).toBe('ifeoma');
    expect(seatingName(t, guest('your-guest', { fullName: null, leadId: 'chief' }))).toBe('');
  });
});

describe('partyTitle', () => {
  const t = (key: string, values?: Record<string, string | number>) =>
    key === 'guestList.guestOf' ? `Guest of ${values?.host}` : `${values?.name} + ${values?.count}`;
  const household = { leadId: 'chief', household: 'Chief Okonkwo-Williams' };
  const seated = { kind: 'table' as const, id: 't', seat: 1 };
  const titles = (guests: SeatingGuest[]) =>
    waitingParties(guests).map((party) => partyTitle(t, party));

  it('titles a household coming without its named guest by its first named companion, then its unnamed place', () => {
    const guests = [
      guest('place', { ...household, fullName: null, position: 1 }),
      guest('Ifeoma Okonkwo-Williams', { ...household, position: 2 }),
      guest('Kamsi Okonkwo-Williams', { ...household, position: 3 }),
    ];

    expect(titles(guests)).toEqual(['Ifeoma Okonkwo-Williams + 2']);
    expect(
      titles(guests.map((one) => (one.fullName == null ? one : { ...one, seat: seated }))),
    ).toEqual(['Guest of Chief Okonkwo-Williams']);
  });

  it('titles a household with nobody named by the named guest it is coming without', () => {
    const guests = [1, 2, 3].map((position) =>
      guest(`place${position}`, { ...household, fullName: null, position }),
    );

    expect(titles(guests)).toEqual(['Guest of Chief Okonkwo-Williams + 2']);
  });
});

describe('shownParties', () => {
  it('finds a household coming without its named guest by that guest’s name', () => {
    const household = { leadId: 'chief', household: 'Chief Okonkwo-Williams' };
    const parties = waitingParties([
      guest('place', { ...household, fullName: null, position: 1 }),
      guest('Amaka Eze', { position: 2 }),
    ]);
    const search = (text: string) =>
      shownParties(parties, { unsure: false, search: text, groups: [] }).map(
        (party) => party.lead.id,
      );

    expect(search('chief')).toEqual(['place']);
    expect(search('Okonkwo')).toEqual(['place']);
    expect(search('amaka')).toEqual(['Amaka Eze']);
  });
});

describe('a plan heard live, which never says what its guests wrote (sc-202198)', () => {
  const seating = (...guests: SeatingGuest[]): Seating => ({
    measurementSystem: 'metric',
    plan: { guests } as unknown as SeatingPlan,
  });
  const noPlan: Seating = { measurementSystem: 'metric', plan: null };
  const ada = guest('ada', { accessRequest: 'Room for my guide dog.' });
  const seat = { kind: 'table', id: 't1', seat: 1 } as const;

  it('keeps the request of a guest already on screen, on the seat the plan now gives them', () => {
    const kept = keepAccessRequests(seating(guest('ada', { seat }), guest('bo')), seating(ada));

    expect(kept.plan?.guests).toEqual([{ ...ada, seat }, guest('bo')]);
  });

  it('brings nobody new when it moves, renames or drops a guest', () => {
    const before = seating(ada, guest('bo'));

    expect(bringsNewGuests(seating(guest('ada', { seat }), guest('bo')), before)).toBe(false);
    expect(bringsNewGuests(seating(guest('ada', { fullName: 'Ada' })), before)).toBe(false);
    expect(bringsNewGuests(noPlan, before)).toBe(false);
  });

  it('brings new guests when one joins, or when the screen had no plan', () => {
    expect(bringsNewGuests(seating(guest('ada'), guest('bo')), seating(ada))).toBe(true);
    expect(bringsNewGuests(seating(guest('ada')), noPlan)).toBe(true);
    expect(bringsNewGuests(seating(guest('ada')), null)).toBe(true);
    expect(bringsNewGuests(seating(), noPlan)).toBe(false);
  });
});

describe('sharedCounts', () => {
  const seat = { id: 'table-1', seat: 1 } as SeatingGuest['seat'];

  it('counts Coming guests alone, by whether they have a chair', () => {
    const guests = [
      guest('ada', { seat }),
      guest('ben'),
      guest('cleo', { reply: 'maybe', seat }),
      guest('dayo', { reply: 'noReply' }),
    ];

    expect(sharedCounts({ guests })).toEqual({ seated: 1, unseated: 1 });
    expect(sharedCounts({ guests: [] })).toEqual({ seated: 0, unseated: 0 });
  });
});
