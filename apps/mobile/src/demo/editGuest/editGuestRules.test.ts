import type { GuestDetails } from '@soirely/api-client';
import { NO_NEEDS } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { LANGUAGES, speechIn } from '../addingGuests/addingGuestsWords.ts';
import type { GuestDraft } from '../addGuest/guestFormRules.ts';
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
  unchosen,
  valueLines,
} from './editGuestRules.ts';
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

describe('the words', () => {
  it('are all there in every language', () => {
    const plain = (language: (typeof LANGUAGES)[number]) =>
      Object.keys(EDIT_WORDS[language])
        .filter((key) => !key.endsWith('_many'))
        .sort();

    for (const language of LANGUAGES) expect(plain(language)).toEqual(plain('en'));
  });
});
