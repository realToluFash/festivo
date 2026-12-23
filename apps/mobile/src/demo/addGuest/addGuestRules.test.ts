import { describe, expect, it } from 'vitest';

import { NO_NEEDS, needsOf } from '../guests/GuestNeeds.ts';
import { sameNameAs } from '../guests/GuestsModel.ts';
import { GUESTS } from '../guests/GuestsSample.ts';
import { shownCheck } from '../requiredFields/formErrorRules.ts';
import { ADD_GUEST_BOARDS } from './AddGuestBoards.ts';
import {
  ADD_GUEST_STATES,
  EMPTY_DRAFT,
  FORM_ORDER,
  KELECHI,
  addedLine,
  allergensShown,
  counterShown,
  fixSummary,
  guestOf,
  holdsChange,
  needsCount,
  needsNoted,
  problemsOf,
  rowName,
  spokenName,
  startDraft,
  stateOf,
} from './addGuestRules.ts';
import { refinedAddOf } from './refinedAdd.ts';

const blank = (key: number) => ({ key, name: '', needs: NO_NEEDS });

describe('the Needs count', () => {
  it('counts each ordinary option of Allergies, Diet and Access once', () => {
    const needs = needsOf({
      allergies: ['peanuts', 'milk'],
      diet: ['halal'],
      access: ['step_free'],
    });

    expect(needsCount(needs)).toBe(4);
    expect(needsNoted(needs)).toBe('4 noted');
    expect(needsNoted(NO_NEEDS)).toBe('None recorded');
  });

  it('counts a ticked Other only once its words are more than spaces', () => {
    const ticked = (otherAccess: string) => needsCount(needsOf({ access: ['other'], otherAccess }));

    expect(ticked('')).toBe(0);
    expect(ticked('  \n ')).toBe(0);
    expect(ticked(' Shade ')).toBe(1);
  });

  it('leaves out words kept under an unticked Other, the private note and companions', () => {
    expect(needsCount(needsOf({ otherDiet: 'No pork', note: 'Hard of hearing' }))).toBe(0);
    expect(needsCount(KELECHI.needs)).toBe(3);
  });
});

describe('Allergies folded', () => {
  it('shows the first six and Other allergy, and a ticked one outside them', () => {
    expect(allergensShown([], false)).toEqual([
      'peanuts',
      'tree_nuts',
      'milk',
      'eggs',
      'gluten',
      'fish',
      'other',
    ]);
    expect(allergensShown(['sesame'], false)).toContain('sesame');
    expect(new Set(allergensShown([], true)).size).toBe(15);
  });
});

describe('what Add refuses', () => {
  it('takes a name alone and a companion with no name', () => {
    expect(problemsOf({ ...EMPTY_DRAFT, name: 'Ada' })).toEqual({});
    expect(problemsOf({ ...EMPTY_DRAFT, name: 'Ada', companions: [blank(1)] })).toEqual({});
  });

  it('refuses a blank name and a blank Other', () => {
    expect(problemsOf(EMPTY_DRAFT).name?.kind).toBe('required');
    expect(problemsOf(startDraft('otherRefused'))).toEqual({
      otherAccess: { kind: 'required', line: 'Say which' },
    });
  });

  it('counts the fields to fix when nothing required is missing', () => {
    const check = shownCheck(FORM_ORDER, problemsOf(startDraft('wrong')), (key) => key);

    expect(fixSummary(check)).toEqual({
      title: '2 fields need fixing',
      body: 'Nothing was saved.',
    });
  });
});

describe('companions', () => {
  it('shows unnamed places alike and names them apart for a screen reader', () => {
    const three = [blank(1), blank(2), blank(3)];

    expect(rowName('', 'Ada Obi')).toBe('Guest of Ada Obi');
    expect(new Set(three.map((_, at) => spokenName(three, 'Ada Obi', at))).size).toBe(3);
    expect(new Set(three.map((_, at) => spokenName(three, '', at))).size).toBe(3);
  });

  it('saves each place with its own needs', () => {
    const guest = guestOf(KELECHI, 'k', '+44 7700 900418');

    expect(guest.companions.map((one) => one.name)).toEqual([
      'Obinna Eze',
      'Guest of Kelechi Nwosu',
    ]);
    expect(guest.companions[0]?.needs?.allergies).toEqual(['sesame']);
    expect(guest.group).toBe('Bride’s side');
  });
});

describe('the confirmation', () => {
  it('counts every companion, named or not', () => {
    expect(addedLine('Ada Obi', 0)).toBe('Ada Obi added.');
    expect(addedLine('Ada Obi', 1)).toBe('Added Ada Obi and 1 companion.');
    expect(addedLine('Ada Obi', 2)).toBe('Added Ada Obi and 2 companions.');
    expect(refinedAddOf('addedOne').listed?.companions).toHaveLength(1);
  });
});

describe('the form’s edges', () => {
  it('shows a counter only from the last tenth of its limit', () => {
    expect(counterShown(449, 500)).toBe(false);
    expect(counterShown(450, 500)).toBe(true);
  });

  it('asks on Cancel once anything is typed, and not for spaces', () => {
    expect(holdsChange(EMPTY_DRAFT)).toBe(false);
    expect(holdsChange({ ...EMPTY_DRAFT, name: '  ' })).toBe(false);
    expect(holdsChange({ ...EMPTY_DRAFT, companions: [blank(1)] })).toBe(true);
  });

  it('has a board for every state, and the duplicate is on the list', () => {
    expect(ADD_GUEST_BOARDS.map((board) => stateOf(board.href.split('=')[1]))).toEqual(
      ADD_GUEST_STATES,
    );
    expect(sameNameAs(GUESTS, startDraft('duplicate').name, null)).not.toBeNull();
    expect(sameNameAs(GUESTS, KELECHI.name, null)).toBeNull();
  });
});
