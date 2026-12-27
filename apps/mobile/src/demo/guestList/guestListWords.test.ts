import { describe, expect, it } from 'vitest';

import {
  type Guest,
  STARTS,
  asDraft,
  countsOf,
  foldOpen,
  rowAt,
  startOf,
  totalsOf,
  viewOf,
} from './guestListRules.ts';
import { SORTED, SORTED_DRAFT, named } from './guestListSample.ts';
import {
  aloneSaid,
  barSaid,
  foldSaid,
  foldWords,
  notYetWords,
  pillWords,
  reminderSaid,
  reminderWords,
  shownWords,
  totalsSaid,
  totalsWords,
} from './guestListWords.ts';

const totals = totalsOf(SORTED);
const counts = countsOf(SORTED);

function guest(name: string): Guest {
  const found = named(name);
  if (found == null) throw new Error(`${name} is not in the sample`);

  return found;
}

function aloneSaidOf(host: string, name: string, readsNeeds: boolean): string {
  const of = guest(host);
  const companion = of.companions.find((one) => one.name === name);
  if (companion == null) throw new Error(`${name} is not with ${host}`);

  return aloneSaid(of, companion, readsNeeds);
}

describe('the top line', () => {
  it('gives both totals, then the guests still to invite', () => {
    expect(totalsWords(totals)).toBe('1,000 guests, 1,186 people');
    expect(notYetWords(totals)).toBe('60 not yet invited');
    expect(notYetWords(totalsOf(SORTED_DRAFT))).toBe('1,000 not yet invited');
  });

  it('leaves the figure out at zero, seen and aloud', () => {
    const invited = SORTED.filter((one) => one.invited);
    const all = totalsOf(invited);

    expect(all.notYetInvited).toBe(0);
    expect(notYetWords(all)).toBeNull();
    expect(totalsSaid(all)).toBe('940 guests, 1,123 people.');
  });

  it('is read aloud in the settled form, with the bar', () => {
    expect(totalsSaid(totals)).toBe('1,000 guests, 1,186 people. 60 guests not yet invited.');
    expect(barSaid(counts)).toBe(
      'Replies: 612 coming, 48 not sure yet, 214 no reply, 66 not coming, of 940 invited. Opens the filter',
    );
  });

  it('says one guest and one person in the singular', () => {
    const one = totalsOf([{ ...guest('Bisi Adewale') }]);

    expect(totalsWords(one)).toBe('1 guest, 1 person');
    expect(totalsSaid(one)).toBe('1 guest, 1 person. 1 guest not yet invited.');
  });
});

describe('the filter and its count line', () => {
  it('words the pill and the narrowed list', () => {
    expect(pillWords('all', counts)).toBe('All · 1,000');
    expect(pillWords('noReply', counts)).toBe('No reply · 214');
    expect(pillWords('held', counts)).toBe('Held · 22');
    expect(shownWords(viewOf(SORTED, 'all', 'nwosu').shown, totals.guests)).toBe(
      '3 of 1,000 shown',
    );
    expect(shownWords(viewOf(SORTED, 'held', '').shown, totals.guests)).toBe('22 of 1,000 shown');
  });

  it('words the reminder, seen and aloud', () => {
    expect(reminderWords(214)).toBe('Prepare reminder (214)');
    expect(reminderSaid(214)).toBe('Prepare reminder for 214 guests');
    expect(reminderSaid(1)).toBe('Prepare reminder for 1 guest');
  });
});

describe('a fold’s words', () => {
  it('counts companions, and those with an allergy once each', () => {
    expect(foldWords(guest('Adebayo Ogunlesi'), true)).toBe('+1');
    expect(foldWords(guest('Jamal Idris'), true)).toBe('+2 · 1 with an allergy');
    expect(foldSaid(guest('Jamal Idris'), true)).toBe('2 companions, 1 with an allergy');
    expect(foldSaid(guest('Adebayo Ogunlesi'), true)).toBe('1 companion');
  });

  it('counts a companion with two allergies once, and says allergies for two companions', () => {
    const jamal = guest('Jamal Idris');
    const two = {
      ...jamal,
      companions: jamal.companions.map((one) => ({ ...one, allergies: ['Milk', 'Eggs'] })),
    };
    const first = { ...jamal, companions: two.companions.slice(0, 1) };

    expect(foldWords(first, true)).toBe('+1 · 1 with an allergy');
    expect(foldWords(two, true)).toBe('+2 · 2 with allergies');
    expect(foldSaid(two, true)).toBe('2 companions, 2 with allergies');
  });

  it('says no allergy to a member who reads no needs', () => {
    expect(foldWords(guest('Jamal Idris'), false)).toBe('+2');
    expect(foldSaid(guest('Jamal Idris'), false)).toBe('2 companions');
  });

  it('says a companion found alone, and whose guest they are', () => {
    expect(aloneSaidOf('Dr Emeka Nwosu', 'Adanna Nwosu', true)).toBe(
      'Adanna Nwosu. Held. Guest of Dr Emeka Nwosu. Comes only if their host accepts. Opens Dr Emeka Nwosu',
    );
  });

  it('says the allergies of a companion found alone, to a member who reads needs', () => {
    expect(aloneSaidOf('Jamal Idris', 'Layla Idris', true)).toBe(
      'Layla Idris. Coming. Milk. Guest of Jamal Idris. Opens Jamal Idris',
    );
    expect(aloneSaidOf('Jamal Idris', 'Layla Idris', false)).toBe(
      'Layla Idris. Coming. Guest of Jamal Idris. Opens Jamal Idris',
    );
  });
});

describe('a draft’s guests', () => {
  it('keep their companions’ places, with no reply, name or need given yet', () => {
    const draft = asDraft([guest('Jamal Idris'), guest('Dr Emeka Nwosu')]);

    expect(draft.map((one) => one.companions.length)).toEqual([2, 1]);
    expect(draft.flatMap((one) => one.companions.map((with_) => with_.name))).toEqual([
      null,
      null,
      null,
    ]);
    expect(draft.every((one) => one.allergies.length === 0 && one.needs.length === 0)).toBe(true);
  });
});

describe('where a state opens', () => {
  it('is the board’s moment on each device', () => {
    expect(startOf('scrolled', 'phone').opened).toEqual(['Inês Duarte', 'Jamal Idris']);
    expect(startOf('scrolled', 'landscape').opened).toEqual(['Inês Duarte']);
    expect(startOf('fromCompanion', 'phone').typed).toBe('adanna');
    expect(startOf('fromCompanion', 'portrait').typed).toBe('adanna');
    expect(startOf('fromCompanion', 'landscape')).toMatchObject({
      typed: '',
      at: 'Bisi Adewale',
      guest: 'Dr Emeka Nwosu',
      companion: 'Adanna Nwosu',
    });
    expect(startOf('top', 'phone')).toBe(STARTS.top);
    expect(startOf('top', 'landscape').opened).toEqual(['Adebayo Ogunlesi']);
    expect(startOf('view', 'portrait').opened).toEqual(['Adebayo Ogunlesi']);
    expect(startOf('draft', 'portrait').opened).toEqual([]);
  });

  it('finds the row a list opens at among the rows shown', () => {
    const all = viewOf(SORTED, 'all', '');

    expect(all.rows[rowAt(all, 'Ifeanyi Obi') ?? -1]?.guest.name).toBe('Ifeanyi Obi');
    expect(rowAt(all, null)).toBeNull();
    expect(rowAt(viewOf(SORTED, 'held', ''), 'Ifeanyi Obi')).toBeNull();
  });

  it('opens the fold of the guest in hand beside their page, unless it was shut', () => {
    const row = viewOf(SORTED, 'all', '').rows.find((one) => one.guest.name === 'Inês Duarte');
    if (row == null) throw new Error('Inês Duarte is not shown');

    expect(foldOpen(row, 'all', new Map())).toBe(false);
    expect(foldOpen(row, 'all', new Map(), true)).toBe(true);
    expect(foldOpen(row, 'all', new Map([[row.guest.id, false]]), true)).toBe(false);
  });
});
