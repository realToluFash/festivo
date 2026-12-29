import { nameKey } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { countsOf, totalsOf } from '../guestList/guestListRules.ts';
import { SORTED, named } from '../guestList/guestListSample.ts';
import { judged, listedOf, matchesOf, readContacts } from './addingGuestsRules.ts';
import { CONTACTS, MANY, SIX, TICKED, withFunmi } from './addingGuestsSample.ts';
import { STARTS, STATE_KEYS, stateHref, stateKeyOf } from './addingGuestsStates.ts';

const LISTED = listedOf(SORTED);

describe('the sample contacts', () => {
  it('has one name on the guest list among the 312, and no name twice', () => {
    const { rows } = readContacts(MANY.slice(0, 250), LISTED);
    const rest = readContacts(MANY.slice(250), LISTED).rows;
    const matched = [...rows, ...rest].filter(
      (_, at) => matchesOf([...rows, ...rest], LISTED)[at] != null,
    );

    expect(matched.map((row) => row.name)).toEqual(['Kwame Mensah']);
    expect(new Set(MANY.map((one) => nameKey(one.name))).size).toBe(312);
  });

  it('needs three rows fixed, all in the six, whatever number is read', () => {
    const { rows } = readContacts(MANY.slice(6, 256), LISTED);

    expect(judged(rows, LISTED).filter((one) => one.fix)).toEqual([]);
  });

  it('opens Choose people with the six ticked', () => {
    expect(TICKED.map((at) => CONTACTS[at])).toEqual([...SIX]);
  });
});

describe('the list with Funmi Ogunlesi on it herself', () => {
  it('changes no count', () => {
    expect(totalsOf(withFunmi())).toEqual(totalsOf(SORTED));
    expect(countsOf(withFunmi())).toEqual(countsOf(SORTED));
    expect(named('Funmi Ogunlesi', withFunmi())).toMatchObject({
      reply: 'coming',
      invited: true,
      group: 'Old school friends',
    });
  });
});

describe('the states', () => {
  it('has a start for each, and opens the top of the list for one it does not know', () => {
    for (const state of STATE_KEYS) expect(STARTS[state]).toBeDefined();
    expect(stateKeyOf('nothing')).toBe('top');
    expect(stateHref('to-fix')).toBe('/demo/adding-guests?state=to-fix');
  });
});
