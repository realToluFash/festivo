import type { Companion, Guest } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  answeredAsHousehold,
  comingWithout,
  holderStartsComing,
  householdCount,
  householdRefused,
  householdRows,
  isHousehold,
  nobodyTicked,
  ownState,
} from './guestHousehold.ts';

const place = (id: string, state: Companion['state']): Companion => ({
  id,
  fullName: null,
  state,
  coming: state !== 'notComing',
  namedByGuest: false,
});

function chief(reply: Guest['reply'], coming: boolean, states: Companion['state'][]): Guest {
  return {
    id: 'g1',
    fullName: 'Chief Okonkwo-Williams',
    greetAs: null,
    group: null,
    email: null,
    mobile: null,
    language: null,
    chosenLanguage: null,
    messageLanguage: null,
    reply,
    repliedAt: reply === 'noReply' ? null : '2026-12-13T10:00:00+01:00',
    invitation: { at: '2026-12-01T10:00:00+01:00', how: 'whatsapp', by: 'Folake Adeyemi' },
    companions: states.map((state, at) => place(`c${at + 1}`, state)),
    invitedAsHousehold: true,
    coming,
  };
}

const states = (guest: Guest) => householdRows(guest).map((row) => row.state);

describe('a household in the guest’s details (sc-164526)', () => {
  it('counts everybody Coming as 4 of 4, the named guest first', () => {
    const guest = chief('coming', true, ['coming', 'coming', 'coming']);

    expect(householdCount(guest)).toEqual({ coming: 4, people: 4 });
    expect(householdRows(guest)[0]).toEqual({ state: 'coming', holder: true });
    expect(states(guest)).toEqual(['coming', 'coming', 'coming', 'coming']);
  });

  it('counts the Chief case as 3 of 4, the named guest Not coming', () => {
    const guest = chief('coming', false, ['coming', 'coming', 'coming']);

    expect(householdCount(guest)).toEqual({ coming: 3, people: 4 });
    expect(ownState(guest)).toBe('notComing');
    expect(states(guest)).toEqual(['notComing', 'coming', 'coming', 'coming']);
  });

  it('counts Not coming as 0 of 4', () => {
    const guest = chief('notComing', true, ['notComing', 'notComing', 'notComing']);

    expect(householdCount(guest)).toEqual({ coming: 0, people: 4 });
    expect(states(guest)).toEqual(['notComing', 'notComing', 'notComing', 'notComing']);
  });

  it('reads Not sure yet with the named guest Not sure yet and the companions Held', () => {
    const guest = chief('maybe', true, ['held', 'held', 'held']);

    expect(householdCount(guest)).toEqual({ coming: 0, people: 4 });
    expect(states(guest)).toEqual(['maybe', 'held', 'held', 'held']);
  });

  it('shows the household once it has replied, and not before', () => {
    expect(answeredAsHousehold(chief('noReply', true, ['held']))).toBe(false);
    expect(answeredAsHousehold(chief('coming', false, ['coming']))).toBe(true);
    expect(answeredAsHousehold(chief('notComing', true, ['notComing']))).toBe(true);
    expect(answeredAsHousehold(chief('maybe', true, ['held']))).toBe(true);
  });

  it('shows no household on a guest who isn’t one, has no places, or walked in', () => {
    const coming = chief('coming', true, ['coming']);

    expect(answeredAsHousehold({ ...coming, invitedAsHousehold: false })).toBe(false);
    expect(answeredAsHousehold({ ...coming, companions: [] })).toBe(false);
    expect(answeredAsHousehold({ ...coming, walkIn: true })).toBe(false);
    expect(isHousehold({ ...coming, companions: [] })).toBe(false);
  });
});

describe('Record a reply on a household (sc-164526)', () => {
  it('starts the named guest as they are: the Chief case opens on Not coming', () => {
    expect(holderStartsComing(chief('coming', false, ['coming', 'coming', 'coming']))).toBe(false);
    expect(holderStartsComing(chief('noReply', true, ['held']))).toBe(true);
    const { coming: _, ...older } = chief('noReply', true, ['held']);

    expect(holderStartsComing(older)).toBe(true);
  });

  it('refuses Coming only with every row unticked', () => {
    expect(nobodyTicked('coming', 0)).toBe(true);
    expect(nobodyTicked('coming', 1)).toBe(false);
    expect(nobodyTicked('notComing', 0)).toBe(false);
    expect(nobodyTicked('maybe', 0)).toBe(false);
    expect(nobodyTicked(null, 0)).toBe(false);
  });
});

describe('a change to the form in the Chief case (sc-164526)', () => {
  const guest = chief('coming', false, ['coming', 'notComing', 'notComing']);
  const kept = (...ids: (string | null)[]) => ({
    household: true,
    companions: ids.map((id) => ({ id })),
  });

  it('is refused when it leaves nobody on Coming, or turns the household off', () => {
    expect(comingWithout(guest)).toBe(true);
    expect(householdRefused(guest, kept('c2', 'c3'))).toBe(true);
    expect(householdRefused(guest, kept())).toBe(true);
    expect(householdRefused(guest, { ...kept('c1'), household: false })).toBe(true);
  });

  it('works on anybody else, or with a new place added', () => {
    expect(householdRefused(guest, kept('c1', 'c3'))).toBe(false);
    expect(householdRefused(guest, kept('c2', null))).toBe(false);
  });

  it('works as before on any guest outside the Chief case', () => {
    expect(householdRefused(chief('coming', true, ['coming']), kept())).toBe(false);
    expect(householdRefused(chief('maybe', false, ['held']), kept())).toBe(false);
    expect(householdRefused({ ...guest, invitedAsHousehold: false }, kept('c2', 'c3'))).toBe(false);
  });
});
