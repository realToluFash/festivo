import { describe, expect, it } from 'vitest';

import {
  STARTS,
  STATE_KEYS,
  byName,
  capabilitiesOf,
  countsOf,
  isHeldMatch,
  reminderCount,
  sectionsOf,
  stateOf,
  totalsOf,
  viewOf,
} from './guestListRules.ts';
import {
  ASKED,
  GUESTS,
  PEOPLE,
  SORTED,
  SORTED_ALL_INVITED,
  SORTED_DRAFT,
  named,
} from './guestListSample.ts';
import { listWords } from './guestListWords.ts';

const { notYetWords, totalsSaid } = listWords('en');

const counts = countsOf(SORTED);

function names(choice: Parameters<typeof viewOf>[1], typed = ''): string[] {
  return viewOf(SORTED, choice, typed).rows.map((row) => row.guest.name);
}

describe('the sample event', () => {
  it('is 1,000 guests and 1,186 people, 60 not yet invited', () => {
    expect(totalsOf(GUESTS)).toEqual({ guests: 1000, people: 1186, notYetInvited: 60 });
    expect(PEOPLE).toBe(1186);
  });

  it('gives every filter line its count', () => {
    expect(counts).toEqual({
      changed: 12,
      all: 1000,
      invited: 940,
      coming: 612,
      maybe: 48,
      noReply: 214,
      notComing: 66,
      notYetInvited: 60,
      walkIn: 0,
      held: 22,
    });
    expect(ASKED).toEqual({
      coming: 612,
      maybe: 48,
      noReply: 214,
      notComing: 66,
      notYetInvited: 60,
    });
  });

  it('counts one more person, and no more guests, for a second held companion', () => {
    const more = GUESTS.map((guest) =>
      guest.name === 'Dr Emeka Nwosu'
        ? {
            ...guest,
            companions: [...guest.companions, { id: 'second', name: null, allergies: [] }],
          }
        : guest,
    );

    expect(totalsOf(more)).toEqual({ guests: 1000, people: 1187, notYetInvited: 60 });
    expect(countsOf(more).held).toBe(22);
    expect(viewOf(more, 'held', '').shown).toBe(22);
  });

  it('has 22 Held matches: 3 not sure yet, 16 no reply, 3 not coming', () => {
    const held = GUESTS.filter(isHeldMatch);

    expect(held).toHaveLength(22);
    expect(held.filter((guest) => stateOf(guest) === 'maybe')).toHaveLength(3);
    expect(held.filter((guest) => stateOf(guest) === 'noReply')).toHaveLength(16);
    expect(held.filter((guest) => stateOf(guest) === 'notComing')).toHaveLength(3);
    expect(
      sectionsOf(viewOf(SORTED, 'held', ''))?.map((section) => [section.state, section.count]),
    ).toEqual([
      ['maybe', 3],
      ['noReply', 16],
      ['notComing', 3],
    ]);
  });

  it('finds 3 of 1,000 for “nwosu”, one of them by a companion as well', () => {
    const view = viewOf(SORTED, 'all', 'nwosu');

    expect(view.rows.map((row) => row.guest.name)).toEqual([
      'Dr Emeka Nwosu',
      'Ifeoma Nwosu',
      'Kelechi Nwosu',
    ]);
    expect(view.shown).toBe(3);
    expect(view.rows[0]?.companions).toHaveLength(1);
  });

  it('finds a companion alone for “adanna”, and nobody for “okonkwo-smith”', () => {
    const alone = viewOf(SORTED, 'all', 'adanna');

    expect(alone.rows.map((row) => [row.guest.name, row.own])).toEqual([['Dr Emeka Nwosu', false]]);
    expect(viewOf(SORTED, 'all', 'okonkwo-smith').shown).toBe(0);
  });

  it('finds 1 of 1,000 for “nwosu” under No reply', () => {
    expect(names('noReply', 'nwosu')).toEqual(['Dr Emeka Nwosu']);
  });

  it('gives each guest one id, and a reply that is the same wherever they are listed', () => {
    expect(new Set(GUESTS.map((guest) => guest.id)).size).toBe(1000);
    const byState = (['coming', 'maybe', 'noReply', 'notComing', 'notYetInvited'] as const).map(
      (state) => new Set(viewOf(SORTED, state, '').rows.map((row) => row.guest.id)),
    );
    for (const guest of GUESTS) expect(byState.filter((ids) => ids.has(guest.id))).toHaveLength(1);
  });

  it('is built the same every time', () => {
    expect(byName(GUESTS).map((guest) => guest.id)).toEqual(SORTED.map((guest) => guest.id));
    expect(SORTED[0]?.name).toBe('Abena Owusu');
    expect(SORTED[999]?.name).toBe('Zuri Wekesa');
  });
});

describe('the boards’ guests are in their places', () => {
  it('opens the table by name as the iPad boards do', () => {
    expect(names('all').slice(0, 17)).toEqual([
      'Abena Owusu',
      'Abimbola Lawal',
      'Abiodun Salako',
      'Adaora Nnamdi',
      'Adebayo Ogunlesi',
      'Alhaji Musa Bello',
      'Amaka Eze',
      'Amara Okafor',
      'André Moreau',
      'Anjali Mehta',
      'Ayo Balogun',
      'Ayodele Fashola',
      'Bisi Adewale',
      'Bolanle Okeke',
      'Camille Dubois',
      'Chief Mrs Folasade Okonkwo-Williams',
      'Dr Emeka Nwosu',
    ]);
  });

  it('opens Coming on a phone as board 1 does, and ends it as board 21 does', () => {
    const coming = names('coming');

    expect(coming.slice(0, 10)).toEqual([
      'Abena Owusu',
      'Abiodun Salako',
      'Adaora Nnamdi',
      'Adebayo Ogunlesi',
      'Alhaji Musa Bello',
      'Amaka Eze',
      'Amara Okafor',
      'André Moreau',
      'Anjali Mehta',
      'Ayodele Fashola',
    ]);
    expect(coming.slice(-2)).toEqual(['Zainab Bello', 'Zoë Martin']);
  });

  it('runs from Ifeanyi Obi to Laila Rahman under Coming as board 2 does', () => {
    const coming = names('coming');
    const from = coming.indexOf('Ifeanyi Obi');

    expect(coming.slice(from, from + 10)).toEqual([
      'Ifeanyi Obi',
      'Ifeoma Nwosu',
      'Imani Njoroge',
      'Inês Duarte',
      'Isabel Carvalho',
      'Jamal Idris',
      'Jide Akintola',
      'João Almeida',
      'Kwame Mensah',
      'Laila Rahman',
    ]);
  });

  it('opens Not sure yet as board 21 does', () => {
    expect(names('maybe').slice(0, 5)).toEqual([
      'Ayo Balogun',
      'Chief Mrs Folasade Okonkwo-Williams',
      'Lucía Ortega',
      'Mireille Fontaine',
      'Segun Adebayo',
    ]);
  });

  it('opens No reply as boards 7 and 32 do', () => {
    expect(names('noReply').slice(0, 21)).toEqual([
      'Abimbola Lawal',
      'Bolanle Okeke',
      'Dr Emeka Nwosu',
      'Farid Mansour',
      'Fatima Sesay',
      'Femi Oyelaran',
      'Folarin Bankole',
      'Gabriel Santos',
      'Gideon Asante',
      'Giulia Conti',
      'Grace Achieng',
      'Habib Rahman',
      'Hassan Bakr',
      'Helena Costa',
      'Hyun-woo Park',
      'Joaquín Ruiz',
      'Nadia Haddad',
      'Oluwaseun Ajayi',
      'Sibusiso Dlamini',
      'Tereza Kowalska',
      'Tomás Ferreira',
    ]);
  });

  it('opens Held by name as boards 31 and 47 do', () => {
    expect(names('held').slice(0, 11)).toEqual([
      'Chief Mrs Folasade Okonkwo-Williams',
      'Dr Emeka Nwosu',
      'Femi Oyelaran',
      'Grace Achieng',
      'Hassan Bakr',
      'Sibusiso Dlamini',
      'Sola Obaseki',
      'Tereza Kowalska',
      'Uzoma Okpara',
      'Wole Adeyinka',
      'Yetunde Afolabi',
    ]);
  });

  it('ends the phone’s list as board 3 does', () => {
    expect(names('notYetInvited').slice(-9)).toEqual([
      'Rashida Bello',
      'Sade Akande',
      'Tariq Hassan',
      'Temitope Alabi',
      'Uche Okoro',
      'Valentina Rossi',
      'Wanjiru Kamau',
      'Yusuf Ibrahim',
      'Zainab Yusuf',
    ]);
    const kelechi = names('notYetInvited').indexOf('Kelechi Nwosu');
    expect(names('notYetInvited')[kelechi + 1]).toBe('Rashida Bello');
  });

  it('runs by name around Inês Duarte as the list beside her page does', () => {
    const all = names('all');
    const from = all.indexOf('Ifeanyi Obi');

    expect(all.slice(from, from + 9)).toEqual([
      'Ifeanyi Obi',
      'Ifeoma Nwosu',
      'Imani Njoroge',
      'Inês Duarte',
      'Isabel Carvalho',
      'Jamal Idris',
      'Jide Akintola',
      'João Almeida',
      'Joaquín Ruiz',
    ]);
  });

  it('gives the boards’ guests their companions and needs', () => {
    expect(named('Jamal Idris')?.companions.map((one) => [one.name, one.allergies])).toEqual([
      ['Layla Idris', ['Milk']],
      [null, []],
    ]);
    expect(named('Kelechi Nwosu')?.companions.map((one) => [one.name, one.allergies])).toEqual([
      ['Obinna Eze', ['Sesame']],
      [null, []],
    ]);
    expect(named('Dr Emeka Nwosu')).toMatchObject({
      reply: 'noReply',
      invited: true,
      allergies: ['Peanuts', 'Tree nuts'],
      group: 'Bride’s side',
    });
    expect(named('Chief Mrs Folasade Okonkwo-Williams')?.needs).toEqual([
      'Step-free access',
      'A seat near an exit',
    ]);
  });

  it('holds every companion of a No reply guest', () => {
    const withCompanions = GUESTS.filter(
      (guest) => stateOf(guest) === 'noReply' && guest.companions.length > 0,
    );

    expect(withCompanions).toHaveLength(16);
    expect(withCompanions.every(isHeldMatch)).toBe(true);
  });
});

describe('the sample as a draft', () => {
  it('keeps both totals and has all 1,000 still to invite', () => {
    expect(totalsOf(SORTED_DRAFT)).toEqual({ guests: 1000, people: 1186, notYetInvited: 1000 });
    expect(countsOf(SORTED_DRAFT)).toMatchObject({ invited: 0, held: 0, changed: 0 });
    expect(SORTED_DRAFT.slice(0, 3).map((guest) => guest.name)).toEqual([
      'Abena Owusu',
      'Abimbola Lawal',
      'Abiodun Salako',
    ]);
  });
});

describe('the sample with nobody left to invite', () => {
  it('keeps both totals, and moves the 60 to No reply', () => {
    expect(totalsOf(SORTED_ALL_INVITED)).toEqual({ guests: 1000, people: 1186, notYetInvited: 0 });
    expect(countsOf(SORTED_ALL_INVITED)).toMatchObject({
      invited: 1000,
      coming: 612,
      maybe: 48,
      noReply: 274,
      notComing: 66,
      notYetInvited: 0,
    });
  });

  it('leaves the figure out of the top line, seen and aloud', () => {
    const totals = totalsOf(SORTED_ALL_INVITED);

    expect(notYetWords(totals)).toBeNull();
    expect(totalsSaid(totals)).toBe('1,000 guests, 1,186 people.');
  });
});

describe('two guests of one name', () => {
  it('are two rows, told apart by their id', () => {
    const { rows, shown } = viewOf(SORTED, STARTS.sameName.choice, STARTS.sameName.typed);

    expect(shown).toBe(2);
    expect(rows.map((row) => row.guest.name)).toEqual(['Tunde Bakare', 'Tunde Bakare']);
    expect(new Set(rows.map((row) => row.guest.id)).size).toBe(2);
    expect(rows.map((row) => row.guest.group)).toEqual(['Work', 'Groom’s side']);
  });
});

describe('each state’s start', () => {
  it('names guests the sample has', () => {
    for (const key of STATE_KEYS) {
      const start = STARTS[key];
      for (const name of [start.at, start.guest, ...start.opened])
        if (name != null) expect(named(name), `${key}: ${name}`).not.toBeNull();
      if (start.companion != null)
        expect(
          named(start.guest ?? '')?.companions.some((one) => one.name === start.companion),
          key,
        ).toBe(true);
    }
  });

  it('offers the reminder for 214 on No reply, and not to a member who cannot send', () => {
    const sending = (key: 'noReply' | 'noReplyPlain' | 'noReplySearch') =>
      reminderCount(
        viewOf(SORTED, STARTS[key].choice, STARTS[key].typed),
        counts,
        capabilitiesOf(STARTS[key].member, STARTS[key].stage).sending,
      );

    expect(sending('noReply')).toBe(214);
    expect(sending('noReplyPlain')).toBeNull();
    expect(sending('noReplySearch')).toBeNull();
  });
});
