import type { GuestDetails } from '@soirely/api-client';
import { NO_NEEDS, needsInputOf } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { LANGUAGES, speechIn } from '../addingGuests/addingGuestsWords.ts';
import type { CompanionDraft, GuestDraft } from '../addGuest/guestFormRules.ts';
import { LISTED, EMEKA, detailsOf } from '../guestPage/guestPageSample.ts';
import {
  COMPARED,
  askedAgain,
  chose,
  choseRest,
  chosenOf,
  draftFrom,
  opened,
  reconciled,
  sameGuest,
  sameIn,
  savedIn,
  unchosen,
  valueLines,
} from './editGuestRules.ts';
import { changedIn, detailsIn } from '../guestPage/guestsKept.ts';
import { begun, guestsIn } from '../overviewStages/overviewStagesVisit.ts';
import { WEDDING } from '../overviewStages/overviewWay.ts';
import { EDIT_WORDS } from './editGuestWords.ts';

const emeka = LISTED.find(({ name }) => name === EMEKA);
if (emeka == null) throw new Error('Nobody to edit.');
const READ: GuestDetails = detailsOf(emeka);
const base = draftFrom(READ);
const typing = (change: Partial<GuestDraft>) => ({
  ...opened(base),
  draft: { ...base, ...change },
});
const theirs = (change: Partial<GuestDraft>): GuestDraft => ({ ...base, ...change });
const askedOf = (editing: Parameters<typeof unchosen>[0]) =>
  unchosen(editing).map(({ field }) => field);

const CONTACTS = { email: 'mine@example.com', number: '020 7946 0321' };
const THEIRS = theirs({ email: 'theirs@example.com', number: '020 7946 0888' });

describe('a save that finds the guest changed', () => {
  it('asks only about the fields both changed to different values', () => {
    const next = reconciled(typing({ ...CONTACTS, fullName: 'Dr C Nwosu' }), THEIRS);

    expect(askedOf(next)).toEqual(['email', 'mobile']);
    expect(next.draft).toMatchObject({ ...CONTACTS, fullName: 'Dr C Nwosu' });
    expect(next.base).toBe(THEIRS);
  });

  it('carries their change through where this host changed nothing', () => {
    const next = reconciled(typing({ greetAs: 'Emeka' }), theirs({ group: 'Work' }));

    expect(next.conflicts).toEqual([]);
    expect(next.draft).toMatchObject({ greetAs: 'Emeka', group: 'Work' });
  });

  it('does not ask where both typed the same, however the number is written', () => {
    const same = { email: 'same@example.com ', number: '+44 20 7946 0888' };
    const next = reconciled(
      typing(same),
      theirs({ email: 'same@example.com', number: '020 7946 0888' }),
    );

    expect(next.conflicts).toEqual([]);
    expect(sameGuest(next.draft, next.base)).toBe(true);
  });

  it('does not ask where both added the same companion, and keeps the saved one', () => {
    const ada = { key: 9, name: 'Ada Obi', needs: NO_NEEDS };
    const added = (one: CompanionDraft) => ({
      companions: { items: [...base.companions.items, one], removed: null },
    });
    const next = reconciled(typing(added(ada)), theirs(added({ ...ada, id: 'saved' })));

    expect(next.conflicts).toEqual([]);
    expect(next.draft.companions.items.at(-1)?.id).toBe('saved');
    expect(
      askedOf(reconciled(typing(added(ada)), theirs(added({ ...ada, id: 'saved', name: 'Bo' })))),
    ).toEqual(['companions']);
  });

  it('compares each list of needs, the note and the companions as fields of their own', () => {
    const needs = { ...NO_NEEDS, allergies: ['milk' as const], note: 'Mine' };
    const other = { ...NO_NEEDS, allergies: ['eggs' as const], diet: ['halal' as const] };
    const next = reconciled(typing({ needs }), theirs({ needs: { ...other, note: 'Theirs' } }));

    expect(askedOf(next)).toEqual(['allergies', 'note']);
    expect(next.draft.needs.diet).toEqual(['halal']);
  });
});

describe('a choice', () => {
  const found = reconciled(typing(CONTACTS), THEIRS);

  it('changes its own field alone', () => {
    const next = chose(chose(found, 'email', 'theirs'), 'mobile', 'mine');

    expect(next.draft).toEqual({ ...base, ...CONTACTS, email: 'theirs@example.com' });
    expect(unchosen(next)).toEqual([]);
  });

  it('clears the field where theirs is empty', () => {
    const cleared = reconciled(typing(CONTACTS), theirs({ email: '' }));
    const next = chose(cleared, 'email', 'theirs');

    expect(next.draft).toMatchObject({ email: '', number: CONTACTS.number });
  });

  it('is asked again with this host’s own value back', () => {
    const next = askedAgain(chose(found, 'email', 'theirs'), 'email');

    expect(next.draft.email).toBe(CONTACTS.email);
    expect(askedOf(next)).toEqual(['email', 'mobile']);
  });

  it('keeps what is typed over a value of theirs once it is asked again', () => {
    const taken = chose(found, 'email', 'theirs');
    const typed = { ...taken, draft: { ...taken.draft, email: 'third@example.com' } };
    const [conflict] = typed.conflicts.filter(({ field }) => field === 'email');

    expect(conflict && chosenOf(conflict, typed.draft)).toBe('mine');
    expect(askedAgain(typed, 'email').draft.email).toBe('third@example.com');
  });

  it('is made by typing their value', () => {
    const typed = { ...found, draft: { ...found.draft, email: 'theirs@example.com' } };

    expect(askedOf(typed)).toEqual(['mobile']);
  });

  it('for the rest leaves one already made', () => {
    const next = choseRest(chose(found, 'email', 'mine'), 'theirs');

    expect(next.draft).toMatchObject({ email: CONTACTS.email, number: THEIRS.number });
    expect(unchosen(next)).toEqual([]);
  });
});

describe('a second change before the next save', () => {
  const settled = choseRest(reconciled(typing(CONTACTS), THEIRS), 'mine');

  it('asks again only where the new save differs', () => {
    const newer = { ...THEIRS, email: 'newer@example.com' };
    const next = reconciled(settled, newer);

    expect(askedOf(next)).toEqual(['email']);
    expect(next.draft).toMatchObject(CONTACTS);
    expect(next.conflicts.find(({ field }) => field === 'email')?.theirs.email).toBe(
      'newer@example.com',
    );
  });

  it('takes the newest of a field where theirs was chosen', () => {
    const taken = choseRest(reconciled(typing(CONTACTS), THEIRS), 'theirs');
    const next = reconciled(taken, { ...THEIRS, email: 'newer@example.com' });

    expect(askedOf(next)).toEqual([]);
    expect(next.draft.email).toBe('newer@example.com');
  });
});

describe('what is shown of a value', () => {
  const { t } = speechIn('en');

  it('is nothing where the field is empty, and never for a whole guest', () => {
    expect(valueLines(t, theirs({ email: ' ' }), 'email')).toEqual([]);
    expect(valueLines(t, base, 'email')).toEqual(['emeka.nwosu@example.com']);
  });

  it('tells companions apart by what they need, not only by name', () => {
    const [first] = base.companions.items;
    if (first == null) throw new Error('Nobody comes along.');
    const needs = { ...NO_NEEDS, allergies: ['milk' as const], note: 'High chair' };
    const noted = theirs({ companions: { items: [{ ...first, needs }], removed: null } });

    expect(sameIn('companions', noted, base)).toBe(false);
    expect(valueLines(t, noted, 'companions')).toEqual([`${first.name} · Milk · High chair`]);
  });

  it('can be drawn for every field compared', () => {
    for (const field of COMPARED)
      expect(valueLines(t, base, field).every((line) => line !== '')).toBe(true);
  });
});

describe('what a save leaves', () => {
  const visit = begun('planning');
  const guest = guestsIn(visit, WEDDING)?.find((one) => one.companions.length === 1);
  if (guest == null) throw new Error('Nobody brings one companion.');
  const at = (now: typeof visit) => {
    const row = guestsIn(now, WEDDING)?.find((one) => one.id === guest.id);
    if (row == null) throw new Error('The guest has gone.');

    return { row, details: detailsIn(now, WEDDING, row) };
  };
  const adding = (now: typeof visit, name: string, from = 0) => {
    const draft = draftFrom(at(now).details);
    const items = [...draft.companions.items.slice(from), { key: 2, name, needs: NO_NEEDS }];

    return savedIn(now, WEDDING, guest.id, { ...draft, companions: { items, removed: null } });
  };

  it('gives each companion added an id of their own, whatever was removed between', () => {
    const { details, row } = at(adding(adding(visit, 'New One'), 'New Two', 1));
    const ids = details.companions.map(({ id }) => id);

    expect(details.companions.map(({ fullName }) => fullName)).toEqual(['New One', 'New Two']);
    expect(new Set(ids).size).toBe(2);
    expect(row.companions.map(({ id }) => id)).toEqual(ids);
  });

  it('reaches the guest’s row when another host makes the change', () => {
    const { row } = at(
      changedIn(visit, WEDDING, guest.id, (details) => ({
        ...details,
        fullName: 'Zed Renamed',
        group: { id: 'Work', name: 'Work' },
        needs: needsInputOf({ ...NO_NEEDS, allergies: ['gluten'], diet: ['no_pork'] }),
        companions: details.companions.map((one) => ({ ...one, fullName: 'Ada Obi' })),
      })),
    );

    expect(row).toMatchObject({
      name: 'Zed Renamed',
      group: 'Work',
      allergies: ['Cereals containing gluten'],
      needs: ['No pork'],
      companions: [{ name: 'Ada Obi' }],
    });
  });
});

describe('the words', () => {
  it('are all there in every language', () => {
    const plain = (language: (typeof LANGUAGES)[number]) =>
      Object.keys(EDIT_WORDS[language])
        .filter((key) => !key.endsWith('_many'))
        .sort();

    for (const language of LANGUAGES) expect(plain(language)).toEqual(plain('en'));
  });
});
