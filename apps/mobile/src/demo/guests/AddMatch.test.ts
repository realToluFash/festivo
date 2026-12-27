import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LOCALES } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  ADD_MATCH_STATES,
  ADD_NAME_STATES,
  MATCH_WORDS,
  NAME_WORDS,
  contactMatches,
  guestToView,
  matchList,
  matchStartOf,
  matchedFields,
  nameOnly,
  peopleNamed,
  stillMatched,
} from './AddMatch.ts';
import { addNeedsStart } from './GuestNeedsStart.ts';
import { GUESTS_BOARDS } from './GuestsBoards.ts';
import { ADD_STATES, areaStart } from './GuestsModel.ts';
import { GUESTS } from './GuestsSample.ts';

const typed = (email: string, number: string, country = 'GB') => ({
  name: 'Adjoa Mensah',
  email,
  number,
  country,
});
const KWAME = GUESTS.find((g) => g.key === 'kwame');

function warnedOf(state: string) {
  const draft = matchStartOf(state)?.draft;
  if (draft == null) throw new Error(`${state} has no draft`);
  const list = matchList(state, GUESTS);

  return matchedFields(
    contactMatches(list, { ...draft, country: 'GB' }),
    peopleNamed(list, draft.name).length > 0,
  );
}

describe('Add guest with contact details already on the list (sc-202200)', () => {
  it('matches a number typed another way, by its E.164 value', () => {
    expect(KWAME?.phone).toBe('+44 7700 900412');
    for (const number of ['07700 900412', '7700900412', '+44 7700 900 412'])
      expect(contactMatches(GUESTS, typed('', number))).toEqual(['mobile']);
    expect(contactMatches(GUESTS, typed('', '07700 900413'))).toEqual([]);
    expect(contactMatches(GUESTS, typed('', '0803 555 0142', 'NG'))).toEqual(['mobile']);
    expect(contactMatches(GUESTS, typed('', '0803 555 0142', 'GB'))).toEqual([]);
  });

  it('matches an email address whatever its capitals and the spaces round it', () => {
    expect(contactMatches(GUESTS, typed(' Kwame.Mensah@Outlook.com ', ''))).toEqual(['email']);
    expect(contactMatches(GUESTS, typed('kwame.mensa@outlook.com', ''))).toEqual([]);
  });

  it('never matches a blank field, though guests on the list have none', () => {
    expect(GUESTS.some((g) => g.email == null)).toBe(true);
    expect(contactMatches(GUESTS, typed('  ', ''))).toEqual([]);
    expect(contactMatches([], typed('kwame.mensah@outlook.com', '07700 900412'))).toEqual([]);
  });

  it('lists each matched field once, in the form’s order, and leaves a name alone to its own warning', () => {
    expect(warnedOf('addMatchEmail')).toEqual(['email']);
    expect(warnedOf('addMatchMobile')).toEqual(['mobile']);
    expect(warnedOf('addMatchBoth')).toEqual(['email', 'mobile']);
    expect(warnedOf('addMatchSplit')).toEqual(['email', 'mobile']);
    expect(warnedOf('addMatchShared')).toEqual(['mobile']);
    expect(warnedOf('addMatchName')).toEqual(['name', 'email']);
    expect(warnedOf('addMatchFr')).toEqual(['name', 'email', 'mobile']);
    expect(nameOnly(matchedFields([], true))).toBe(true);
    expect(nameOnly(matchedFields(['email'], true))).toBe(false);
    expect(nameOnly(matchedFields(['email'], false))).toBe(false);
  });

  it('splits the match over two guests, and shares one number between two', () => {
    const split = matchStartOf('addMatchSplit')?.draft;
    expect(GUESTS.find((g) => g.email === split?.email)?.key).toBe('marta');
    expect(
      matchList('addMatchShared', GUESTS).filter((g) => g.phone === KWAME?.phone),
    ).toHaveLength(2);
    expect(matchList('addMatchMobile', GUESTS)).toHaveLength(GUESTS.length);
  });

  it('opens each state on Add guest from the demo’s list, with the whole draft', () => {
    for (const state of ADD_MATCH_STATES) {
      expect(ADD_STATES).toContain(state);
      expect(areaStart(state).overlay).toBe('add');
      expect(GUESTS_BOARDS.map((board) => board.href)).toContain(`/demo/guests?state=${state}`);
      const needs = addNeedsStart(state, GUESTS);
      expect(needs.pick).not.toBeNull();
      expect(needs.needs.note).not.toBe('');
      expect(needs.companionNeeds).toHaveLength(matchStartOf(state)?.draft.companions.length ?? 0);
    }
    expect(matchStartOf('addMatchReturned')?.open).toBe(false);
    expect(matchStartOf('addDuplicate')).toBeNull();
  });

  it('has the warning in every language, naming no guest', () => {
    expect(Object.keys(MATCH_WORDS).sort()).toEqual(LOCALES.map((one) => one.code).sort());
    for (const words of Object.values(MATCH_WORDS))
      expect([words.title, words.back, words.anyway].join(' ')).not.toMatch(/\{|\d/u);
  });
});

describe('Add guest with only the name already on the list (sc-202199)', () => {
  const viewedIn = (state: string) => {
    const draft = matchStartOf(state)?.draft;
    if (draft == null) throw new Error(`${state} has no draft`);
    const list = matchList(state, GUESTS);
    const named = peopleNamed(list, draft.name);
    const fields = matchedFields(
      contactMatches(list, { ...draft, country: 'GB' }),
      named.length > 0,
    );

    return { fields, named: named.length, opens: guestToView(fields, named)?.key ?? null };
  };

  it('opens the one guest, or the guest the one companion comes with', () => {
    expect(viewedIn('addNameOne')).toEqual({ fields: ['name'], named: 1, opens: 'marta' });
    expect(viewedIn('addNameCompanion')).toEqual({ fields: ['name'], named: 1, opens: 'ines' });
  });

  it('opens nobody for several people or a contact match, and warns all the same', () => {
    expect(viewedIn('addNameSeveral')).toEqual({ fields: ['name'], named: 2, opens: null });
    expect(viewedIn('addMatchName')).toEqual({
      fields: ['name', 'email'],
      named: 1,
      opens: null,
    });
  });

  it('counts a guest and their own companion of the same name as two people', () => {
    const [marta] = peopleNamed(GUESTS, 'Marta Silva');
    if (marta == null) throw new Error('Marta Silva is not in the sample');
    const both = { ...marta, companions: [{ name: 'marta  silva', kind: 'coming' as const }] };
    expect(guestToView(['name'], peopleNamed([both], 'Marta Silva'))).toBeNull();
  });

  it('matches nobody once they are removed, or while the name is blank', () => {
    const left = GUESTS.filter((g) => g.key !== 'marta');
    expect(peopleNamed(left, 'Marta Silva')).toEqual([]);
    expect(peopleNamed(GUESTS, '  ')).toEqual([]);
  });

  it('drops the warning for good once its one match is removed, whatever name is typed next', () => {
    const left = GUESTS.filter((g) => g.key !== 'marta');
    const found = stillMatched(['name'], peopleNamed(left, 'Marta Silva'));
    expect(found).toEqual([]);
    expect(peopleNamed(left, 'Kwame Mensah')).toHaveLength(1);
    expect(stillMatched(found, peopleNamed(left, 'Kwame Mensah'))).toEqual([]);
    expect(readFileSync(join('src', 'demo', 'guests', 'GuestAdd.tsx'), 'utf8')).toContain(
      'if (matched !== found) setMatched(matched);',
    );
  });

  it('keeps a warning that is still true, and a contact match without the name', () => {
    const found = ['name'] as const;
    expect(stillMatched(found, peopleNamed(GUESTS, 'Marta Silva'))).toBe(found);
    expect(stillMatched(['email'], [])).toEqual(['email']);
  });

  it('opens each state on the warning over a whole draft, from the demo’s list', () => {
    for (const state of ADD_NAME_STATES) {
      expect(ADD_STATES).toContain(state);
      expect(areaStart(state).overlay).toBe('add');
      expect(GUESTS_BOARDS.map((board) => board.href)).toContain(`/demo/guests?state=${state}`);
      expect(matchStartOf(state)?.open).toBe(true);
      expect(addNeedsStart(state, GUESTS).needs.note).not.toBe('');
      expect(matchStartOf(state)?.draft.companions).toHaveLength(2);
    }
  });

  it('has the third action in every language, as the linguist settled it', () => {
    expect(Object.keys(NAME_WORDS).sort()).toEqual(LOCALES.map((one) => one.code).sort());
    expect(Object.values(NAME_WORDS).map((words) => words.view)).toEqual([
      'View guest details',
      'Ver ficha',
      'Voir la fiche',
      'Ver ficha',
    ]);
  });
});
