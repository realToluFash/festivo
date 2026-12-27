import { NO_NEEDS, type NeedsTyped } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { LANGUAGES, type Say, speechIn } from '../addingGuests/addingGuestsWords.ts';
import { undone } from '../repeatingList/repeatingListRules.ts';
import {
  ALLERGEN_COUNT,
  EMPTY_DRAFT,
  type GuestDraft,
  NEW_COMPANION,
  allergensShown,
  companionErrors,
  companionKept,
  companionRemoved,
  companionWords,
  counterShown,
  errorsAfterPress,
  errorsAfterTyping,
  errorsOf,
  holdsChange,
  mayAddCompanion,
  nameListed,
  needPressed,
  needsCount,
  notedWords,
  summaryOf,
  whatYouSent,
} from './guestFormRules.ts';
import {
  BEFORE,
  BLANK_ACCESS,
  EMEKA,
  KELECHI,
  OTHER_ALLERGY,
  TEN,
  THREE_UNNAMED,
  WRONG,
} from './guestFormSample.ts';

const { t } = speechIn('en');
const needs = (part: Partial<NeedsTyped>): NeedsTyped => ({ ...NO_NEEDS, ...part });
const errors = (draft: GuestDraft, say: Say = t) => errorsOf(say, () => 'United Kingdom', draft);
const summary = (draft: GuestDraft) => summaryOf(t, errors(draft));
const labels = (draft: GuestDraft) =>
  draft.companions.items.map((_, at) =>
    companionWords(t, draft.fullName, draft.companions.items, at),
  );

describe('the Needs count', () => {
  it('counts each ordinary option of Allergies, Diet and Access once', () => {
    const four = needs({ allergies: ['peanuts', 'milk'], diet: ['halal'], access: ['step_free'] });

    expect(needsCount(four)).toBe(4);
    expect([notedWords(t, four), notedWords(t, NO_NEEDS)]).toEqual(['4 noted', 'None recorded']);
  });

  it('counts an Other once its own words are more than spaces, and not once it is unticked', () => {
    const typed = (otherAllergy: string) => needsCount({ ...OTHER_ALLERGY.needs, otherAllergy });

    expect(['', '  \n ', ' Kiwi '].map(typed)).toEqual([2, 2, 3]);
    const unticked = needPressed(
      { ...OTHER_ALLERGY.needs, otherAllergy: 'Kiwi' },
      'allergies',
      'other',
    );
    expect(needsCount(unticked)).toBe(2);
    expect(unticked.otherAllergy).toBe('Kiwi');
  });

  it('leaves out the private note and the needs of companions', () => {
    expect(needsCount(needs({ note: 'Hard of hearing' }))).toBe(0);
    expect(needsCount(KELECHI.needs)).toBe(3);
  });
});

describe('Allergies folded', () => {
  it('shows the first six and Other allergy, and a ticked one outside them', () => {
    expect(allergensShown(['sesame'], false)).toEqual([
      'peanuts',
      'tree_nuts',
      'milk',
      'eggs',
      'gluten',
      'fish',
      'sesame',
      'other',
    ]);
    expect(allergensShown([], false)).toHaveLength(7);
  });

  it('shows all fourteen and Other allergy, each once', () => {
    expect(ALLERGEN_COUNT).toBe(14);
    expect(new Set(allergensShown(['sesame'], true)).size).toBe(15);
  });
});

describe('what a companion is called', () => {
  it('numbers the ones with no name from the second', () => {
    expect(labels(THREE_UNNAMED).map((one) => one.shown)).toEqual([
      'Guest of Kelechi Nwosu',
      'Guest of Kelechi Nwosu · 2',
      'Guest of Kelechi Nwosu · 3',
    ]);
  });

  it('does not count the named ones between them', () => {
    const [first, second] = THREE_UNNAMED.companions.items;
    const [obinna] = KELECHI.companions.items;
    if (first == null || second == null || obinna == null) throw new Error('nobody to line up');
    const names = [first, obinna, second].map(
      (_, at, line) => companionWords(t, ' Chief Bola Ojo ', line, at).shown,
    );

    expect(names).toEqual(['Guest of Chief Bola Ojo', 'Obinna Eze', 'Guest of Chief Bola Ojo · 2']);
  });

  it('gives Remove the same number, in words of the app that read right in each language', () => {
    const { items } = THREE_UNNAMED.companions;
    const second = (say: Say) => companionWords(say, 'Kelechi Nwosu', items, 1).remove;

    expect(LANGUAGES.map((language) => second(speechIn(language).t))).toEqual([
      'Remove Kelechi Nwosu’s guest · 2',
      'Quitar a quien acompaña a Kelechi Nwosu · 2',
      'Retirer la personne qui accompagne Kelechi Nwosu · 2',
      'Remover a pessoa que acompanha Kelechi Nwosu · 2',
    ]);
    expect(labels(KELECHI)[0]?.remove).toBe('Remove Obinna Eze');
  });

  it('numbers them the same way before the guest has a name', () => {
    const rows = labels({ ...THREE_UNNAMED, fullName: '  ' });

    expect(rows.map((one) => one.shown)).toEqual([
      'Companion with no name yet',
      'Companion with no name yet · 2',
      'Companion with no name yet · 3',
    ]);
    expect(rows[2]?.remove).toBe('Remove Companion with no name yet · 3');
  });

  it('calls them the same in What you sent', () => {
    expect(whatYouSent(t, TEN).companions.map((one) => one.words)).toEqual(
      labels(TEN).map((one) => one.shown),
    );
    expect(labels(TEN).at(-1)?.shown).toBe('Guest of Kelechi Nwosu · 3');
  });
});

describe('a companion removed', () => {
  it.each([0, 1])('comes back at place %i with its name and needs', (at) => {
    const gone = companionRemoved(KELECHI.companions, at);

    expect(gone.items).toHaveLength(1);
    expect(gone.removed?.name).toBe(at === 0 ? 'Obinna Eze' : '');
    expect(undone(gone).items).toEqual(KELECHI.companions.items);
  });

  it('is still there to undo when a replacement for the tenth is given up', () => {
    const gone = companionRemoved(TEN.companions, 3);

    expect(mayAddCompanion(TEN.companions)).toBe(false);
    expect(mayAddCompanion(gone)).toBe(true);
    expect(undone(gone).items).toEqual(TEN.companions.items);
  });

  it('is gone for good once the replacement takes the tenth place', () => {
    const replaced = companionKept(companionRemoved(TEN.companions, 3), {
      ...NEW_COMPANION,
      name: 'Ada Obi',
    });

    expect(replaced.removed).toBeNull();
    expect(replaced.items).toHaveLength(10);
    expect(replaced.items.at(-1)?.name).toBe('Ada Obi');
    expect(new Set(replaced.items.map((one) => one.key)).size).toBe(10);
  });

  it('can still be undone after one is added below ten', () => {
    const two = companionRemoved(companionRemoved(TEN.companions, 9), 0);
    const nine = companionKept(two, NEW_COMPANION);

    expect(nine.items).toHaveLength(9);
    expect(undone(nine).items[0]?.name).toBe('Obinna Eze');
    expect(undone(nine).items).toHaveLength(10);
  });

  it('never leaves room for an eleventh', () => {
    expect(companionKept(TEN.companions, NEW_COMPANION)).toBe(TEN.companions);
  });
});

describe('a companion’s own sheet', () => {
  it('keeps the row in its place, with or without a name', () => {
    const [, second] = KELECHI.companions.items;
    if (second == null) throw new Error('nobody to change');
    const list = companionKept(KELECHI.companions, { ...second, name: 'Zara Eze' });

    expect(list.items.map((one) => one.name)).toEqual(['Obinna Eze', 'Zara Eze']);
    expect(companionErrors(t, second)).toEqual({});
  });

  it('is held up by a blank Other and a name too long', () => {
    const wrong = companionErrors(t, {
      key: 1,
      name: 'A'.repeat(201),
      needs: needs({ diet: ['other'] }),
    });

    expect(wrong).toEqual({
      fullName: { kind: 'format', line: 'Shorten the name to 200 characters or fewer.' },
      otherDiet: { kind: 'required', line: 'Say which' },
    });
  });
});

describe('what Add refuses', () => {
  it('takes a full name alone, and a companion with no name', () => {
    expect(errors({ ...EMPTY_DRAFT, fullName: 'Ada' })).toEqual({});
    expect(errors(THREE_UNNAMED)).toEqual({});
    expect(summary(KELECHI)).toBeNull();
  });

  it('names the one box that is blank', () => {
    expect(summary(OTHER_ALLERGY)).toEqual({
      title: '1 required field is missing',
      body: 'Allergies › Other allergy.',
    });
    expect(summary(BLANK_ACCESS)?.body).toBe('Access › Other.');
    expect(summary({ ...KELECHI, fullName: ' ' })?.body).toBe('Full name.');
  });

  it('lists them in the form’s order, Full name first', () => {
    const draft = {
      ...OTHER_ALLERGY,
      fullName: '',
      email: 'ada@example',
      needs: needs({ access: ['other'], diet: ['other'], allergies: ['other'] }),
    };

    expect(summary(draft)).toEqual({
      title: '4 required fields are missing',
      body: 'Full name, Allergies › Other allergy, Diet › Other, Access › Other. Also fix: Email address.',
    });
  });

  it('counts the fields to fix when nothing is missing, each with its own line', () => {
    expect(summary(WRONG)).toEqual({
      title: '2 fields need fixing',
      body: 'Nothing was saved.',
    });
    expect(errors(WRONG)).toMatchObject({
      email: {
        line: 'That does not look like an email address. Check it has an @ and a domain.',
      },
      mobile: {
        line: 'That number looks too short for United Kingdom. Check it and try again.',
      },
    });
  });

  it('clears an entry once its box is filled or its Other is unticked', () => {
    const both = { ...OTHER_ALLERGY, fullName: '' };
    const shown = errors(both);
    const named = errorsAfterTyping(shown, errors({ ...both, fullName: 'Ada' }));
    const unticked = {
      ...both,
      fullName: 'Ada',
      needs: needPressed(both.needs, 'allergies', 'other'),
    };

    expect(Object.keys(shown)).toEqual(['fullName', 'otherAllergy']);
    expect(Object.keys(named)).toEqual(['otherAllergy']);
    expect(errorsAfterPress(named, errors(unticked))).toEqual({});
  });

  it('keeps an entry that is still blank, and an address not left yet', () => {
    const shown = errors({ ...WRONG, fullName: '' });
    const now = errors({ ...KELECHI, fullName: '  ' });

    expect(Object.keys(errorsAfterTyping(shown, now)).sort()).toEqual([
      'email',
      'fullName',
      'mobile',
    ]);
  });
});

describe('an Other that is too long', () => {
  const long = { ...OTHER_ALLERGY.needs, otherAllergy: 'K'.repeat(101) };
  const draft = { ...KELECHI, needs: long };
  const shown = errors(draft);

  it('keeps its error while it is typed in, and loses it with its box', () => {
    const short = errors({ ...draft, needs: { ...long, otherAllergy: 'Kiwi' } });
    const gone = errors({ ...draft, needs: needPressed(long, 'allergies', 'other') });

    expect(summaryOf(t, shown)?.title).toBe('One field needs fixing');
    expect(errorsAfterTyping(shown, short)).toEqual(shown);
    expect(errorsAfterPress(shown, gone)).toEqual({});
  });

  it('is not marked by a press before Add has been', () => {
    expect(errorsAfterPress({}, shown)).toEqual({});
  });
});

describe('the form’s edges', () => {
  it('shows a counter from the last tenth of its limit', () => {
    expect([449, 450].map((length) => counterShown(length, 500))).toEqual([false, true]);
  });

  it('asks on Cancel once anything is there to lose', () => {
    expect(holdsChange(EMPTY_DRAFT)).toBe(false);
    expect(holdsChange({ ...EMPTY_DRAFT, fullName: '  ' })).toBe(false);
    for (const change of [
      { greetAs: 'Auntie' },
      { group: 'Work' },
      { language: 'fr' },
      { needs: needs({ note: 'Late' }) },
      { companions: companionKept(EMPTY_DRAFT.companions, NEW_COMPANION) },
    ])
      expect(holdsChange({ ...EMPTY_DRAFT, ...change })).toBe(true);
  });

  it('finds the name on the list, whatever its capitals', () => {
    expect(nameListed(BEFORE, EMEKA.fullName.toUpperCase())).toBe(true);
    expect(nameListed(BEFORE, KELECHI.fullName)).toBe(false);
    expect(nameListed(BEFORE, '')).toBe(false);
  });
});

describe('what you sent', () => {
  it('shows every field that was filled in, in the order it was asked', () => {
    const sent = whatYouSent(t, { ...KELECHI, language: 'fr' });

    expect(sent.rows).toEqual([
      { label: 'Full name', value: 'Kelechi Nwosu' },
      { label: 'Greet as', value: 'Auntie Kelechi' },
      { label: 'Group', value: 'Bride’s side' },
      { label: 'Email address', value: 'kelechi.nwosu@example.com' },
      { label: 'Mobile number', value: '+44 7700 900456' },
      { label: 'Language', value: 'Français' },
    ]);
    expect(sent.needs).toEqual({
      label: 'Needs · 3 noted',
      chips: [
        { allergy: true, words: 'Peanuts' },
        { allergy: true, words: 'Tree nuts' },
        { allergy: false, words: 'A seat away from the band' },
      ],
    });
    expect(sent.note).toBe('Hard of hearing in the left ear.');
    expect(sent.companions[1]).toEqual({
      words: 'Guest of Kelechi Nwosu',
      named: false,
      chips: [],
    });
    expect(sent.companions[0]).toEqual({
      words: 'Obinna Eze',
      named: true,
      chips: [
        { allergy: true, words: 'Sesame' },
        { allergy: false, words: 'Vegetarian' },
      ],
    });
  });

  it('leaves out what was left blank', () => {
    expect(whatYouSent(t, EMEKA)).toEqual({
      rows: [{ label: 'Full name', value: 'Dr Emeka Nwosu' }],
      needs: null,
      note: null,
      companions: [],
    });
  });
});
