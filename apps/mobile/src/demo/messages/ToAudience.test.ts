import { describe, expect, it } from 'vitest';

import {
  BOOK,
  TO_STATES,
  baseOf,
  chipWords,
  changedFrom,
  chooseOpening,
  chosenAudience,
  conditionWord,
  countIn,
  resolvedOf,
  groupOptions,
  leftToAdd,
  matching,
  nameCount,
  nameRefusal,
  refusalOf,
  saveRefusal,
  savedInOrder,
  toStartOf,
  whoMatches,
  withSaved,
} from './ToAudience.ts';
import { GROUPS, LONG_NAME, MORE_SAVED, PICKABLE, POPULATION, SAVED } from './ToSample.ts';
import { TW } from './ToWords.ts';

const deleted = GROUPS.map((one) => (one.id === 'family' ? { ...one, deleted: true } : one));

describe('the guests To counts from', () => {
  it('holds the web demo’s 142, Coming 96 and Hasn’t replied 25', () => {
    expect(POPULATION).toHaveLength(142);
    expect(countIn(['coming'], GROUPS)).toBe(96);
    expect(countIn(['notReplied'], GROUPS)).toBe(25);
  });

  it('matches every condition, never any one', () => {
    expect(countIn(['coming', 'hasMobile'], GROUPS)).toBe(31);
    expect(countIn(['group:family', 'notReplied'], GROUPS)).toBe(6);
    expect(countIn(['group:family', 'group:work'], GROUPS)).toBe(0);
  });

  it('matches nobody with no condition, and nobody in a deleted group', () => {
    expect(countIn([], GROUPS)).toBeNull();
    expect(whoMatches(['group:family'], deleted)).toEqual([]);
  });
});

describe('the To list', () => {
  it('orders saved audiences A to Z ignoring case and accents', () => {
    const book = withSaved(BOOK, 'élan', ['coming']).book;

    expect(savedInOrder(book.saved).map((one) => one.name)).toEqual([
      'Coming, with a mobile',
      'élan',
      'Elodie’s friends',
      'Family who haven’t replied',
      'No reply yet',
      'Work, has an email',
    ]);
  });

  it('names the chip as the web does', () => {
    expect(chipWords({ kind: 'all' }, BOOK)).toBe('All guests · 142');
    expect(chipWords({ kind: 'who', conditions: ['coming'], pick: 'coming' }, BOOK)).toBe(
      'Coming · 96',
    );
    expect(
      chipWords({ kind: 'who', conditions: ['coming', 'hasMobile'], pick: 'coming' }, BOOK),
    ).toBe('Guests who… · 31 guests');
    expect(
      chipWords(
        { kind: 'who', conditions: ['coming', 'hasMobile'], pick: 'saved:comingMobile' },
        BOOK,
      ),
    ).toBe('Coming, with a mobile · 31 guests');
    expect(chipWords(chosenAudience([]), BOOK)).toBe('Choose guests');
    expect(chipWords(chosenAudience(['g1', 'g2', 'g3']), BOOK)).toBe('Choose guests · 3');
  });

  it('keeps All guests, Coming and Hasn’t replied on the paths they sent by before', () => {
    expect(baseOf(undefined, BOOK)).toBe('all');
    expect(baseOf({ kind: 'all' }, BOOK)).toBe('all');
    expect(baseOf({ kind: 'who', conditions: ['coming'], pick: 'coming' }, BOOK)).toBe('coming');
    expect(baseOf({ kind: 'who', conditions: ['notReplied'], pick: 'notReplied' }, BOOK)).toBe(
      'notReplied',
    );
    expect(
      baseOf({ kind: 'who', conditions: ['coming', 'hasMobile'], pick: 'coming' }, BOOK),
    ).toBeNull();
  });

  it('says this message only once the conditions leave where they were picked', () => {
    const from = { kind: 'who', conditions: ['group:oldSchool'], pick: 'saved:elodie' } as const;

    expect(changedFrom(from, BOOK)).toBe(false);
    expect(changedFrom({ ...from, conditions: ['group:oldSchool', 'hasEmail'] }, BOOK)).toBe(true);
  });
});

describe('Guests who…', () => {
  it('offers only conditions not in use, and the groups A to Z then No group', () => {
    expect(leftToAdd(['coming'], BOOK)).not.toContain('coming');
    expect(groupOptions([], GROUPS).map((one) => one.word)).toEqual([
      'Family',
      'Old school friends',
      'Work',
      'No group',
    ]);
    expect(groupOptions([], deleted).map((one) => one.word)).not.toContain('Family');
  });

  it('marks a deleted group in its condition', () => {
    expect(conditionWord('group:family', deleted)).toBe('Is in group: Family (deleted)');
  });

  it('refuses Send with no condition, nobody, a deleted group or nobody chosen', () => {
    expect(refusalOf({ kind: 'who', conditions: [], pick: 'who' }, BOOK)).toEqual({
      words: TW.noCondition,
      at: 'send',
    });
    expect(
      refusalOf({ kind: 'who', conditions: ['group:family', 'group:work'], pick: 'who' }, BOOK)
        ?.words,
    ).toBe(TW.nobodyLine);
    expect(
      refusalOf(
        { kind: 'who', conditions: ['group:family'], pick: 'who' },
        { ...BOOK, groups: deleted },
      )?.words,
    ).toBe(
      'Nobody matches, because Family was deleted. Remove that condition or choose another audience to send it.',
    );
    expect(refusalOf(chosenAudience([]), BOOK)).toEqual({ words: TW.chooseOne, at: 'to' });
    expect(refusalOf(chosenAudience(['g1']), BOOK)).toBeNull();
    expect(refusalOf({ kind: 'all' }, BOOK)).toBeNull();
  });
});

describe('a saved audience’s name', () => {
  it('is required, at most 60, and unique ignoring case and accents', () => {
    expect(nameRefusal('  ', SAVED)).toBe(TW.nameBlank);
    expect(nameRefusal(LONG_NAME, SAVED)).toBe(TW.nameLong);
    expect(nameCount(LONG_NAME)).toBe('61 of 60 characters');
    expect(nameRefusal('élodie’s friends', SAVED)).toBe(
      'There is already a saved audience called Elodie’s friends.',
    );
    expect(nameRefusal('Élodie’s friends', SAVED, 'elodie')).toBeNull();
  });

  it('stops at 20 saved audiences', () => {
    expect(saveRefusal('Another', { groups: GROUPS, saved: [...SAVED, ...MORE_SAVED] })).toBe(
      TW.full,
    );
  });
});

describe('Choose guests', () => {
  it('lists guests A to Z and finds by name ignoring case and accents', () => {
    expect(PICKABLE[0]?.name).toBe('Abena Mensah');
    expect(matching('LUCIA', true).map((one) => one.name)).toContain('Lucía Ortega');
    expect(matching('Zainab', true)).toEqual([]);
  });

  it('matches an address only for a member with guests.manage', () => {
    expect(matching('gmial', true).length).toBeGreaterThan(0);
    expect(matching('gmial', false)).toEqual([]);
  });

  it('flags the bouncing, the reported and the guests with no address', () => {
    const flags = new Map(PICKABLE.map((one) => [one.name, one.flag]));

    expect(flags.get('Dayo Amoah')).toBe('bouncing');
    expect(flags.get('Diego Amoah')).toBe('complained');
    expect(flags.get('Kofi Asante')).toBe('noAddress');
  });

  it('counts the check from the chosen guests', () => {
    const ids = PICKABLE.filter(
      (one) => one.name === 'Kofi Asante' || one.name === 'Abena Mensah',
    ).map((one) => one.id);

    expect(resolvedOf(chosenAudience(ids), BOOK)).toEqual([
      { name: 'Abena Mensah', email: true, mobile: true },
      { name: 'Kofi Asante', email: false, mobile: false },
    ]);
  });
});

describe('each state', () => {
  it('opens on an audience', () => {
    for (const state of ['to', ...TO_STATES] as const)
      expect(toStartOf(state).audience).toBeDefined();
  });

  it('shows a refused name where the board does', () => {
    expect(toStartOf('saveName').view.panel).toMatchObject({ kind: 'save', wrong: null });
    expect(toStartOf('saveBlank').view.panel).toMatchObject({ wrong: TW.nameBlank });
    expect(toStartOf('saveFull').view.panel).toMatchObject({ wrong: TW.full });
  });

  it('opens offline on a list that had not loaded, and keeps To as it was (#148975)', () => {
    const to = toStartOf('toNotLoaded');
    const choose = toStartOf('chooseNotLoaded');

    expect(to).toMatchObject({ offline: true, unloaded: ['saved', 'guests'] });
    expect(choose).toMatchObject({ offline: true, unloaded: ['guests'] });
    expect(choose.view.panel.kind).toBe('choose');
    expect(choose.audience).toMatchObject({ kind: 'who', pick: 'coming' });
    expect(toStartOf('toOffline').unloaded).toEqual([]);
  });

  it('opens Choose guests on Find when the guests loaded, and on Try again with To kept when they did not', () => {
    const coming = toStartOf('toNotLoaded').audience;
    const memory = ['abena', 'kofi'];

    expect(chooseOpening(coming, memory, true)).toEqual({
      audience: chosenAudience(memory),
      first: 'find',
    });
    expect(chooseOpening(coming, memory, false)).toEqual({ audience: coming, first: 'retry' });
    expect(toStartOf('chooseNotLoaded').view.first).toBe('retry');
  });
});
