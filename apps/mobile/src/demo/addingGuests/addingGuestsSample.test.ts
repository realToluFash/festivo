import { nameKey } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { countsOf, totalsOf } from '../guestList/guestListRules.ts';
import { SORTED, named } from '../guestList/guestListSample.ts';
import { judged, listedOf, matchesOf, readContacts, summaryOf } from './addingGuestsRules.ts';
import {
  CONTACTS,
  MANY,
  MANY_FIXED,
  MANY_NEW,
  SIX,
  TICKED,
  TWICE_AND_ONE,
  withFunmi,
} from './addingGuestsSample.ts';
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

  it('has nobody to fix and one name on the list in the 312 a save goes through', () => {
    const { rows } = readContacts(MANY_FIXED.slice(0, 250), LISTED);
    const { fix, guests, listed } = summaryOf(judged(rows, LISTED));

    expect([MANY_FIXED.length, fix, guests, listed]).toEqual([312, 0, 249, 1]);
    expect(MANY_FIXED.slice(250, 258).map(({ name }) => name)).toEqual([
      'Chinedu Obi',
      'Funke Ajayi',
      'Jean-Luc Fabre',
      'Kelechi Uche',
      'Lindiwe Dube',
      'Marta Queiroz',
      'Olumide Bankole',
      'Zainab Sule',
    ]);
  });

  it('has 312 that are all new, and 501, with no name twice', () => {
    for (const [pick, many] of [
      [MANY_NEW, 312],
      [TWICE_AND_ONE, 501],
    ] as const)
      expect([pick.length, new Set(pick.map(({ name }) => nameKey(name))).size]).toEqual([
        many,
        many,
      ]);
    expect(
      summaryOf(judged(readContacts(MANY_NEW.slice(0, 250), LISTED).rows, LISTED)),
    ).toMatchObject({ fix: 0, guests: 250, listed: 0 });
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
