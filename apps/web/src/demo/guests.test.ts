import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CLOCKS, sampleEvent } from './events.ts';
import { SAMPLE_GUESTS } from './guestCounts.ts';
import {
  DRAFT,
  DRAFT_PAST,
  GUESTS_STATES,
  PARTY,
  WALK_IN,
  WEDDING,
  changedView,
  closeLine,
  countsOf,
  erasedHouseholds,
  erasurePendingHousehold,
  guestsCardOf,
  guestsStart,
  replyLine,
  handMarked,
  haventLine,
  invitationLine,
  invitesOn,
  linesOf,
  markInvited,
  markNotInvited,
  namedIn,
  namedOf,
  numberMatches,
  placeName,
  placesTo,
  recordReply,
  removePlaceName,
  startTicks,
  replyByOf,
  sampleGuests,
  saveGuest,
  seatedOf,
  valuesOf,
  viewBase,
  viewOf,
} from './guests.ts';
import { GW } from './guestsWords.ts';
import { changesSince } from './changedSince.ts';
import { COMING, GUESTS_N, NOT_REPLIED, countOf } from './messages.ts';
import { GROUPS } from './messagesTo.ts';

const NONE = new Set<never>();
const DAY = '2026-11-03';

describe('an unnamed place, by the product’s rule (sc-172313)', () => {
  const names = (list: readonly (string | null)[]) =>
    list.map((_, at) => placeName('Ada', list, at));

  it('numbers blank places from the second, counting blanks, not positions', () => {
    expect(names([null, 'Bo', null])).toEqual(['Guest of Ada', 'Bo', 'Guest of Ada · 2']);
    expect(names(['Bo', 'Cy', ''])).toEqual(['Bo', 'Cy', 'Guest of Ada']);
    expect(names(['', ' '])).toEqual(['Guest of Ada', 'Guest of Ada · 2']);
    expect(names(['Bo', null])).toEqual(['Bo', 'Guest of Ada']);
  });

  it('names Remove by the same count, a named place by its name', () => {
    const removes = (list: readonly (string | null)[], host = 'Ada') =>
      list.map((_, at) => removePlaceName(host, list, at, `place ${at + 1}`));

    expect(removes([null, 'Bo', null])).toEqual([
      'Remove Ada’s guest',
      'Remove Bo',
      'Remove Ada’s guest · 2',
    ]);
    expect(removes(['Bo', 'Cy', ''])).toEqual(['Remove Bo', 'Remove Cy', 'Remove Ada’s guest']);
    expect(removes(['', ' '])).toEqual(['Remove Ada’s guest', 'Remove Ada’s guest · 2']);
    expect(removes(['Bo', ''], '')).toEqual(['Remove Bo', 'Remove place 2']);
  });
});

describe('the wedding counts as Messaging B counts it (pm, 7 Nov)', () => {
  const counts = countsOf(sampleGuests(WEDDING));

  it('has 156 on the list, 142 invited and 96 coming', () => {
    expect(counts).toMatchObject({
      all: 156,
      invited: 142,
      coming: 96,
      notSure: 10,
      noReply: 21,
      held: 6,
      notComing: 9,
      notYet: 14,
    });
  });

  it('keeps the choices exclusive: the replies add up to Invited, and Invited and Not yet invited to All', () => {
    expect(counts.coming + counts.notSure + counts.noReply + counts.held + counts.notComing).toBe(
      counts.invited,
    );
    expect(counts.invited + counts.notYet).toBe(counts.all);
  });

  it('says 25 haven’t replied: the 21 guests and the 4 companions held behind them', () => {
    expect(counts.havent).toBe(25);
    expect(counts.haventGuests).toBe(21);
    expect(counts.haventCompanions).toBe(4);
  });

  it('agrees with Messaging and with Events’ tiles', () => {
    expect(counts.invited).toBe(GUESTS_N);
    expect(counts.coming).toBe(countOf(COMING, GROUPS));
    expect(counts.havent).toBe(countOf(NOT_REPLIED, GROUPS));
    expect(SAMPLE_GUESTS[WEDDING]).toEqual({
      invited: counts.invited,
      coming: counts.coming,
      replied: counts.invited - counts.havent,
    });
  });

  it('counts the paused party as its tile does, and the draft as 12 nobody has invited', () => {
    const party = countsOf(sampleGuests(PARTY));
    const draft = countsOf(sampleGuests(DRAFT));

    expect(SAMPLE_GUESTS[PARTY]).toEqual({
      invited: party.invited,
      coming: party.coming,
      replied: party.invited - party.havent,
    });
    expect(party.all).toBe(48);
    expect(draft).toMatchObject({ all: 12, invited: 0, notYet: 12 });
  });
});

describe('the list (sc-3772)', () => {
  const list = sampleGuests(WEDDING);
  const replyBy = replyByOf(WEDDING);

  it('groups by reply in sc-3772’s order, the first rows then Show all', () => {
    const { view, shown } = viewOf(list, 'all', '', NONE, replyBy);

    expect(shown).toBe(156);
    if (view.kind !== 'groups') throw new Error('groups');
    expect(view.groups.map((group) => [group.reply, group.count, group.collapsed])).toEqual([
      ['coming', 96, true],
      ['notSure', 10, true],
      ['noReply', 21, true],
      ['notComing', 9, true],
      ['notYet', 14, true],
    ]);
    expect(view.groups[0]?.rows.map((row) => [row.person.name, row.indent, row.line])).toEqual([
      ['Alhaji Musa Bello', false, 'Coming · replied Oct 14 · 1 companion · 0 of 1 named'],
      ['Guest of Alhaji Musa Bello', true, 'Coming'],
      ['Amaka Eze', false, 'Coming · replied Oct 13'],
    ]);
    expect(view.groups[1]?.rows.map((row) => row.line)).toEqual([
      'Not sure yet · asked to decide by Nov 4 · 1 companion · 0 of 1 named',
      'Held · comes only if their host accepts',
      'Not sure yet · asked to decide by Nov 4',
    ]);
  });

  it('opens a group in full with Show all', () => {
    const { view } = viewOf(list, 'all', '', new Set(['coming']), replyBy);

    if (view.kind !== 'groups') throw new Error('groups');
    expect(view.groups[0]?.collapsed).toBe(false);
    expect(view.groups[0]?.rows).toHaveLength(96);
  });

  it('filters to No reply · 21, each row saying how they were invited', () => {
    const { view, shown } = viewOf(list, 'noReply', '', NONE, replyBy);

    expect(shown).toBe(21);
    if (view.kind !== 'rows') throw new Error('rows');
    expect(view.rows[0]).toMatchObject({
      line: 'Invited by Folake Adeyemi, WhatsApp, Oct 9',
      contact: 'emeka.nwosu@nhs.net · +44 7700 900231',
      label:
        'Dr Emeka Nwosu, No reply, Invited by Folake Adeyemi, WhatsApp, Oct 9, emeka.nwosu@nhs.net, +44 7700 900231, Allergy, Dietary notes',
    });

    const viewer = viewOf(list, 'noReply', '', NONE, replyBy, false).view;

    if (viewer.kind !== 'rows') throw new Error('rows');
    expect(viewer.rows.every((row) => row.contact == null)).toBe(true);
    expect(viewer.rows[0]?.label).not.toContain('nhs.net');
    expect(view.rows.slice(0, 5).map((row) => row.person.name)).toEqual([
      'Dr Emeka Nwosu',
      'Joaquín Ruiz',
      'Nadia Haddad',
      'Oluwaseun Ajayi',
      'Tomás Ferreira',
    ]);
  });

  it('finds by name only for someone who cannot see contact details (sc-3773, 7 Nov)', () => {
    expect(viewOf(list, 'all', 'nhs.net', NONE, replyBy, false).shown).toBe(0);
    expect(viewOf(list, 'all', '900412', NONE, replyBy, false).shown).toBe(0);
    expect(viewOf(list, 'all', 'nwosu', NONE, replyBy, false).shown).toBe(2);
  });

  it('counts a walk-in as a choice of its own, so the choices add up to All', () => {
    const day = countsOf([...list, WALK_IN]);

    expect(day.walkIn).toBe(1);
    expect(day.invited + day.notYet + day.walkIn).toBe(day.all);
    expect(viewOf([...list, WALK_IN], 'walkIn', '', NONE, replyBy).shown).toBe(1);
  });

  it('finds by name, email address or number, inside the filter', () => {
    expect(viewOf(list, 'all', 'okon', NONE, replyBy).shown).toBe(2);
    expect(viewOf(list, 'all', 'kofi', NONE, replyBy).shown).toBe(0);
    expect(viewOf(list, 'held', 'marta', NONE, replyBy).shown).toBe(0);
    const held = viewOf(list, 'held', 'adanna', NONE, replyBy).view;
    expect(held.kind === 'rows' && held.rows.map((row) => row.line)).toEqual([
      'Guest of Dr Emeka Nwosu · Held · comes only if their host accepts',
    ]);
    expect(held.kind === 'rows' && held.rows.map((row) => row.label)).toEqual([
      'Adanna Nwosu, Guest of Dr Emeka Nwosu · Held · comes only if their host accepts',
    ]);
    expect(viewOf(list, 'all', 'nhs.net', NONE, replyBy).shown).toBe(1);
    expect(viewOf(list, 'all', '900412', NONE, replyBy).shown).toBe(1);
    expect(viewOf(list, 'all', 'ines', NONE, replyBy).shown).toBe(2);
  });
});

describe('erased companions are places without names (sc-184191)', () => {
  const list = erasedHouseholds(sampleGuests(WEDDING));
  const replyBy = replyByOf(WEDDING);
  const rowsOf = (holder: string) => {
    const every = new Set(['coming', 'notSure', 'noReply', 'notComing', 'notYet'] as const);
    const { view } = viewOf(list, 'all', '', every, replyBy);
    const rows = view.kind === 'groups' ? view.groups.flatMap((group) => group.rows) : view.rows;

    return rows.filter((row) => row.person.guest.id === holder);
  };
  const holder = (id: string) => {
    const found = list.find((one) => one.id === id);
    if (found == null) throw new Error(id);

    return found;
  };

  it('counts three erased places in the total and none as named', () => {
    expect(namedOf(holder('hadiza-musa'))).toBe(0);
    expect(rowsOf('hadiza-musa').map((row) => row.person.name)).toEqual([
      'Erased guest',
      'Erased guest',
      'Erased guest',
      'Erased guest',
    ]);
    expect(rowsOf('hadiza-musa')[0]?.line).toMatch(/· 3 companions · 0 of 3 named$/u);
  });

  it('counts each companion by their own erasure, and spaces as blank', () => {
    expect(namedOf(holder('tariq-hassan'))).toBe(1);
    expect(rowsOf('tariq-hassan')[0]?.line).toMatch(/· 3 companions · 1 of 3 named$/u);
    expect(rowsOf('tariq-hassan').map((row) => row.person.name)).toContain('Erased guest');
  });

  it('never counts an erased companion as named, whatever name its record still holds', () => {
    const tariq = holder('tariq-hassan');
    const kept = {
      ...tariq,
      companions: tariq.companions.map((one) =>
        one.erased === true ? { ...one, name: 'Old Name' } : one,
      ),
    };

    expect(kept.companions.some((one) => one.erased === true && one.name === 'Old Name')).toBe(
      true,
    );
    expect(namedOf(kept)).toBe(1);
  });

  it('opens both holders as states', () => {
    for (const key of ['erasedPlaces', 'erasedPlacesMixed'] as const)
      expect(guestsStart(key, new URLSearchParams()).list).toEqual(list);
  });

  it('opens Edit on an erased place with no name, and counts it as Edit counts it (sc-185659)', () => {
    const tariq = holder('tariq-hassan');
    const kept = {
      ...tariq,
      companions: tariq.companions.map((one) =>
        one.erased === true ? { ...one, name: 'Old Name' } : one,
      ),
    };
    const values = valuesOf(kept);

    expect(values.companions.map((one) => one.name)).toEqual(['Amira Hassan', '   ', '']);
    expect(namedIn(values.companions)).toBe(1);
    expect(namedIn(values.companions)).toBe(namedOf(kept));
  });

  it('counts both names while an erasure is only asked for (sc-185659)', () => {
    const pending = erasurePendingHousehold(sampleGuests(WEDDING)).find(
      (one) => one.id === 'tariq-hassan',
    );
    if (pending == null) throw new Error('tariq-hassan');

    expect(namedOf(pending)).toBe(2);
    expect(namedIn(valuesOf(pending).companions)).toBe(2);
  });

  it('keeps an erased place erased when Edit saves', () => {
    const tariq = holder('tariq-hassan');
    const saved = saveGuest(list, 'tariq-hassan', valuesOf(tariq), '2026-12-17').find(
      (one) => one.id === 'tariq-hassan',
    );

    expect(saved?.companions[2]).toMatchObject({ id: 'tariq-hassan-c3', erased: true, name: null });
  });

  it('reopens Edit at 1 of 4 named after a blank place is added and saved (sc-185659)', () => {
    const before = valuesOf(holder('tariq-hassan'));
    const values = { ...before, companions: [...before.companions, { id: null, name: '' }] };
    const saved = saveGuest(list, 'tariq-hassan', values, '2026-12-17').find(
      (one) => one.id === 'tariq-hassan',
    );
    if (saved == null) throw new Error('tariq-hassan');
    const reopened = valuesOf(saved);

    expect(reopened.companions).toHaveLength(4);
    expect(namedIn(reopened.companions)).toBe(1);
    expect(reopened.companions[2]).toMatchObject({ name: '', erased: true });
  });

  it('opens Edit on both households as states', () => {
    expect(guestsStart('erasedPlacesEdit', new URLSearchParams()).pane).toMatchObject({
      kind: 'edit',
      id: 'tariq-hassan',
    });
    expect(guestsStart('erasurePendingEdit', new URLSearchParams()).list).toEqual(
      erasurePendingHousehold(sampleGuests(WEDDING)),
    );
  });
});

describe('a number, in any form (sc-3772)', () => {
  const musa = { country: 'NG', number: '803 412 7730' };

  it('matches the national form, the international one, and with or without spaces', () => {
    expect(numberMatches(musa, '0803 412 7730')).toBe(true);
    expect(numberMatches(musa, '08034127730')).toBe(true);
    expect(numberMatches(musa, '+234 803 412')).toBe(true);
    expect(numberMatches(musa, '412 7730')).toBe(true);
    expect(numberMatches(musa, '0412 7730')).toBe(false);
  });

  it('counts only from 3 digits, and never with letters in the box', () => {
    expect(numberMatches(musa, '80')).toBe(false);
    expect(numberMatches(musa, 'Table 803')).toBe(false);
    expect(viewOf(sampleGuests(WEDDING), 'all', '0803 412', NONE, null).shown).toBe(1);
  });
});

describe('the card’s words (l10n, 8 Nov)', () => {
  it('says how many of each have not replied, each number in its own form', () => {
    const counts = countsOf(sampleGuests(WEDDING));

    expect(haventLine(counts)).toBe('25 haven’t replied (21 guests and 4 companions).');
    expect(haventLine({ ...counts, havent: 2, haventGuests: 1, haventCompanions: 1 })).toBe(
      '2 haven’t replied (1 guest and 1 companion).',
    );
    expect(haventLine({ ...counts, havent: 1, haventGuests: 1, haventCompanions: 0 })).toBe(
      '1 hasn’t replied.',
    );
  });

  it('says when replies close in one whole sentence per case', () => {
    expect(closeLine('2026-11-04', '2026-11-04')).toBe('Replies close today.');
    expect(closeLine('2026-11-04', '2026-11-03')).toBe('Replies close tomorrow, Wed, Nov 4.');
    expect(closeLine('2026-11-04', '2026-11-01')).toBe('Replies close on Wed, Nov 4.');
    expect(closeLine('2026-11-04', '2026-11-05')).toBe('Replies closed on Wed, Nov 4.');
  });

  it('says Everyone has replied at 0, never 0 haven’t replied, and keeps the close line', () => {
    const wedding = sampleEvent(WEDDING);

    if (wedding == null) throw new Error('wedding');
    const start = guestsStart('everyoneReplied', new URLSearchParams());
    const card = guestsCardOf(wedding, start.list, 'live', start.clock, true);

    expect(card).toMatchObject({
      line: 'Everyone has replied. Replies close tomorrow, Wed, Nov 4.',
      step: null,
    });
  });

  it('opens each close case on the live card', () => {
    const wedding = sampleEvent(WEDDING);

    if (wedding == null) throw new Error('wedding');
    const lineOf = (
      state: 'closesToday' | 'closesLater' | 'repliesClosedLive' | 'noCompanionsWaiting',
    ) => {
      const start = guestsStart(state, new URLSearchParams());

      return guestsCardOf(wedding, start.list, start.card, start.clock, true).line;
    };

    expect(lineOf('closesToday')).toBe(
      '25 haven’t replied (21 guests and 4 companions). Replies close today.',
    );
    expect(lineOf('closesLater')).toBe(
      '25 haven’t replied (21 guests and 4 companions). Replies close on Wed, Nov 4.',
    );
    expect(lineOf('repliesClosedLive')).toBe(
      '25 haven’t replied (21 guests and 4 companions). Replies closed on Wed, Nov 4.',
    );
    expect(lineOf('noCompanionsWaiting')).toBe(
      '21 haven’t replied. Replies close tomorrow, Wed, Nov 4.',
    );
  });
});

describe('the view in the address (sc-3772)', () => {
  it('knows what each state opens on before the address says otherwise', () => {
    expect(viewBase('filtered')).toEqual({ choice: 'noReply', q: '', since: null });
    expect(viewBase('search')).toEqual({ choice: 'all', q: 'okon', since: null });
    expect(viewBase(null)).toEqual({ choice: 'all', q: '', since: null });
    expect(viewBase('changed')).toEqual({ choice: 'changed', q: '', since: null });
  });
});

describe('Changed since you looked (sc-4331)', () => {
  const clock = new Date('2026-11-03T09:41:00Z');

  it('lists the bell item’s guests newest first, the answer and when', () => {
    const { view, shown } = changedView(sampleGuests(WEDDING), changesSince(null), '', clock);
    const lines =
      view.kind === 'rows' ? view.rows.map((row) => `${row.person.name}: ${row.line}`) : [];

    expect(shown).toBe(5);
    expect(lines).toEqual([
      'Lucía Ortega: Not sure yet · Changed at 09:31',
      'Inês Duarte: Coming · Replied at 08:40',
      'Amaka Eze: Coming · Replied at 07:52',
      'Camille Dubois: Not coming · Replied Nov 2',
      'Alhaji Musa Bello: Coming · Replied Nov 2',
    ]);
  });

  it('counts only what changed after the last look, and a search narrows it', () => {
    expect(changesSince('2026-11-03T08:00:00Z').map((one) => one.id)).toEqual(['lucia', 'ines']);
    expect(changesSince(clock.toISOString())).toEqual([]);
    expect(changedView(sampleGuests(WEDDING), changesSince(null), 'eze', clock).shown).toBe(1);
  });

  it('shows the bell’s label for a change that is not a reply', () => {
    const { view } = changedView(
      sampleGuests(WEDDING),
      [{ id: 'kwame', kind: 'needs', at: '2026-11-02T10:00:00Z' }],
      '',
      clock,
    );

    expect(view.kind === 'rows' && view.rows[0]?.line).toBe(
      'Updated dietary needs · Changed Nov 2',
    );
  });
});

describe('Record a reply starts from the companions as they are (sc-3787)', () => {
  it('ticks a place nobody has chosen for, and leaves one recorded as not coming unticked', () => {
    const emeka = sampleGuests(WEDDING).find((one) => one.id === 'emeka');
    if (emeka == null) throw new Error('emeka');
    const [adanna] = emeka.companions;

    expect(startTicks(emeka)).toEqual(new Set([adanna?.id]));
    const after = recordReply([emeka], 'emeka', 'coming', 'By phone', NONE, '2026-11-03')[0];
    if (after == null) throw new Error('after');
    expect(startTicks(after)).toEqual(new Set());
    const notComing = recordReply([after], 'emeka', 'notComing', 'By phone', NONE, '2026-11-03')[0];
    if (notComing == null) throw new Error('notComing');
    expect(startTicks(notComing)).toEqual(new Set());
  });

  it('lists a recorded reply as any other: the word and the day, never who recorded it', () => {
    const list = sampleGuests(WEDDING);
    const after = recordReply(list, 'emeka', 'coming', 'By phone', NONE, '2026-11-03');
    const { view } = viewOf(after, 'all', 'emeka', NONE, replyByOf(WEDDING));

    if (view.kind !== 'rows') throw new Error('rows');
    const row = view.rows.find((one) => one.person.name === 'Dr Emeka Nwosu');
    expect(row?.line).toMatch(/^Coming · replied Nov 3/u);
    expect(row?.line).not.toContain('recorded');
  });

  it('keeps a Held companion at their last choice (sc-3779)', () => {
    const emeka = sampleGuests(WEDDING).find((one) => one.id === 'emeka');
    if (emeka == null) throw new Error('emeka');
    const [adanna] = emeka.companions;
    if (adanna == null) throw new Error('adanna');
    const all = new Set([adanna.id]);

    const after = recordReply([emeka], 'emeka', 'coming', 'By phone', NONE, '2026-11-03');
    const held = recordReply(after, 'emeka', 'notSure', 'By phone', all, '2026-11-03')[0];
    if (held == null) throw new Error('held');
    expect(held.companions[0]?.reply).toBe('held');
    expect(startTicks(held)).toEqual(new Set());
    const back = recordReply([held], 'emeka', 'coming', 'By phone', all, '2026-11-03')[0];
    if (back == null) throw new Error('back');
    expect(startTicks(back)).toEqual(all);
  });
});

describe('a split family (sc-3773, Decided 8 Nov)', () => {
  it('shows each group exactly the people it counts after a recorded reply', () => {
    const list = recordReply(
      sampleGuests(WEDDING),
      'emeka',
      'coming',
      'By phone',
      NONE,
      '2026-11-03',
    );
    const all = new Set(['coming', 'notSure', 'noReply', 'notComing', 'notYet'] as const);
    const { view } = viewOf(list, 'all', '', all, replyByOf(WEDDING));

    if (view.kind !== 'groups') throw new Error('groups');
    for (const group of view.groups)
      expect(group.rows.filter((row) => row.person.reply !== 'held')).toHaveLength(group.count);
    const notComing = view.groups.find((group) => group.reply === 'notComing');

    expect(notComing?.rows.find((row) => row.person.name === 'Adanna Nwosu')).toMatchObject({
      indent: false,
      line: 'Guest of Dr Emeka Nwosu',
    });
  });
});

describe('the card (spec §4)', () => {
  const wedding = sampleEvent(WEDDING);

  it('says how the room stands and why it matters now', () => {
    if (wedding == null) throw new Error('wedding');
    const card = guestsCardOf(wedding, sampleGuests(WEDDING), 'live', CLOCKS.rest, true);

    expect(card).toMatchObject({
      says: '96 coming of 142 invited',
      line: '25 haven’t replied (21 guests and 4 companions). Replies close tomorrow, Wed, Nov 4.',
      step: 'write',
    });
    expect(guestsCardOf(wedding, [], 'live', CLOCKS.rest, true)).toMatchObject({
      says: 'No guests yet',
      step: 'add',
    });
    expect(
      guestsCardOf(wedding, sampleGuests(WEDDING), 'live', CLOCKS.rest, false).step,
    ).toBeNull();
  });

  it('sends a Draft whose end has passed to its dates, not to Make live (sc-3772)', () => {
    const draft = sampleEvent(DRAFT);
    const passed = sampleEvent(DRAFT_PAST);
    if (draft == null || passed == null) throw new Error('drafts');
    const list = sampleGuests(DRAFT);

    expect(guestsCardOf(draft, list, 'live', CLOCKS.rest, true)).toMatchObject({
      line: 'Guests can’t be invited until this event is live.',
      step: 'makeLive',
    });
    expect(guestsCardOf(passed, list, 'live', CLOCKS.rest, true)).toMatchObject({
      tags: [{ kind: 'draft', word: 'Draft' }],
      says: '12 on the list',
      line: 'This event’s end has passed, so it cannot be made live. Change its dates first.',
      step: 'changeDates',
    });
    expect(guestsCardOf(passed, list, 'live', CLOCKS.rest, false).step).toBeNull();
  });

  it('offers Add guest on an empty Draft, Make live beside it only for events.manage (sc-50409)', () => {
    const draft = sampleEvent(DRAFT);
    const passed = sampleEvent(DRAFT_PAST);
    if (draft == null || passed == null) throw new Error('drafts');

    expect(guestsCardOf(draft, [], 'live', CLOCKS.rest, true)).toMatchObject({
      tags: [{ kind: 'draft', word: 'Draft' }],
      says: 'No guests yet',
      line: 'Guests can’t be invited until this event is live.',
      step: 'add',
      also: 'makeLive',
    });
    expect(guestsCardOf(passed, [], 'live', CLOCKS.rest, true)).toMatchObject({
      step: 'add',
      also: 'changeDates',
    });
    expect(guestsCardOf(draft, [], 'live', CLOCKS.rest, true, false)).toMatchObject({
      step: 'add',
      also: null,
    });
    expect(guestsCardOf(draft, [], 'live', CLOCKS.rest, false, true)).toMatchObject({
      says: 'No guests yet',
      step: 'makeLive',
      also: null,
    });
    expect(guestsCardOf(draft, [], 'live', CLOCKS.rest, false, false).step).toBeNull();
  });

  it('says No guests yet on an empty Paused or Finished card, no step (pm, 15 Nov)', () => {
    const wedding = sampleEvent(WEDDING);
    if (wedding == null) throw new Error('wedding');
    const paused = { ...wedding, status: 'paused' as const };

    expect(guestsCardOf(paused, [], 'live', CLOCKS.rest, true)).toMatchObject({
      tags: [{ kind: 'paused', word: 'Paused' }],
      says: 'No guests yet',
      line: 'Guests can’t be invited while this event is paused.',
      step: null,
    });
    expect(guestsCardOf(wedding, [], 'live', CLOCKS.finished, true)).toMatchObject({
      tags: [{ kind: null, word: 'Finished' }],
      says: 'No guests yet',
      line: 'This event has finished, so guests can’t be invited.',
      step: null,
    });
  });

  it('counts a recorded reply straight away (sc-3787)', () => {
    const list = recordReply(
      sampleGuests(WEDDING),
      'emeka',
      'coming',
      'By phone',
      new Set(['emeka-c1']),
      '2026-11-03',
    );

    expect(countsOf(list)).toMatchObject({ coming: 98, noReply: 20, held: 5, havent: 23 });
  });

  it('counts a guest marked as invited as owing a reply (sc-3788)', () => {
    const list = markInvited(sampleGuests(WEDDING), 'bisi', 'WhatsApp', '2026-11-03');

    expect(countsOf(list)).toMatchObject({ invited: 143, noReply: 22, notYet: 13 });
  });
});

describe('invited is a fact with a date and a way (sc-3788)', () => {
  const list = sampleGuests(WEDDING);
  const find = (id: string) => {
    const one = list.find((each) => each.id === id);

    if (one == null) throw new Error(id);

    return one;
  };

  it('reads the Invitation’s one line: by hand, by Soirely’s message, or from their reply', () => {
    expect(invitationLine(find('emeka'))).toBe('Invited by Folake Adeyemi, WhatsApp, Oct 9');
    expect(invitationLine(find('marta'))).toBe('Invited by Soirely’s message, Oct 12');
    expect(invitationLine(find('ngozi'))).toBe('Invited when they replied, Oct 2');
    expect(invitationLine(find('bisi'))).toBeNull();
  });

  it('undoes only a mark made by hand, before they reply', () => {
    expect(handMarked(find('emeka'))).toBe(true);
    expect(handMarked(find('marta'))).toBe(false);
    expect(handMarked(find('ngozi'))).toBe(false);
    expect(handMarked(find('tomas'))).toBe(false);
  });

  it('takes the guest and their companion back to Not yet invited, and out of the counts', () => {
    const counts = countsOf(markNotInvited(list, 'emeka'));

    expect(counts).toMatchObject({ invited: 140, noReply: 20, notYet: 16, havent: 23 });
  });

  it('allows the mark only while the event is live or happening now', () => {
    const wedding = sampleEvent(WEDDING);
    const party = sampleEvent(PARTY);
    const draft = sampleEvent(DRAFT);

    if (wedding == null || party == null || draft == null) throw new Error('samples');
    expect(invitesOn(wedding, CLOCKS.rest)).toBe(true);
    expect(invitesOn(wedding, CLOCKS.now)).toBe(true);
    expect(invitesOn(wedding, CLOCKS.finished)).toBe(false);
    expect(invitesOn(party, CLOCKS.rest)).toBe(false);
    expect(invitesOn(draft, CLOCKS.rest)).toBe(false);
    expect(guestsCardOf(wedding, list, 'live', CLOCKS.finished, true)).toMatchObject({
      tags: [{ kind: null, word: 'Finished' }],
      line: 'This event has finished, so guests can’t be invited.',
      step: null,
    });
  });
});

describe('refused before sending (sc-1468)', () => {
  it('says what is wrong with each field, in main’s words', () => {
    expect(
      linesOf({ ...valuesOf(null), name: ' ', email: 'kwame.mensah@outlook', number: '7700 90' }),
    ).toEqual({
      name: 'Enter their full name.',
      email: 'That does not look like an email address. Check it has an @ and a domain.',
      number: 'That number looks too short for United Kingdom. Check it and try again.',
    });
    expect(linesOf({ ...valuesOf(null), name: 'Bimpe Adeyemi' })).toEqual({});
  });
});

describe('places for companions, the host’s side (sc-3779)', () => {
  const rows = (names: readonly string[]) =>
    names.map((name, at) => ({ id: name === '' ? null : `c${at}`, name }));

  it('adds unnamed places up to ten, never more', () => {
    expect(placesTo(rows(['Marc Laurent']), 3)).toEqual({
      companions: [...rows(['Marc Laurent']), { id: null, name: '' }, { id: null, name: '' }],
    });
    expect(placesTo([], 14)).toMatchObject({ companions: { length: 10 } });
  });

  it('holds an arrived place like a named one, named or not, with its own words (sc-1454)', () => {
    const saved = (names: readonly string[]) => names.map((name, at) => ({ id: `c${at}`, name }));
    const came = (id: string | null) => id === 'c0';

    expect(placesTo(saved(['', '', '']), 1, came)).toEqual({ companions: saved(['']) });
    expect(placesTo(saved(['', 'Hauwa Bello', '']), 1, came)).toEqual({
      refused: 2,
      arrived: true,
    });
    expect(placesTo(saved(['', 'Hauwa Bello']), 1, came)).toEqual({ refused: 2, arrived: true });
    expect(placesTo(saved(['', 'Hauwa Bello']), 2, came)).toEqual({
      companions: saved(['', 'Hauwa Bello']),
    });
    expect(GW.placesRefusedArrived('Alhaji Musa Bello', 2)).toBe(
      'Alhaji Musa Bello already has 2 named or arrived. Arrived companions stay on the list.',
    );
  });

  it('takes unnamed places only, from the end, and refuses once every place left is named', () => {
    expect(placesTo(rows(['', 'Hauwa Bello', '']), 2)).toEqual({
      companions: rows(['', 'Hauwa Bello']),
    });
    expect(placesTo(rows(['', 'Hauwa Bello', '']), 1)).toEqual({
      companions: [{ id: 'c1', name: 'Hauwa Bello' }],
    });
    expect(placesTo(rows(['Marc Laurent']), 0)).toEqual({ refused: 1, arrived: false });
    expect(GW.placesRefused('Sophie Laurent', 1)).toBe(
      'Sophie Laurent already has 1 named. Remove some first.',
    );
  });

  it('counts the places named, and clears Named by the guest once the host edits that name', () => {
    const list = sampleGuests(WEDDING);
    const sophie = list.find((one) => one.id === 'sophie');

    if (sophie == null) throw new Error('sophie');
    expect(namedOf(sophie)).toBe(1);
    expect(sophie.companions[0]?.namedBy).toBe('guest');

    const kept = saveGuest(list, 'sophie', { ...valuesOf(sophie), email: 'sophie@orange.fr' }, DAY);
    const renamed = saveGuest(
      list,
      'sophie',
      {
        ...valuesOf(sophie),
        companions: [{ id: 'sophie-c1', name: 'Marc-Antoine Laurent' }],
      },
      DAY,
    );

    expect(kept.find((one) => one.id === 'sophie')?.companions[0]?.namedBy).toBe('guest');
    expect(renamed.find((one) => one.id === 'sophie')?.companions[0]).not.toHaveProperty('namedBy');
  });
});

describe('a companion with a seat and a meal (sc-3773)', () => {
  const list = sampleGuests(WEDDING);
  const ines = list.find((one) => one.id === 'ines');
  const musa = list.find((one) => one.id === 'musa');

  it('says what removing them takes, in the AC’s words', () => {
    if (ines == null || musa == null)
      throw new Error('the sample has Inês Duarte and Alhaji Musa Bello');
    const seat = seatedOf(ines, 'ines-c1');

    expect(seat).toEqual({ table: 'Table 4', meal: true });
    expect(GW.seatedLine('Rui Duarte', 'Table 4', true)).toBe(
      'Rui Duarte has a seat at Table 4 and a meal chosen. Removing this companion frees the seat and drops the meal.',
    );
    expect(seatedOf(musa, 'musa-c1')).toBeNull();
    expect(seatedOf(ines, null)).toBeNull();
  });

  it('keeps the seat on a companion who stays when the guest is saved', () => {
    const saved = saveGuest(
      list,
      'ines',
      { ...valuesOf(ines ?? null), email: 'ines@sapo.pt' },
      DAY,
    );

    expect(saved.find((one) => one.id === 'ines')?.companions[0]).toMatchObject({
      name: 'Rui Duarte',
      table: 'Table 4',
      meal: true,
    });
  });

  it('keeps the guest as the last to change needs when a host saves without changing them (sc-3778)', () => {
    const saved = saveGuest(
      list,
      'ines',
      { ...valuesOf(ines ?? null), email: 'ines@sapo.pt' },
      DAY,
    );
    const after = saved.find((one) => one.id === 'ines');

    expect(after?.needs.changed).toEqual({ by: 'guest', on: '2026-10-13' });
    expect(after?.companions[0]?.needs?.changed).toEqual({ by: 'guest', on: '2026-10-13' });
  });
});

describe('every state (spec §15)', () => {
  it('opens each one on the sample, with no time on a 12-hour clock', () => {
    for (const { key } of GUESTS_STATES) {
      const start = guestsStart(key, new URLSearchParams());

      expect(start.event).toMatch(/^evt-/u);
      expect(JSON.stringify(start)).not.toMatch(/\b(AM|PM)\b/u);
    }
  });
});

describe('a companion field (sc-43267)', () => {
  it('ends a placeholder too long for the field in an ellipsis, on one line', () => {
    expect(readFileSync(join(import.meta.dirname, 'guests.css'), 'utf8')).toMatch(
      /\.desk \.gs-companion \.desk-box input \{\s*overflow: hidden;\s*text-overflow: ellipsis;\s*white-space: nowrap;\s*\}/u,
    );
  });
});

describe('a reply from a guest nobody invited yet (sc-52829)', () => {
  it('invites them when it is recorded, counts them straight away, and offers no undo', () => {
    const before = sampleGuests(WEDDING);
    const list = recordReply(before, 'bisi', 'coming', 'By phone', NONE, '2026-11-03');
    const bisi = list.find((one) => one.id === 'bisi');

    if (bisi == null) throw new Error('bisi');
    expect(invitationLine(bisi)).toBe(GW.invitedWhenReplied('Nov 3'));
    expect(handMarked(bisi)).toBe(false);
    expect(countsOf(list).invited).toBe(countsOf(before).invited + 1);
    expect(countsOf(list).coming).toBe(countsOf(before).coming + 1);
    expect(countsOf(list).notYet).toBe(countsOf(before).notYet - 1);
  });
});

describe('where a reply came from (sc-1291)', () => {
  it('names the email answer link a reply was confirmed from, and nothing for the page itself', () => {
    const { list } = guestsStart('replyFromLink', new URLSearchParams());
    const line = (id: string) => {
      const one = list.find((guest) => guest.id === id);
      if (one == null) throw new Error(id);

      return replyLine(one, '2026-11-04');
    };

    expect(line('sophie')).toBe('Coming · replied Oct 12 · from the email link');
    expect(line('camille')).toBe('Not coming · replied Oct 20');
    expect(line('kwame')).toBe('Coming · replied Oct 2');
  });

  it('names the WhatsApp button and the WhatsApp link (sc-46343)', () => {
    const { list, pane } = guestsStart('replyFromWhatsApp', new URLSearchParams());
    const line = (id: string) => {
      const one = list.find((guest) => guest.id === id);
      if (one == null) throw new Error(id);

      return replyLine(one, '2026-11-04');
    };

    expect(line('kwame')).toBe('Not coming · replied Nov 3 · from the WhatsApp button');
    expect(line('sophie')).toBe('Coming · replied Oct 12 · from the WhatsApp link');
    expect(line('camille')).toBe('Not coming · replied Oct 20');
    expect(pane.kind === 'guest' ? [pane.id, pane.conversation?.messages] : null).toEqual([
      'kwame',
      2,
    ]);
  });

  it.each([
    [
      'replyFromReminderButton',
      'kwame',
      'Not coming · replied Nov 3 · from the WhatsApp reminder button',
    ],
    [
      'replyFromReminderLink',
      'sophie',
      'Coming · replied Oct 12 · from the WhatsApp reminder link',
    ],
    [
      'replyFromReminderButtonEs',
      'kwame',
      'No viene · respondió el 3 nov · desde el botón del recordatorio de WhatsApp',
    ],
    [
      'replyFromReminderLinkEs',
      'sophie',
      'Viene · respondió el 12 oct · desde el enlace del recordatorio de WhatsApp',
    ],
  ] as const)('%s opens %s on the WhatsApp reminder’s source (sc-187551)', (state, id, said) => {
    const { list, pane } = guestsStart(state, new URLSearchParams());
    const one = list.find((guest) => guest.id === id);
    if (one == null) throw new Error(id);

    expect(replyLine(one, '2026-11-04')).toBe(said);
    expect(pane.kind === 'guest' ? pane.id : null).toBe(id);
  });
});
