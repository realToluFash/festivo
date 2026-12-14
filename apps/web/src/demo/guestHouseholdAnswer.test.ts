import { describe, expect, it } from 'vitest';

import { startOf, wordsFor } from './guest.ts';
import { labelOf, placeOf, toggled } from './guestCompanions.ts';
import {
  CHIEF_CASE,
  GUEST_HOUSEHOLD_PAGES,
  GUEST_HOUSEHOLD_STATES,
  HOUSEHOLD,
  asksWho,
  greetsAs,
  householdCount,
  householdNames,
  householdReply,
  letsHousehold,
  ownToggled,
} from './guestHouseholdAnswer.ts';

const nobody = toggled(toggled(toggled(CHIEF_CASE, 'ifeoma'), 'kamsi'), 'place-3');

describe('a household’s reply (sc-5223)', () => {
  it('is Coming while any row is, the named guest’s own toggle included', () => {
    expect(householdReply(HOUSEHOLD)).toBe('coming');
    expect(householdReply(CHIEF_CASE)).toBe('coming');
    expect(householdReply(ownToggled(nobody))).toBe('coming');
    expect(householdReply(nobody)).toBe('notComing');
  });

  it('counts each person once: the Chief case is 3 of 4 coming', () => {
    expect(householdCount(HOUSEHOLD)).toEqual({ coming: 4, people: 4 });
    expect(householdCount(CHIEF_CASE)).toEqual({ coming: 3, people: 4 });
    expect(householdCount(nobody)).toEqual({ coming: 0, people: 4 });
  });

  it('lists who is coming and who is not, the named guest first', () => {
    expect(householdNames(CHIEF_CASE, 'en')).toEqual({
      coming: ['Ifeoma Okonkwo-Williams', 'Kamsi Okonkwo-Williams', 'Your guest 4'],
      notComing: ['Maria Fernanda Albuquerque Santos'],
    });
  });

  it('numbers an unnamed place from the named guest, so the fourth row is Your guest 4', () => {
    const unnamed = HOUSEHOLD.people[2]!;
    expect(placeOf(HOUSEHOLD, unnamed)).toBe(4);
    expect(labelOf(HOUSEHOLD, unnamed, 'en')).toBe('Your guest 4');
  });

  it('asks Who’s coming? only of a household with places', () => {
    expect(asksWho(HOUSEHOLD)).toBe(true);
    expect(asksWho({ ...HOUSEHOLD, household: false })).toBe(false);
    expect(asksWho({ ...HOUSEHOLD, places: 0, people: [] })).toBe(false);
  });
});

describe('the greeting on the returning page (sc-171838)', () => {
  it('greets the Chief case as Not coming, by the named guest’s own row', () => {
    expect(greetsAs(CHIEF_CASE, 'coming')).toBe('notComing');
  });

  it('leaves every other case as its answer', () => {
    expect(greetsAs(HOUSEHOLD, 'coming')).toBe('coming');
    expect(greetsAs(nobody, 'notComing')).toBe('notComing');
    expect(greetsAs(CHIEF_CASE, 'notSure')).toBe('notSure');
    expect(greetsAs({ ...CHIEF_CASE, household: false }, 'coming')).toBe('coming');
  });
});

describe('the door line (sc-171838)', () => {
  const coming = { answer: 'coming', on: '2026-10-27' } as const;

  it('lets the household in for the Chief case, whoever recorded the reply', () => {
    expect(letsHousehold({ party: CHIEF_CASE, recorded: coming })).toBe(true);
    expect(letsHousehold({ party: CHIEF_CASE, recorded: { ...coming, by: 'Amara' } })).toBe(true);
  });

  it('leaves every other case on today’s line', () => {
    expect(letsHousehold({ party: HOUSEHOLD, recorded: coming })).toBe(false);
    expect(letsHousehold({ party: nobody, recorded: { ...coming, answer: 'notComing' } })).toBe(
      false,
    );
    expect(letsHousehold({ party: CHIEF_CASE, recorded: { ...coming, answer: 'notSure' } })).toBe(
      false,
    );
    expect(letsHousehold({ party: { ...CHIEF_CASE, household: false }, recorded: coming })).toBe(
      false,
    );
    expect(letsHousehold({ party: CHIEF_CASE, recorded: null })).toBe(false);
  });

  it.each([
    ['en', 'It lets your household in. A screenshot works too.'],
    ['es', 'Con este código entra su hogar. También sirve una captura de pantalla.'],
    ['fr', 'Ce code fait entrer votre foyer. Une capture d’écran convient aussi.'],
    ['pt', 'Este código dá entrada ao seu agregado. Uma captura de ecrã também serve.'],
  ] as const)('is [l10n]’s words in %s', (lang, line) => {
    expect(wordsFor(lang).doorLine(3, true)).toBe(line);
    expect(wordsFor(lang).doorLine(3)).not.toBe(line);
  });
});

describe('the household’s demo states', () => {
  it('links each state once, and each opens as itself', () => {
    const linked = GUEST_HOUSEHOLD_PAGES.flatMap((page) => page.states).map((one) => one.to);
    expect(linked).toEqual(
      Object.keys(GUEST_HOUSEHOLD_STATES).map((state) => `/demo/guest?state=${state}`),
    );
    expect(startOf('householdChief').party).toEqual(CHIEF_CASE);
  });

  it('gives the kitchen no card for a named guest on Not coming', () => {
    const people = startOf('householdCheckChief').kitchen?.people.map((one) => one.key);
    expect(people).toEqual(['ifeoma', 'kamsi', 'place-3']);
  });
});
