import type { SeatingGuest } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  partyTitle,
  seatingName,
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

  it('still leaves an unnamed place out while their named guest is seated', () => {
    const guests = [
      guest('chief', { seat: { kind: 'table', id: 't', seat: 1 } }),
      guest('your-guest', { fullName: null, leadId: 'chief', position: 1 }),
    ];

    expect(waitingParties(guests)).toEqual([]);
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
