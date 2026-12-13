import type { SeatingGuest } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { unseatedComing, waitingParties } from './seatingGuests.ts';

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
