import { describe, expect, it } from 'vitest';

import {
  type Choice,
  type Companion,
  type Guest,
  type Reply,
  STARTS,
  STATE_KEYS,
  allergicCompanions,
  asDraft,
  byName,
  capabilitiesOf,
  choiceOf,
  clearsOf,
  companionStandings,
  countsOf,
  foldOpen,
  found,
  initialsOf,
  isHeldMatch,
  menuLines,
  notRepliedOf,
  pressedAfterNarrowing,
  reminderCount,
  rowAtLine,
  rowSaysReply,
  sectionsOf,
  standingOf,
  stateHref,
  stateKeyOf,
  stateOf,
  totalsOf,
  viewOf,
} from './guestListRules.ts';
import { SORTED } from './guestListSample.ts';

function companion(id: string, name: string | null = null, allergies: string[] = []): Companion {
  return { id, name, allergies };
}

function guest(
  name: string,
  reply: Reply,
  companions: Companion[] = [],
  rest: Partial<Guest> = {},
): Guest {
  return {
    id: name,
    name,
    reply,
    invited: true,
    group: null,
    allergies: [],
    needs: [],
    companions,
    changed: false,
    ...rest,
  };
}

const CAN_SEND = { member: true, event: true };

const FIVE: readonly Guest[] = [
  guest('Ama Darko', 'coming'),
  guest('Bayo Ade', 'coming', [companion('b1', 'Tola Ade'), companion('b2')]),
  guest('Chidi Obi', 'maybe', [companion('c1', 'Nkem Obi')]),
  guest('Dayo Cole', 'noReply'),
  guest('Efe Uwa', 'noReply', [], { invited: false }),
];

describe('the criteria’s five guests', () => {
  const counts = countsOf(FIVE);

  it('is 5 guests and 8 people, 1 not yet invited', () => {
    expect(totalsOf(FIVE)).toEqual({ guests: 5, people: 8, notYetInvited: 1 });
  });

  it('counts each guest once on every filter line', () => {
    expect(counts).toMatchObject({
      all: 5,
      invited: 4,
      coming: 2,
      maybe: 1,
      noReply: 1,
      notComing: 0,
      notYetInvited: 1,
      held: 1,
    });
  });

  it('shows under Held the Not sure yet guest whose companion is held', () => {
    const view = viewOf(byName(FIVE), 'held', '');

    expect(view.rows.map((row) => row.guest.name)).toEqual(['Chidi Obi']);
    expect(view.shown).toBe(1);
  });

  it('keeps Held at 1 and guests at 5 when that guest gains a second held companion', () => {
    const more = FIVE.map((one) =>
      one.name === 'Chidi Obi' ? { ...one, companions: [...one.companions, companion('c2')] } : one,
    );

    expect(countsOf(more).held).toBe(1);
    expect(totalsOf(more)).toEqual({ guests: 5, people: 9, notYetInvited: 1 });
  });

  it('no longer matches Held once that guest is Coming', () => {
    const now = FIVE.map((one) =>
      one.name === 'Chidi Obi' ? { ...one, reply: 'coming' as const } : one,
    );

    expect(now.filter(isHeldMatch)).toEqual([]);
    expect(countsOf(now)).toMatchObject({ held: 0, coming: 3, maybe: 0 });
    expect(totalsOf(now)).toEqual({ guests: 5, people: 8, notYetInvited: 1 });
  });
});

describe('a guest’s state', () => {
  it('is Not yet invited until invited, then the reply', () => {
    expect(stateOf(guest('A', 'noReply', [], { invited: false }))).toBe('notYetInvited');
    expect(stateOf(guest('A', 'noReply'))).toBe('noReply');
    expect(stateOf(guest('A', 'coming', [], { invited: false }))).toBe('coming');
  });

  it('holds a companion while their guest is not Coming', () => {
    expect(standingOf(guest('A', 'coming'))).toBe('coming');
    expect(standingOf(guest('A', 'maybe'))).toBe('held');
    expect(standingOf(guest('A', 'noReply'))).toBe('held');
    expect(standingOf(guest('A', 'notComing'))).toBe('held');
    expect(standingOf(guest('A', 'noReply', [], { invited: false }))).toBe('notYetInvited');
  });

  it('matches Held only with a companion to hold', () => {
    expect(isHeldMatch(guest('A', 'maybe'))).toBe(false);
    expect(isHeldMatch(guest('A', 'maybe', [companion('1')]))).toBe(true);
    expect(isHeldMatch(guest('A', 'coming', [companion('1')]))).toBe(false);
    expect(isHeldMatch(guest('A', 'noReply', [companion('1')], { invited: false }))).toBe(false);
  });

  it('counts a guest under Held by their companions’ own standing', () => {
    const away = { ...companion('1'), away: true } as const;
    const alone = guest('A', 'notComing', [away]);
    const mixed = guest('B', 'notComing', [away, companion('2')]);

    expect(countsOf([alone, mixed])).toMatchObject({ held: 1, notComing: 2 });
    expect(viewOf([alone, mixed], 'held', '').rows.map((row) => row.guest.name)).toEqual(['B']);
    expect(companionStandings({ guest: mixed, own: true, companions: [] })).toEqual([
      'notComing',
      'held',
    ]);
    expect(companionStandings({ guest: mixed, own: false, companions: ['2'] })).toEqual(['held']);
  });
});

describe('search', () => {
  const emeka = guest('Dr Emeka Nwosu', 'noReply', [companion('e1', 'Adanna Nwosu')]);
  const ines = guest('Inês Duarte', 'coming', [companion('i1', 'Rui Duarte'), companion('i2')]);

  it('matches a guest’s name anywhere, whatever the case or accents', () => {
    expect(found(ines, 'ines')?.own).toBe(true);
    expect(found(ines, 'DUAR')?.own).toBe(true);
    expect(found(ines, 'nwosu')).toBeNull();
  });

  it('matches a named companion, who counts as their guest', () => {
    expect(found(emeka, 'adanna')).toEqual({ guest: emeka, own: false, companions: ['e1'] });
    expect(found(emeka, 'nwosu')).toEqual({ guest: emeka, own: true, companions: ['e1'] });
    expect(found(ines, 'rui')?.companions).toEqual(['i1']);
  });

  it('never matches a companion with no name by their guest’s name', () => {
    expect(found(ines, 'guest of')).toBeNull();
  });

  it('counts guests, not the people found', () => {
    const view = viewOf(byName([emeka, ines]), 'all', 'nwosu');

    expect(view.shown).toBe(1);
    expect(view.narrowed).toBe(true);
  });

  it('leaves the event’s totals and every filter line as they were', () => {
    const guests = byName(FIVE);
    const before = { totals: totalsOf(guests), counts: countsOf(guests) };
    viewOf(guests, 'held', 'obi');

    expect({ totals: totalsOf(guests), counts: countsOf(guests) }).toEqual(before);
  });
});

describe('the filter', () => {
  it('lists the lines in the boards’ order, with Held apart', () => {
    const lines = menuLines(countsOf(FIVE.map((one) => ({ ...one, changed: true }))));

    expect(lines.map((line) => line.choice)).toEqual([
      'changed',
      'all',
      'invited',
      'coming',
      'maybe',
      'noReply',
      'notComing',
      'notYetInvited',
      'held',
    ]);
    expect(lines.filter((line) => line.ruled).map((line) => line.choice)).toEqual([
      'changed',
      'invited',
      'notYetInvited',
    ]);
  });

  it('leaves out Changed since you looked while nothing has changed', () => {
    expect(menuLines(countsOf(FIVE)).map((line) => line.choice)).not.toContain('changed');
  });

  it('reads an unknown choice as All', () => {
    expect(choiceOf('nobody')).toBeNull();
    expect(choiceOf('held')).toBe('held');
    expect(['coming', 'noreply', 'notcoming'].map(choiceOf)).toEqual([
      'coming',
      'noReply',
      'notComing',
    ]);
  });

  it('lists Walk-in only while it is chosen or somebody is in it, before the rule Held stands after', () => {
    const counts = countsOf(FIVE);
    const chosen = menuLines(counts, 'walkIn');

    expect(menuLines(counts).map((line) => line.choice)).not.toContain('walkIn');
    expect(chosen.slice(-2).map(({ choice, count, ruled }) => [choice, count, ruled])).toEqual([
      ['walkIn', 0, true],
      ['held', 1, false],
    ]);
    expect(chosen.find((line) => line.choice === 'notYetInvited')?.ruled).toBe(false);
  });

  it('offers one way to clear each of them, and only what is there to clear', () => {
    const cleared = (choice: Choice, typed: string) =>
      clearsOf(viewOf(byName(FIVE), choice, typed));

    expect(cleared('coming', '')).toEqual({ filter: true, card: 'filter' });
    expect(cleared('walkIn', '')).toEqual({ filter: false, card: 'filter' });
    expect(cleared('coming', 'nobody at all')).toEqual({ filter: true, card: 'search' });
    expect(cleared('all', 'nobody at all')).toEqual({ filter: false, card: 'search' });
  });

  it('is narrowed by a filter or by a search, not by All alone', () => {
    const guests = byName(FIVE);

    expect(viewOf(guests, 'all', '').narrowed).toBe(false);
    expect(viewOf(guests, 'all', '  ').narrowed).toBe(false);
    expect(viewOf(guests, 'coming', '').narrowed).toBe(true);
    expect(viewOf(guests, 'all', 'a').narrowed).toBe(true);
    expect(viewOf(guests, 'coming', '').shown).toBe(2);
  });
});

describe('a phone’s sections', () => {
  const guests = byName(FIVE);

  it('groups All by reply, each heading counting its guests', () => {
    expect(
      sectionsOf(viewOf(guests, 'all', ''))?.map((section) => [section.state, section.count]),
    ).toEqual([
      ['coming', 2],
      ['maybe', 1],
      ['noReply', 1],
      ['notYetInvited', 1],
    ]);
  });

  it('keeps Held’s guests under their own reply, counting the guests shown', () => {
    const held = [...FIVE, guest('Femi Ojo', 'notComing', [companion('f1')])];

    expect(
      sectionsOf(viewOf(byName(held), 'held', ''))?.map((section) => [
        section.state,
        section.count,
      ]),
    ).toEqual([
      ['maybe', 1],
      ['notComing', 1],
    ]);
  });

  it('is one run for a single reply or a search, which says each reply on its row', () => {
    expect(sectionsOf(viewOf(guests, 'noReply', ''))).toBeNull();
    expect(sectionsOf(viewOf(guests, 'all', 'a'))).toBeNull();
    expect(rowSaysReply(viewOf(guests, 'noReply', ''))).toBe(false);
    expect(rowSaysReply(viewOf(guests, 'all', 'a'))).toBe(true);
    expect(rowSaysReply(viewOf(guests, 'all', ''))).toBe(false);
    expect(rowSaysReply(viewOf(guests, 'all', ''), true)).toBe(true);
    expect(rowSaysReply(viewOf(guests, 'noReply', ''), true)).toBe(false);
  });
});

describe('a fold', () => {
  const [, bayo, chidi] = FIVE as [Guest, Guest, Guest];

  it('is shut until pressed, and changes no count', () => {
    const view = viewOf(byName(FIVE), 'all', '');
    const row = view.rows.find((one) => one.guest === bayo);
    const before = countsOf(FIVE);

    expect(row && foldOpen(row, 'all', new Map())).toBe(false);
    expect(row && foldOpen(row, 'all', new Map([[bayo.id, true]]))).toBe(true);
    expect(countsOf(FIVE)).toEqual(before);
  });

  it('is open under Held and for a companion a search found, until the member shuts it', () => {
    const held = viewOf(byName(FIVE), 'held', '').rows[0];
    const search = viewOf(byName(FIVE), 'all', 'obi').rows[0];
    const alone = viewOf(byName(FIVE), 'all', 'nkem').rows[0];

    expect(held && foldOpen(held, 'held', new Map())).toBe(true);
    expect(held && foldOpen(held, 'held', new Map([[chidi.id, false]]))).toBe(false);
    expect(search && foldOpen(search, 'all', new Map())).toBe(true);
    expect(alone?.own).toBe(false);
  });

  it('stays shut for a found companion while a reply is chosen', () => {
    const search = viewOf(byName(FIVE), 'all', 'obi').rows[0];

    expect(search && foldOpen(search, 'noReply', new Map())).toBe(false);
    expect(search && foldOpen(search, 'noReply', new Map([[search.guest.id, true]]))).toBe(true);
  });

  it('forgets what was shut when the list is narrowed again', () => {
    const pressed = new Map([
      ['a', true],
      ['b', false],
    ]);

    expect([...pressedAfterNarrowing(pressed)]).toEqual([['a', true]]);
  });

  it('says how many companions have an allergy', () => {
    const one = guest('A', 'coming', [companion('1', 'B', ['Milk']), companion('2')]);

    expect(allergicCompanions(one)).toBe(1);
    expect(allergicCompanions(bayo)).toBe(0);
  });
});

describe('Prepare reminder', () => {
  const guests = byName(FIVE);
  const counts = countsOf(guests);

  it('shows for the whole No reply group', () => {
    expect(reminderCount(viewOf(guests, 'noReply', ''), counts, CAN_SEND)).toBe(1);
  });

  it('is gone with a search, another filter, or nobody to remind', () => {
    expect(reminderCount(viewOf(guests, 'noReply', 'dayo'), counts, CAN_SEND)).toBeNull();
    expect(reminderCount(viewOf(guests, 'all', ''), counts, CAN_SEND)).toBeNull();
    expect(reminderCount(viewOf(guests, 'held', ''), counts, CAN_SEND)).toBeNull();

    const replied = byName(FIVE.filter((one) => stateOf(one) !== 'noReply'));
    expect(reminderCount(viewOf(replied, 'noReply', ''), countsOf(replied), CAN_SEND)).toBeNull();
  });

  it('is gone without the permission to send, or for an event that cannot send', () => {
    const view = viewOf(guests, 'noReply', '');

    expect(reminderCount(view, counts, { member: false, event: true })).toBeNull();
    expect(reminderCount(view, counts, { member: true, event: false })).toBeNull();
    expect(capabilitiesOf('manager', 'planning').sending).toEqual(CAN_SEND);
    expect(capabilitiesOf('noMessages', 'planning').sending.member).toBe(false);
    expect(capabilitiesOf('viewer', 'planning').sending.member).toBe(false);
    expect(capabilitiesOf('manager', 'draft').sending.event).toBe(false);
    expect(capabilitiesOf('manager', 'day').sending.event).toBe(true);
  });
});

describe('whom the No reply group is waiting for', () => {
  const asked = (guests: readonly Guest[], typed = '') =>
    notRepliedOf(viewOf(guests, 'noReply', typed), guests);

  it('counts the companions held behind those guests, and nobody else’s', () => {
    const away = { ...companion('c'), away: true as const };
    const guests = [
      guest('Ada', 'noReply', [companion('a'), companion('b')]),
      guest('Bola', 'noReply', [away]),
      guest('Chi', 'maybe', [companion('d')]),
      guest('Dayo', 'noReply', [companion('e')], { invited: false }),
    ];

    expect(asked(guests)).toEqual({ havent: 4, haventGuests: 2, haventCompanions: 2 });
  });

  it('takes a guest and the companions they hold from the figures once they reply', () => {
    const one = SORTED.find((each) => stateOf(each) === 'noReply' && each.companions.length === 1);
    const replied = SORTED.map((each) =>
      each === one ? { ...each, reply: 'coming' as const } : each,
    );

    expect(asked(SORTED)).toEqual({ havent: 230, haventGuests: 214, haventCompanions: 16 });
    expect(asked(replied)).toEqual({ havent: 228, haventGuests: 213, haventCompanions: 15 });
    expect(reminderCount(viewOf(replied, 'noReply', ''), countsOf(replied), CAN_SEND)).toBe(213);
  });

  it('is said of nobody with a search, another filter, or everybody’s answer in', () => {
    const replied = SORTED.filter((one) => stateOf(one) !== 'noReply');

    expect(asked(SORTED, 'a')).toBeNull();
    expect(notRepliedOf(viewOf(SORTED, 'all', ''), SORTED)).toBeNull();
    expect(asked(replied)).toBeNull();
  });
});

describe('a member who can view', () => {
  it('adds nobody and reads no needs', () => {
    expect(capabilitiesOf('viewer', 'planning')).toMatchObject({ adds: false, readsNeeds: false });
    expect(capabilitiesOf('noMessages', 'planning')).toMatchObject({
      adds: true,
      readsNeeds: true,
    });
  });
});

describe('a draft', () => {
  it('has invited nobody: both totals stand and every guest is still to invite', () => {
    const draft = asDraft(FIVE);

    expect(totalsOf(draft)).toEqual({ guests: 5, people: 8, notYetInvited: 5 });
    expect(countsOf(draft)).toMatchObject({ all: 5, invited: 0, notYetInvited: 5, held: 0 });
  });

  it('draws no fold beside a guest', () => {
    expect(capabilitiesOf('manager', 'draft').folds).toBe(false);
    expect(capabilitiesOf('manager', 'planning').folds).toBe(true);
    expect(capabilitiesOf('viewer', 'day').folds).toBe(true);
  });
});

describe('names', () => {
  it('sorts by the name as written, a title included, whatever the case or accents', () => {
    const names = ['Zoë Martin', 'Dr Emeka Nwosu', 'andré Moreau', 'Chief Ada', 'Ama Darko'];

    expect(byName(names.map((name) => guest(name, 'coming'))).map((one) => one.name)).toEqual([
      'Ama Darko',
      'andré Moreau',
      'Chief Ada',
      'Dr Emeka Nwosu',
      'Zoë Martin',
    ]);
  });

  it('keeps two guests of one name in the order given', () => {
    const twins = [guest('Tunde Bakare', 'coming'), guest('Tunde Bakare', 'maybe')];
    twins[0] = { ...twins[0]!, id: 'first' };
    twins[1] = { ...twins[1]!, id: 'second' };

    expect(byName(twins).map((one) => one.id)).toEqual(['first', 'second']);
  });

  it('takes initials from the first and last word', () => {
    expect(initialsOf('Dr Emeka Nwosu')).toBe('DN');
    expect(initialsOf('Chief Mrs Folasade Okonkwo-Williams')).toBe('CO');
    expect(initialsOf('Inês Duarte')).toBe('ID');
    expect(initialsOf('Zoë')).toBe('Z');
  });
});

describe('the row an iPad keeps when it turns', () => {
  const laid = new Map([
    [7, { top: 500, tall: 52 }],
    [8, { top: 552, tall: 132 }],
    [9, { top: 684, tall: 52 }],
  ]);

  it('is the one under the pinned names, an unfolded one included', () => {
    expect(rowAtLine(laid, 520)).toBe(7);
    expect(rowAtLine(laid, 670)).toBe(8);
  });

  it('is the row that starts at the line, so turning again keeps it', () => {
    expect(rowAtLine(laid, 552)).toBe(8);
    expect(rowAtLine(laid, 551.5)).toBe(8);
  });

  it('is nobody while the top of the page is still in view', () => {
    expect(rowAtLine(laid, 400)).toBeNull();
  });
});

describe('the states', () => {
  it('has a start and a link for each, and reads an unknown one as the top', () => {
    for (const key of STATE_KEYS) {
      expect(STARTS[key]).toBeDefined();
      expect(stateHref(key)).toBe(`/demo/guest-list?state=${key}`);
      expect(stateKeyOf(key)).toBe(key);
    }
    expect(stateKeyOf('nothing')).toBe('top');
    expect(stateKeyOf(undefined)).toBe('top');
  });
});
