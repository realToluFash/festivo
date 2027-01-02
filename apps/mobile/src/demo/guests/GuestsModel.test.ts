import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { TO_FIGURES } from '../messages/MessagesSample.ts';
import { CEILING } from '../limitReached/limitRules.ts';
import { SAMPLE_GUESTS } from '../events/GuestCounts.ts';
import { NO_NEEDS } from './GuestNeeds.ts';
import {
  changesSince,
  lastLooked,
  markLooked,
  repliesUnread,
  seedLook,
  takeLook,
} from './ChangedSince.ts';
import {
  changedRows,
  chooseChanged,
  notCopiedLine,
  filterWord,
  DOOR_STATES,
  countAfter,
  addedGuest,
  GROUPS,
  GUESTS_ON,
  guestsOpening,
  FILTERS,
  GUESTS_STATES,
  areaStart,
  ASK_OWNER_STATES,
  CEILING_STATES,
  pastedPlanOf,
  pickedCount,
  cardWords,
  companionsAfterEdit,
  companionNeedsChanged,
  companionsChanged,
  namedBlanks,
  placeholderOf,
  removeNameOf,
  unnamedCompanion,
  countsFrom,
  countsOf,
  doorMatches,
  doorPeople,
  doorShown,
  emailCheck,
  eventOf,
  filterCount,
  filtersFor,
  groupRows,
  guestOf,
  guestPageShows,
  guestsAt,
  handMarked,
  invitationWords,
  isIn,
  markedInvited,
  markedNotInvited,
  OVER_LIMIT_STATES,
  RAISED_STATES,
  PLAN_STATES,
  nameProblem,
  phoneCheck,
  planRoom,
  recorded,
  startTicks,
  replyLine,
  reviewProblems,
  rowProblems,
  roleOf,
  rowsOf,
  sameNameAs,
  START_COUNTRY,
  addHoldsChange,
} from './GuestsModel.ts';
import {
  CLOCKS,
  DRAFT_GUESTS,
  GUESTS,
  GUEST_LANGUAGES,
  ORGANISATION_LANGUAGE,
  PAUSED_GUESTS,
  PLAN_CEILING,
  PLAN_RAISED,
  PLAN_SAMPLES,
  REPLY_BY,
  WALK_IN,
  languageName,
  replyByOf,
} from './GuestsSample.ts';
import { W, say } from './GuestsWords.ts';
import { WORKED, pastedRows } from './PasteList.ts';
import { SCAN_STATES, isRefused, scanStateOf } from './ScanModel.ts';
import { liftLine, lifterOf } from '../limitReached/planLift.ts';

const EN = 'en-US';
const byKey = (key: string) => {
  const g = GUESTS.find((one) => one.key === key);
  if (g == null) throw new Error(key);
  return g;
};

describe('the states, as guests-a-spec §15 names them', () => {
  it('names each once, the door apart', () => {
    expect(new Set(GUESTS_STATES).size).toBe(GUESTS_STATES.length);
    expect(
      GUESTS_STATES.filter((state) => (DOOR_STATES as readonly string[]).includes(state)),
    ).toEqual([]);
    expect(GUESTS_STATES).toHaveLength(306);
    expect(DOOR_STATES).toHaveLength(19);
  });

  it('refuses the event at Check-in in the scanner’s own three states (sc-202680)', () => {
    const refused = (states: readonly string[]) =>
      states.filter((state) => isRefused(scanStateOf(state)));
    expect(refused(DOOR_STATES)).toEqual(['accessEnded', 'accessEndedOther', 'accessEndedMember']);
    expect(refused(DOOR_STATES)).toEqual(refused(SCAN_STATES));
  });

  it('opens each guest state on the guest the boards draw', () => {
    expect(guestOf('guest')).toBe('emeka');
    expect(guestOf('guestComing')).toBe('kwame');
    expect(guestOf('notYetInvited')).toBe('bisi');
    expect(guestOf('recordReplace')).toBe('ngozi');
    expect(guestOf('editMax')).toBe('musa');
    expect(guestOf('editSeated')).toBe('ines');
    expect(guestOf('editCompanionArrived')).toBe('ines');
    expect(guestOf('edit412')).toBe('kwame');
    expect(guestOf('inUse')).toBeNull();
  });

  it('shows a guest no longer there over the guest it opened on (sc-31780)', () => {
    const start = areaStart('notFound');
    expect(start.open).toBe('emeka');
    expect(guestPageShows(start.guestPhase, true)).toBe('notFound');
    expect(guestPageShows(areaStart('guestLoading').guestPhase, true)).toBe('loading');
    expect(guestPageShows(areaStart('guest').guestPhase, true)).toBe('guest');
    expect(guestPageShows('ok', false)).toBe('loading');
  });

  it('starts each group with its screen open', () => {
    expect(areaStart('edit412').overlay).toBe('edit');
    expect(areaStart('recordComing').overlay).toBe('record');
    expect(areaStart('addOffline').overlay).toBe('add');
    expect(areaStart('addDiscard').overlay).toBe('add');
    expect(areaStart('picker').overlay).toBe('picker');
    expect(areaStart('androidPick').overlay).toBe('android');
    expect(areaStart('androidNone').overlay).toBe('android');
    expect(areaStart('editSeated').overlay).toBe('edit');
    expect(areaStart('ownerAsked').overlay).toBe('review');
    expect(areaStart('over250').overlay).toBe('review');
    expect(areaStart('replaceAsk').overlay).toBe('replace');
    expect(areaStart('markRefused').overlay).toBe('mark');
    expect(areaStart('filterNone')).toMatchObject({ filter: 'held', typed: 'marta' });
    expect(areaStart('contactsAdded')).toMatchObject({ added: 23, toast: 'manyAdded' });
  });

  it('opens sc-55558’s link states on their guest, event and start', () => {
    expect(guestOf('flagged')).toBe('emeka');
    expect(guestOf('flaggedViewer')).toBe('emeka');
    expect(roleOf('flaggedViewer')).toBe('viewer');
    expect(guestOf('copyFailed')).toBe('bisi');
    expect(guestOf('draftLink')).toBe('funke');
    expect(eventOf('draftLink')).toBe('evt-draft-4');
    expect(guestsAt('draftLink')).toEqual(DRAFT_GUESTS);
    expect(guestOf('pausedLink')).toBe('daniel');
    expect(eventOf('pausedLink')).toBe('evt-party-2');
    expect(guestsAt('pausedLink')).toEqual(PAUSED_GUESTS);
    expect(areaStart('flagged')).toMatchObject({ flagged: ['emeka'], overlay: null });
    expect(areaStart('flaggedReplaceAsk')).toMatchObject({
      flagged: ['emeka'],
      overlay: 'replace',
      focus: 'flagReplace',
    });
    expect(areaStart('flaggedReplaced')).toMatchObject({
      flagged: [],
      replaced: { day: '2026-11-03', notice: 'unsent' },
      focus: 'replace',
    });
    expect(areaStart('flaggedNotReplaced')).toMatchObject({
      flagged: ['emeka'],
      notReplaced: 'notice',
    });
    expect(areaStart('copyFailed')).toMatchObject({ copyFailed: true, focus: 'copy' });
    expect(areaStart('copyFailedPt')).toMatchObject({ copyFailed: true, focus: 'copy' });
    expect(guestOf('copyFailedPt')).toBe('bisi');
    expect(areaStart('notYetInvited')).toMatchObject({ flagged: [], copyFailed: false });
  });

  it('words the notice with the guest’s full name, twice', () => {
    expect(say.flaggedLine('Dr Emeka Nwosu')).toBe(
      'Someone who opened Dr Emeka Nwosu’s link told us it was not meant for them. The reply is unchanged. Replace the link so the old one stops working, then send Dr Emeka Nwosu the new one.',
    );
    expect(notCopiedLine('copyFailed')).toBe(
      'Not copied. The link is not on your clipboard. Try again.',
    );
    expect(notCopiedLine('copyFailedPt')).toBe(
      'Não foi possível copiar. A ligação não está na área de transferência. Tente novamente.',
    );
  });

  it('reads as door staff or Can view only where the spec says', () => {
    expect(roleOf('staffBefore')).toBe('staff');
    expect(roleOf('staffDoorOpen')).toBe('staff');
    expect(roleOf('guestViewer')).toBe('viewer');
    expect(roleOf('repliesClosedViewer')).toBe('viewer');
    expect(guestOf('repliesClosedViewer')).toBe('emeka');
    expect(roleOf('pausedClosedViewer')).toBe('viewer');
    expect(guestOf('pausedClosedViewer')).toBe('ayo');
    expect(roleOf('inUse')).toBe('owner');
  });

  it('opens a Draft, a Paused event and the plan limit on their own events', () => {
    expect(eventOf('draft')).toBe('evt-draft-4');
    expect(eventOf('paused')).toBe('evt-party-2');
    expect(eventOf('overLimit')).toBe('evt-ireti-2');
    expect(eventOf('overLimitAsk')).toBe('evt-ireti-2');
    expect(eventOf('ownerAsked')).toBe('evt-ireti-2');
    expect(eventOf('inUse')).toBe('evt-wed-4');
  });
});

describe('the guest’s Language (sc-3790)', () => {
  it('opens each language state on the guest the boards draw, the form where it is one', () => {
    expect(guestOf('languageNotSet')).toBe('kwame');
    expect(guestOf('languageSet')).toBe('sophie');
    expect(guestOf('languageGuestChose')).toBe('ines');
    expect(guestOf('languageEdit')).toBe('ines');
    expect(areaStart('languageEdit').overlay).toBe('edit');
    expect(areaStart('languageAdd').overlay).toBe('add');
    expect(areaStart('languageSet').overlay).toBeNull();
  });

  it('keeps the Language chosen on Add guest on the guest it adds', () => {
    const added = addedGuest('added-1', {
      name: ' Lucas Moreau ',
      email: 'lucas.moreau@orange.fr',
      phone: null,
      language: 'fr',
      companions: ['', 'Chloé Moreau'],
    });

    expect(added).toMatchObject({ name: 'Lucas Moreau', kind: 'notyet', language: 'fr' });
    expect(added.companions).toEqual([
      { name: 'Guest of Lucas Moreau', kind: 'notyet' },
      { name: 'Chloé Moreau', kind: 'notyet' },
    ]);
  });

  it('keeps a blank place before a named one on Add guest, each where its placeholder stood', () => {
    const typed = ['', ' Bo ', ' ', ''];
    const added = addedGuest('added-2', {
      name: 'Ada',
      email: '',
      phone: null,
      language: null,
      companions: typed,
    });

    expect(added.companions.map((c) => c.name)).toEqual([
      'Guest of Ada',
      'Bo',
      'Guest of Ada · 2',
      'Guest of Ada · 3',
    ]);
    expect(added.companions.map((c) => c.name)).toEqual(
      typed.map((c, at) => c.trim() || placeholderOf(typed, 'Ada', at)),
    );
  });

  it('holds the host’s Language and the guest’s own choice on the sample', () => {
    const at = (key: string) => GUESTS.find((g) => g.key === key);

    expect(at('kwame')?.language ?? null).toBeNull();
    expect(at('sophie')?.language).toBe('fr');
    expect(at('ines')).toMatchObject({ language: 'es', chose: 'pt' });
  });

  it('names the four languages in their own names, and says what Not set falls back to', () => {
    expect(GUEST_LANGUAGES.map((one) => one.name)).toEqual([
      'English',
      'Español',
      'Français',
      'Português',
    ]);
    expect(say.notSetLine(languageName(ORGANISATION_LANGUAGE) ?? '')).toBe(
      'Not set · their browser’s language, or English when Soirely does not offer it',
    );
    expect(say.theyChose(languageName('pt') ?? '')).toBe(
      'They chose Português on their page, and that wins.',
    );
  });
});

describe('the counts (sc-99), as Messaging B and Events count the wedding', () => {
  const counts = countsOf(GUESTS);

  it('adds the five replies up to Invited, and Not yet invited to All', () => {
    expect(counts).toMatchObject({
      list: 156,
      invited: 142,
      coming: 96,
      maybe: 10,
      noreply: 21,
      held: 6,
      notcoming: 9,
      notyet: 14,
    });
    expect(counts.coming + counts.maybe + counts.noreply + counts.held + counts.notcoming).toBe(
      counts.invited,
    );
    expect(FILTERS.map((key) => filterCount(key, counts))).toEqual([
      156, 142, 96, 10, 21, 6, 9, 14,
    ]);
  });

  it('says 25 haven’t replied, as Messaging and Events do', () => {
    expect(counts.havent).toBe(25);
    expect(counts.havent).toBe(TO_FIGURES.notReplied.count);
    expect(SAMPLE_GUESTS['evt-wed-4']).toEqual({ invited: 142, coming: 96, replied: 117 });
  });

  it('moves the counts when a reply is recorded, the companion with it', () => {
    const after = GUESTS.map((g) =>
      g.key === 'emeka' ? recorded(g, 'coming', 'By phone', [true], '2026-11-03') : g,
    );
    expect(countsOf(after)).toMatchObject({
      invited: 142,
      coming: 98,
      noreply: 20,
      held: 5,
      havent: 23,
    });
  });

  it('lists a recorded reply as any other: the word and the day, never who recorded it', () => {
    const after = GUESTS.map((g) =>
      g.key === 'emeka' ? recorded(g, 'coming', 'By phone', [true], '2026-11-03') : g,
    );
    const row = rowsOf(after, 'all', '', EN, REPLY_BY).find((r) => r.name === 'Dr Emeka Nwosu');
    expect(row?.line).toMatch(/^Coming · replied Nov 3 · /);
    expect(row?.line).not.toContain('recorded');
  });

  it('counts a guest marked as invited as No reply, and 23 from contacts as Not yet invited', () => {
    const after = GUESTS.map((g) =>
      g.key === 'bisi' ? markedInvited(g, 'WhatsApp', '2026-11-03') : g,
    );
    expect(countsOf(after)).toMatchObject({ list: 156, invited: 143, noreply: 22, notyet: 13 });
    expect(countsOf(GUESTS, 23)).toMatchObject({ list: 179, notyet: 37 });
  });
});

describe('invited is a fact with a date and a way (sc-3788)', () => {
  it('reads the Invitation’s one line: by hand, by Soirely’s message, or from their reply', () => {
    expect(invitationWords(byKey('emeka'), EN)).toBe('Invited by Folake Adeyemi, WhatsApp, Oct 9');
    expect(invitationWords(byKey('marta'), EN)).toBe('Invited by Soirely’s message, Oct 12');
    expect(invitationWords(byKey('ngozi'), EN)).toBe('Invited when they replied, Oct 2');
    expect(invitationWords(byKey('bisi'), EN)).toBeNull();
  });

  it('words the way in the line as the web does: lower case, WhatsApp as it is', () => {
    expect(invitationWords(byKey('seun'), EN)).toBe('Invited by Ana Souza, text message, Oct 10');
    expect(invitationWords(markedInvited(byKey('bisi'), 'Other', '2026-11-03'), EN)).toMatch(
      /^Invited by .+, another way, Nov 3$/u,
    );
  });

  it('undoes only a mark made by hand, before they reply', () => {
    expect(handMarked(byKey('emeka'))).toBe(true);
    expect(handMarked(byKey('marta'))).toBe(false);
    expect(handMarked(byKey('ngozi'))).toBe(false);
    expect(handMarked(byKey('nadia'))).toBe(false);
  });

  it('takes the guest and their companion back to Not yet invited', () => {
    const after = GUESTS.map((g) => (g.key === 'emeka' ? markedNotInvited(g) : g));

    expect(countsOf(after)).toMatchObject({ invited: 140, noreply: 20, notyet: 16, havent: 23 });
    expect(guestsAt('unmarked').find((g) => g.key === 'emeka')?.kind).toBe('notyet');
    expect(guestsAt('unmarkRefused').find((g) => g.key === 'seun')).toMatchObject({
      kind: 'coming',
      when: '2026-11-03',
    });
  });

  it('opens each state on its guest, with what Mark as not invited said', () => {
    expect(guestOf('invitedByMessage')).toBe('marta');
    expect(guestOf('invitedWhenReplied')).toBe('ngozi');
    expect(areaStart('unmarked')).toMatchObject({ open: 'emeka', unmarked: 'done' });
    expect(areaStart('unmarkRefused')).toMatchObject({ open: 'seun', unmarked: 'refused' });
    expect(areaStart('unmarkNotSaved')).toMatchObject({ open: 'emeka', unmarked: 'notSaved' });
    expect(handMarked(guestsAt('unmarkNotSaved').find((g) => g.key === 'emeka')!)).toBe(true);
    expect(say.unmarkRefused('Oluwaseun Ajayi', 'Coming', 'Nov 3')).toBe(
      'Not changed. Oluwaseun Ajayi replied Coming on Nov 3, so they stay invited.',
    );
  });

  it('says on a Finished event’s card why nobody can be invited', () => {
    expect(cardWords('finished', 'owner', countsOf(GUESTS), false, EN, REPLY_BY)).toMatchObject({
      tags: [{ word: 'Finished', mark: 'finished' }],
      line: 'This event has finished, so guests can’t be invited.',
      step: null,
    });
  });
});

describe('an empty list on a Draft, a Paused or a Finished event (sc-46879)', () => {
  const none = countsFrom([]);

  it('opens each on an event of that phase, with nobody on the list', () => {
    expect(eventOf('emptyDraft')).toBe('evt-cena-4');
    expect(eventOf('emptyDraftViewer')).toBe('evt-cena-4');
    expect(eventOf('emptyPaused')).toBe('evt-party-2');
    expect(eventOf('emptyFinished')).toBe('evt-off');
    for (const state of ['emptyDraft', 'emptyPaused', 'emptyFinished'] as const) {
      expect(areaStart(state).empty).toBe(true);
      expect(guestsAt(state)).toEqual([]);
      expect(guestsOpening(state, eventOf(state), EN).counts.list).toBe(0);
    }
    expect(roleOf('emptyDraft')).toBe('owner');
    expect(roleOf('emptyDraftViewer')).toBe('viewer');
  });

  it('keeps No guests yet and Add guest, with the phase’s chip and line under the title', () => {
    expect(cardWords('emptyDraft', 'owner', none, true, EN, null)).toEqual({
      tags: [{ word: 'Draft', mark: 'draft' }],
      says: 'No guests yet',
      count: null,
      line: 'Guests can’t be invited until this event is live.',
      step: 'addGuest',
      also: 'makeLive',
    });
    expect(cardWords('emptyPaused', 'owner', none, true, EN, null)).toEqual({
      tags: [{ word: 'Paused', mark: 'paused' }],
      says: 'No guests yet',
      count: null,
      line: 'Guests can’t be invited while this event is paused.',
      step: 'addGuest',
    });
    expect(cardWords('emptyFinished', 'owner', none, true, EN, null)).toEqual({
      tags: [{ word: 'Finished', mark: 'finished' }],
      says: 'No guests yet',
      count: null,
      line: 'This event has finished, so guests can’t be invited.',
      step: 'addGuest',
    });
  });

  it('gives someone without events.manage the line alone: no Add guest, no Make live', () => {
    expect(cardWords('emptyDraftViewer', 'viewer', none, true, EN, null)).toEqual({
      tags: [{ word: 'Draft', mark: 'draft' }],
      says: 'No guests yet',
      count: null,
      line: 'Guests can’t be invited until this event is live.',
      step: null,
    });
  });

  it('leaves the first-time card on a Live event as it was', () => {
    expect(cardWords('first', 'owner', none, true, EN, null)).toEqual({
      tags: [],
      says: 'No guests yet',
      count: null,
      line: null,
      step: 'addGuest',
    });
  });
});

describe('a list that starts empty', () => {
  it('counts only who was added to it', () => {
    expect(countsFrom([])).toMatchObject({ list: 0, invited: 0, havent: 0 });
    expect(countsFrom([byKey('bisi')])).toMatchObject({ list: 1, notyet: 1, invited: 0 });
    expect(countsFrom([byKey('emeka')])).toMatchObject({
      invited: 2,
      noreply: 1,
      held: 1,
      havent: 2,
    });
  });
});

describe('the list: groups, the filter and search (sc-3772)', () => {
  it('words each row in the guest’s own words', () => {
    expect(replyLine(byKey('kwame'), EN, REPLY_BY)).toBe('Coming · replied Oct 2');
    expect(replyLine(byKey('lucia'), EN, REPLY_BY)).toBe(
      'Not sure yet · asked to decide by Wed, Nov 4',
    );
    expect(replyLine(byKey('emeka'), EN, REPLY_BY)).toBe(
      'No reply · invited by Folake Adeyemi, WhatsApp, Oct 9',
    );
    expect(replyLine(byKey('bisi'), EN, REPLY_BY)).toBe('Not yet invited');
    expect(replyLine(byKey('lucia'), 'en-GB', REPLY_BY)).toBe(
      'Not sure yet · asked to decide by Wed 4 Nov',
    );
  });

  it('words Not sure yet by the event’s own Reply by date, or by the day they replied when it has none (sc-3780)', () => {
    expect(replyByOf('evt-wed-4')).toBe(REPLY_BY);
    expect(replyByOf('evt-party-2')).toBeNull();
    const yemi = PAUSED_GUESTS.find((g) => g.key === 'yemi');
    if (yemi == null) throw new Error('yemi');
    expect(replyLine(yemi, EN, replyByOf('evt-party-2'))).toBe('Not sure yet · replied Oct 25');
    expect(rowsOf(PAUSED_GUESTS, 'maybe', '', EN, null).map((row) => row.line)).toEqual([
      'Not sure yet · replied Oct 25',
      'Not sure yet · replied Oct 27',
    ]);
  });

  it('puts a companion under their host, in the host’s group', () => {
    const coming = groupRows(GUESTS, 'coming', EN, REPLY_BY);
    expect(coming.map((row) => row.name)).toEqual([
      'Alhaji Musa Bello',
      'Guest of Alhaji Musa Bello',
      'Amaka Eze',
      'Inês Duarte',
      'Rui Duarte',
    ]);
    expect(coming[0]?.line).toBe('Coming · replied Oct 14 · Bride’s side · 1 companion');
    expect(groupRows(GUESTS, 'maybe', EN, REPLY_BY)[1]?.line).toBe(
      'Held · comes only if their host accepts · Bride’s side',
    );
  });

  it('filters No reply to the guests, each saying how they were invited', () => {
    const rows = rowsOf(GUESTS, 'noreply', '', EN, REPLY_BY);
    expect(rows.map((row) => row.name)).toEqual([
      'Dr Emeka Nwosu',
      'Joaquín Ruiz',
      'Nadia Haddad',
      'Oluwaseun Ajayi',
      'Tomás Ferreira',
    ]);
    expect(rows[0]?.line).toBe('Invited by Folake Adeyemi, WhatsApp, Oct 9 · Bride’s side');
    expect(rowsOf(GUESTS, 'held', '', EN, REPLY_BY).map((row) => row.name)).toEqual([
      'Guest of Chief Mrs Folasade Okonkwo-Williams',
      'Adanna Nwosu',
    ]);
    expect(rowsOf(GUESTS, 'held', '', EN, REPLY_BY).map((row) => row.line)).toEqual([
      'Held · comes only if their host accepts · Bride’s side',
      'Guest of Dr Emeka Nwosu · Held · comes only if their host accepts · Bride’s side',
    ]);
  });

  it('finds by name, email address or number, and nobody for kofi or Held and marta', () => {
    expect(rowsOf(GUESTS, 'all', 'okon', EN, REPLY_BY)).toHaveLength(2);
    expect(rowsOf(GUESTS, 'all', 'kofi', EN, REPLY_BY)).toHaveLength(0);
    expect(rowsOf(GUESTS, 'held', 'marta', EN, REPLY_BY)).toHaveLength(0);
    expect(rowsOf(GUESTS, 'all', 'nhs.net', EN, REPLY_BY).map((row) => row.name)).toEqual([
      'Dr Emeka Nwosu',
      'Adanna Nwosu',
    ]);
    expect(rowsOf(GUESTS, 'all', '900412', EN, REPLY_BY).map((row) => row.name)).toEqual([
      'Kwame Mensah',
    ]);
  });
});

describe('on the day and for view-only roles', () => {
  it('adds Walk-in after Coming, so Invited, Walk-in and Not yet invited add up to All', () => {
    const counts = countsOf([...GUESTS, WALK_IN]);
    expect(filtersFor(counts).slice(2, 4)).toEqual(['coming', 'walkin']);
    expect(counts.list).toBe(157);
    expect(counts.invited + counts.walkin + counts.notyet).toBe(counts.list);
    expect(rowsOf([WALK_IN], 'walkin', '', EN, REPLY_BY)[0]?.line).toBe('Walk-in · Arrived 18:20');
    expect(filtersFor(countsOf(GUESTS))).not.toContain('walkin');
  });

  it('finds a guest by name only where contact details are hidden', () => {
    expect(rowsOf(GUESTS, 'all', 'nhs.net', EN, REPLY_BY, false)).toEqual([]);
    expect(rowsOf(GUESTS, 'all', '900412', EN, REPLY_BY, false)).toEqual([]);
    expect(rowsOf(GUESTS, 'all', 'emeka', EN, REPLY_BY, false).map((row) => row.name)).toEqual([
      'Dr Emeka Nwosu',
      'Adanna Nwosu',
    ]);
  });
});

describe('a split family (sc-3773, ux, 8 Nov): each group shows the people it counts', () => {
  const emeka = byKey('emeka');
  const walk = () =>
    GUESTS.map((g) =>
      g.key === 'emeka' ? recorded(g, 'coming', 'By phone', [false], '2026-11-03') : g,
    );

  it('opens Record a reply again with Adanna unticked, as she was recorded', () => {
    expect(startTicks(emeka)).toEqual([true]);
    const again = walk().find((g) => g.key === 'emeka');
    if (again == null) throw new Error('emeka');
    expect(startTicks(again)).toEqual([false]);
    expect(startTicks(recorded(again, 'notcoming', 'By phone', [true], '2026-11-03'))).toEqual([
      false,
    ]);
  });

  it('keeps Adanna unticked while Not sure yet holds her, her last choice (sc-3779)', () => {
    const again = walk().find((g) => g.key === 'emeka');
    if (again == null) throw new Error('emeka');
    const held = recorded(again, 'maybe', 'By phone', [true], '2026-11-03');
    expect(held.companions[0]?.kind).toBe('held');
    expect(startTicks(held)).toEqual([false]);
    expect(startTicks(recorded(held, 'coming', 'By phone', [true], '2026-11-03'))).toEqual([true]);
  });

  it('Record a reply for Dr Emeka Nwosu, Coming, Adanna unticked: Coming gains Emeka only', () => {
    const after = walk();
    const coming = groupRows(after, 'coming', EN, REPLY_BY).map((row) => row.name);
    expect(coming).toContain(emeka.name);
    expect(coming).not.toContain('Adanna Nwosu');
    const notComing = groupRows(after, 'notcoming', EN, REPLY_BY);
    expect(notComing.map((row) => [row.name, row.line, row.companion])).toContainEqual([
      'Adanna Nwosu',
      'Guest of Dr Emeka Nwosu · Bride’s side',
      false,
    ]);
    expect(groupRows(after, 'noreply', EN, REPLY_BY).map((row) => row.name)).not.toContain(
      emeka.name,
    );
    expect(countsOf(after)).toMatchObject({
      coming: 97,
      notcoming: 10,
      noreply: 20,
      held: 5,
      invited: 142,
    });
  });

  it('counts every row it shows, held companions under their guest apart', () => {
    for (const people of [GUESTS, walk()])
      for (const group of GROUPS) {
        const rows = groupRows(people, group, EN, REPLY_BY, true);
        expect(rows.filter((row) => row.kind === group)).toHaveLength(
          people.filter((g) => g.kind === group).length +
            people.flatMap((g) => g.companions).filter((c) => c.kind === group).length,
        );
        expect(
          rows
            .filter((row) => row.kind !== group)
            .every((row) => row.kind === 'held' && row.companion),
        ).toBe(true);
      }
  });

  it('sends nothing anywhere: no file of Guests reaches for the network', () => {
    const folder = join('src', 'demo', 'guests');
    const reaching = readdirSync(folder)
      .filter((file) => /\.tsx?$/u.test(file) && !file.endsWith('.test.ts'))
      .filter((file) =>
        /\bfetch\(|@soirely\/api-client|XMLHttpRequest/u.test(
          readFileSync(join(folder, file), 'utf8'),
        ),
      );
    expect(reaching).toEqual([]);
  });
});

describe('Events, then an event, then Guests, with no ?state= (the lead on #1463)', () => {
  const open = (event: string) => guestsOpening(null, event, EN);

  it('opens each event the sample names on its own guests, card and step', () => {
    expect(GUESTS_ON).toEqual(['evt-wed-4', 'evt-draft-4', 'evt-party-2']);
    const wedding = open('evt-wed-4');
    expect(wedding.guests).toEqual(GUESTS);
    expect(wedding.card).toMatchObject({
      tags: [],
      says: '96 coming of 142 invited',
      step: 'write',
    });
    expect(wedding.card.line).toContain('Replies close tomorrow, Wed, Nov 4.');

    const party = open('evt-party-2');
    expect(party.state).toBe('paused');
    expect(party.guests).toEqual(PAUSED_GUESTS);
    expect(party.card).toMatchObject({
      tags: [{ word: 'Paused', mark: 'paused' }],
      says: '20 coming of 45 invited',
      line: 'Guests can’t be invited while this event is paused.',
      step: null,
    });

    const draft = open('evt-draft-4');
    expect(draft.state).toBe('draft');
    expect(draft.guests).toEqual(DRAFT_GUESTS);
    expect(draft.card).toMatchObject({
      tags: [{ word: 'Draft', mark: 'draft' }],
      says: '12 on the list',
      line: 'Guests can’t be invited until this event is live.',
      step: 'makeLive',
    });
    for (const one of [party, draft]) expect(one.card.line).not.toContain('Replies close');
  });

  it('is where the screen starts, from the event it is opened on', () => {
    const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');
    expect(screen).toMatch(/guestsOpening\(given, event\.id, locale\)/u);
  });

  it('leaves the Reply by sentence out when the event has none', () => {
    const counts = countsOf(GUESTS);
    expect(cardWords('inUse', 'owner', counts, false, EN, null).line).toBe(
      '25 haven’t replied (21 guests and 4 of their companions).',
    );
  });
});

describe('the card, per state (spec §4)', () => {
  const counts = countsOf(GUESTS);

  it('says how the room stands, and who hasn’t replied in words', () => {
    expect(cardWords('inUse', 'owner', counts, false, EN, REPLY_BY)).toMatchObject({
      says: '96 coming of 142 invited',
      line: '25 haven’t replied (21 guests and 4 of their companions). Replies close tomorrow, Wed, Nov 4.',
      step: 'write',
    });
    expect(cardWords('inUse', 'owner', counts, false, 'en-GB', REPLY_BY).line).toContain(
      'Replies close tomorrow, Wed 4 Nov.',
    );
    expect(cardWords('viewer', 'viewer', counts, false, EN, REPLY_BY).step).toBeNull();
    expect(cardWords('first', 'owner', counts, true, EN, REPLY_BY)).toMatchObject({
      says: 'No guests yet',
      step: 'addGuest',
    });
  });

  it('counts arrivals on the day, with Open check-in all day', () => {
    expect(cardWords('onTheDay', 'owner', counts, false, EN, REPLY_BY)).toMatchObject({
      count: { arrived: 41, expected: 98 },
      step: 'openCheckIn',
    });
    expect(cardWords('secondDay', 'owner', counts, false, EN, REPLY_BY)).toMatchObject({
      line: '96 coming of 142 invited. Check-in is open all day.',
      step: 'openCheckIn',
    });
    expect(cardWords('staffDayBefore', 'staff', counts, false, EN, REPLY_BY)).toMatchObject({
      says: 'Check-in opens at 16:00',
      step: 'openCheckIn',
    });
    expect(cardWords('staffDoorOpen', 'staff', counts, false, EN, REPLY_BY).count).toEqual({
      arrived: 3,
      expected: 98,
    });
    expect(cardWords('staffBefore', 'staff', counts, false, EN, REPLY_BY).step).toBeNull();
  });
});

describe('the forms check before they send', () => {
  it('in main’s words', () => {
    expect(nameProblem('  ')).toBe('Enter their full name.');
    expect(nameProblem('x'.repeat(201))).toBe('Shorten the name to 200 characters or fewer.');
    expect(emailCheck('kwame.mensah@outlook')).toBe(
      'That does not look like an email address. Check it has an @ and a domain.',
    );
    expect(emailCheck('')).toBeNull();
    expect(phoneCheck('7700 90', 'GB')).toBe(
      'That number looks too short for United Kingdom. Check it and try again.',
    );
    expect(phoneCheck('', 'GB')).toBeNull();
  });

  it('says when the name is already on the list, never itself', () => {
    expect(sameNameAs(GUESTS, 'marta silva', 'kwame')?.name).toBe('Marta Silva');
    expect(sameNameAs(GUESTS, 'Kwame Mensah', 'kwame')).toBeNull();
  });
});

describe('From contacts and the plan limit (sc-7579, sc-3930)', () => {
  it('counts what to fix and what is already on the list', () => {
    const row = {
      key: 'a',
      name: 'A',
      country: 'GB',
      number: '0151 23',
      saved: null,
      unreadable: true,
      email: '',
      listed: false,
      numberAt: 0,
      places: 0,
    };
    expect(reviewProblems([row, { ...row, unreadable: false, listed: true }])).toEqual({
      fix: 1,
      listed: 1,
    });
    expect(reviewProblems([{ ...row, number: '' }])).toEqual({ fix: 0, listed: 0 });
  });

  it('holds a row for its name or its email, and lets either be cleared', () => {
    const row = {
      key: 'a',
      name: 'Mariam Diallo',
      country: 'FR',
      number: '6 12 34 56 78',
      saved: '+33 6 12 34 56 78',
      unreadable: false,
      email: 'mariam.diallo.orange.fr',
      listed: false,
      numberAt: 0,
      places: 0,
    };
    expect(rowProblems(row).email).toBe(
      'That does not look like an email address. Check it has an @ and a domain.',
    );
    expect(rowProblems({ ...row, email: '' }).email).toBeNull();
    expect(rowProblems({ ...row, name: '  ' }).name).toBe('Enter a full name.');
    expect(rowProblems({ ...row, name: 'x'.repeat(201) }).name).toBe(
      'Shorten the name to 200 characters or fewer.',
    );
    expect(rowProblems({ ...row, name: 'x'.repeat(200) }).name).toBeNull();
    expect(reviewProblems([row, { ...row, name: '', email: '' }]).fix).toBe(2);
    expect(reviewProblems([{ ...row, email: '' }]).fix).toBe(0);
  });

  it('says the room left from 80%, and refuses past 100', () => {
    const near = PLAN_SAMPLES.roomLeft;
    expect(planRoom(near.listed, near.picked)).toEqual({ after: 94, room: 6, over: false });
    const over = PLAN_SAMPLES.overLimit;
    expect(planRoom(over.listed, over.picked + over.places)).toEqual({
      after: 106,
      room: -6,
      over: true,
    });
    expect(planRoom(40, 10)).toBeNull();
    expect(Object.values(PLAN_SAMPLES).map((one) => one.listed)).toEqual([80, 80, 80, 95]);
  });

  it('opens every plan state on Ireti at 40, the over-limit ones a subset', () => {
    for (const state of PLAN_STATES) expect(eventOf(state)).toBe('evt-ireti-2');
    expect(OVER_LIMIT_STATES.every((state) => isIn(PLAN_STATES, state))).toBe(true);
    expect(ASK_OWNER_STATES.every((state) => isIn(OVER_LIMIT_STATES, state))).toBe(true);
    expect(isIn(OVER_LIMIT_STATES, 'roomLeft')).toBe(false);
  });

  it('a pasted list past the plan meets the contacts review’s wall, on Ireti, naming Solo (sc-181860)', () => {
    expect(pastedPlanOf('pastedOverLimit')).toBe('overLimit');
    expect(pastedPlanOf('pastedOverLimitAsk')).toBe('overLimitAsk');
    expect(pastedPlanOf('pastedLimitRefused')).toBe('limitRefused');
    expect(pastedPlanOf('pasted')).toBeNull();
    expect(eventOf('pastedOverLimit')).toBe('evt-ireti-2');
    const { rows } = pastedRows(WORKED);
    const places = rows.reduce((sum, row) => sum + row.places, 0);
    const plan = planRoom(PLAN_SAMPLES.pasted.listed, rows.length + places);
    expect(plan).toEqual({ after: 104, room: -4, over: true });
    expect(liftLine('people', lifterOf('people', 'free', plan?.after ?? 0))).toBe(
      'Solo allows 10,000 people per event.',
    );
  });

  it('past a limit raised by Soirely support, counts against 150 and names the end and Free’s 100 (sc-169213)', () => {
    expect(RAISED_STATES.every((state) => isIn(OVER_LIMIT_STATES, state))).toBe(true);
    expect(RAISED_STATES.some((state) => isIn(ASK_OWNER_STATES, state))).toBe(false);
    const raised = PLAN_RAISED;
    expect(planRoom(raised.listed, raised.picked + raised.places, raised.limit)).toEqual({
      after: 152,
      room: -2,
      over: true,
    });
    expect(planRoom(raised.listed, 1, raised.limit)).toEqual({ after: 150, room: 0, over: false });
    expect(raised.rows).toHaveLength(raised.picked);
    expect(say.raisedTitle).toBe('Soirely support raised your limit to 150 people per event');
    expect(say.raisedUntil).toBe(
      'The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 100.',
    );
    expect(say.peopleOfRaised(152)).toBe(
      '152 of 150 people · companions count as people · raised by Soirely support',
    );
    expect(say.makeRoom(149, 2)).toBe(
      'Ireti at 40 has 149 on its list. Make room for 2 more to add these:',
    );
  });

  it('past the 10,000 ceiling names no plan and offers no plan action, from contacts or a paste (sc-181860)', () => {
    expect(CEILING_STATES.every((state) => isIn(OVER_LIMIT_STATES, state))).toBe(true);
    expect(CEILING_STATES.some((state) => isIn(ASK_OWNER_STATES, state))).toBe(false);
    expect(pastedPlanOf('pastedAtCeiling')).toBe('atCeiling');
    expect(pastedPlanOf('pastedCeilingRefused')).toBe('ceilingRefused');
    expect(eventOf('atCeiling')).toBe('evt-ireti-2');
    expect(eventOf('pastedAtCeiling')).toBe('evt-ireti-2');
    const picked = PLAN_CEILING.picked;
    expect(pickedCount('atCeiling')).toBe(picked.picked);
    expect(pickedCount('ceilingRefused')).toBe(picked.picked);
    expect(planRoom(picked.listed, pickedCount('atCeiling') + picked.places, CEILING)).toEqual({
      after: 10_006,
      room: -6,
      over: true,
    });
    const { rows } = pastedRows(WORKED);
    const places = rows.reduce((sum, row) => sum + row.places, 0);
    expect(planRoom(PLAN_CEILING.pasted.listed, rows.length + places, CEILING)?.after).toBe(10_004);
    expect(say.ceilingTitle).toBe('An event can have up to 10,000 people');
    expect(say.peopleOfCeiling(10_006)).toBe(
      '10,006 of 10,000 people · companions count as people',
    );
    expect(say.makeRoom(9_980, 6)).toBe(
      'Ireti at 40 has 9,980 on its list. Make room for 6 more to add these:',
    );
    expect(say.notAddedLine(23, 3, 9_980)).toBe(
      '23 people and 3 companions were not added. Ireti at 40 has 9,980 people on its list.',
    );
  });

  it('the app plan line is sc-3930’s (sc-7579)', () => {
    expect(W.planInApp).toBe('The plan cannot be changed in the app.');
  });
});

describe('a companion with a seat and a meal (sc-3773)', () => {
  it('says what removing them takes, with their full name and no pronoun', () => {
    const [rui] = byKey('ines').companions;
    expect(rui).toMatchObject({ name: 'Rui Duarte', table: 'Table 4', meal: true });
    expect(say.removeTitle('Rui Duarte')).toBe('Remove Rui Duarte?');
    expect(say.seatedLine('Rui Duarte', 'Table 4', true)).toBe(
      'Rui Duarte has a seat at Table 4 and a meal chosen. Removing this companion frees the seat and drops the meal.',
    );
    expect(byKey('musa').companions.some((one) => one.table != null || one.meal === true)).toBe(
      false,
    );
  });

  it('keeps each companion’s own reply, seat and meal when an earlier one is removed', () => {
    // Inês Duarte with two companions, Coming and Held, both seated; Edit removes the first, then saves.
    const rui = { name: 'Rui Duarte', kind: 'coming', table: 'Table 4', meal: true } as const;
    const beatriz = { name: 'Beatriz Duarte', kind: 'held', table: 'Table 4', meal: true } as const;
    const [, ...left] = [rui, beatriz];

    expect(companionsAfterEdit(['Beatriz Duarte'], left, byKey('ines').kind)).toEqual([beatriz]);
    expect(companionsAfterEdit(['Beatriz Duarte', ''], [...left, null], 'coming')[1]).toEqual({
      name: '',
      kind: 'coming',
    });
  });

  it('names a blank place Guest of its host, numbered from the second blank', () => {
    const host = 'Chief Mrs Folasade Okonkwo-Williams';

    expect(namedBlanks(['Hauwa Bello', 'Musa Bello', ' '], host)).toEqual([
      'Hauwa Bello',
      'Musa Bello',
      `Guest of ${host}`,
    ]);
    expect(namedBlanks(['', 'Hauwa Bello', ''], host)).toEqual([
      `Guest of ${host}`,
      'Hauwa Bello',
      `Guest of ${host} · 2`,
    ]);
  });

  it('gives a blank field the name that place gets once saved (sc-172313)', () => {
    const host = 'Chief Okonkwo-Williams';
    const of = (names: readonly string[]) => names.map((_, at) => placeholderOf(names, host, at));

    expect(of(['', 'Kamsi', ''])[2]).toBe(`Guest of ${host} · 2`);
    expect(of(['Adaeze', 'Kamsi', ''])[2]).toBe(`Guest of ${host}`);
    expect(of(['', ''])).toEqual([`Guest of ${host}`, `Guest of ${host} · 2`]);
    expect(of(['Adaeze', ''])[1]).toBe(`Guest of ${host}`);
    expect(of(['', ''].map((one, at) => (at === 0 ? 'Adaeze' : one)))[1]).toBe(`Guest of ${host}`);
    expect(placeholderOf(['', ''], ' ', 1)).toBe('');
  });

  it('names Remove by the placeholder’s count, a named place by its name (sc-172313)', () => {
    const host = 'Chief Okonkwo-Williams';
    const of = (names: readonly string[], holder = host) =>
      names.map((_, at) => removeNameOf(names, holder, at, `Companion’s full name, ${at + 1}`));

    expect(of(['', 'Kamsi', ''])).toEqual([
      `Remove ${host}’s guest`,
      'Remove Kamsi',
      `Remove ${host}’s guest · 2`,
    ]);
    expect(of(['Adaeze', 'Kamsi', ''])[2]).toBe(`Remove ${host}’s guest`);
    expect(of(['', ''])).toEqual([`Remove ${host}’s guest`, `Remove ${host}’s guest · 2`]);
    expect(of(['Adaeze', ''])).toEqual(['Remove Adaeze', `Remove ${host}’s guest`]);
    expect(of(['', ''], ' ')).toEqual([
      'Remove Companion’s full name, 1',
      'Remove Companion’s full name, 2',
    ]);
  });

  it('reads a place named for its host, or not named at all, as unnamed', () => {
    const musa = byKey('musa');

    expect(unnamedCompanion(musa, `Guest of ${musa.name}`)).toBe(true);
    expect(unnamedCompanion(musa, `Guest of ${musa.name} · 2`)).toBe(true);
    expect(unnamedCompanion(musa, '')).toBe(true);
    expect(unnamedCompanion(musa, 'Hauwa Bello')).toBe(false);
  });

  it('counts removing an only unnamed place, or adding a blank one, as a change', () => {
    const musa = byKey('musa');
    const amaka = byKey('amaka');

    expect(companionsChanged([''], musa)).toBe(false);
    expect(companionsChanged([], musa)).toBe(true);
    expect(companionsChanged([], amaka)).toBe(false);
    expect(companionsChanged([''], amaka)).toBe(true);
  });

  it('counts a companion’s need as a change, and an unticked Other’s draft as none (sc-190502)', () => {
    const ines = byKey('ines');
    const rui = ines.companions[0]?.needs ?? NO_NEEDS;
    expect(rui.allergies).toEqual(['sesame']);

    expect(companionNeedsChanged([rui], ines)).toBe(false);
    expect(companionNeedsChanged([{ ...rui, otherAccess: 'Bench' }], ines)).toBe(false);
    expect(companionNeedsChanged([{ ...rui, access: ['other'], otherAccess: 'Bench' }], ines)).toBe(
      true,
    );
    expect(companionNeedsChanged([NO_NEEDS], ines)).toBe(true);
  });
});

describe('the door (sc-1454)', () => {
  it('matches word starts in any order', () => {
    expect(doorMatches('Chief Mrs Folasade Okonkwo-Williams', 'okon fola')).toBe(true);
    expect(doorMatches('Chief Mrs Folasade Okonkwo-Williams', 'fola okon')).toBe(true);
    expect(doorMatches('Kwame Mensah', 'ensah')).toBe(false);
  });

  it('keeps a companion with their host, and finds nobody for a walk-in', () => {
    const people = doorPeople();
    expect(doorShown(people, 'okon fola').map((p) => p.name)).toEqual([
      'Chief Mrs Folasade Okonkwo-Williams',
      'Guest of Chief Mrs Folasade Okonkwo-Williams',
    ]);
    expect(doorShown(people, 'Kofi Asante')).toEqual([]);
    expect(people.find((p) => p.key === 'musa')).toMatchObject({
      arrivedAt: '18:12',
      by: 'Ana Souza',
    });
  });
});

describe('the door’s count, one rule for Check-in and the scanner (sc-1454, 5 Nov)', () => {
  it('adds an arrival to attended, and to expected too for anyone not counted', () => {
    expect(countAfter({ arrived: 41, expected: 98 }, 'coming', 1)).toEqual({
      arrived: 42,
      expected: 98,
    });
    expect(countAfter({ arrived: 41, expected: 98 }, 'maybe', 1)).toEqual({
      arrived: 42,
      expected: 99,
    });
    expect(countAfter({ arrived: 41, expected: 98 }, 'walkin', 1)).toEqual({
      arrived: 42,
      expected: 99,
    });
    expect(countAfter({ arrived: 42, expected: 99 }, 'held', -1)).toEqual({
      arrived: 41,
      expected: 98,
    });
  });
});

describe('Changed since you looked (sc-4331)', () => {
  const now = new Date(CLOCKS.reader);

  it('lists the bell item’s guests newest first, the answer and when', () => {
    expect(
      changedRows(GUESTS, changesSince(null), '', now, 'en-US').map((p) => `${p.name}: ${p.line}`),
    ).toEqual([
      'Lucía Ortega: Not sure yet · Changed at 09:31 · Old school friends',
      'Inês Duarte: Coming · Replied at 08:40 · Work',
      'Amaka Eze: Coming · Replied at 07:52 · Bride’s side',
      'Camille Dubois: Not coming · Replied Nov 2 · Work',
      'Alhaji Musa Bello: Coming · Replied Nov 2 · Bride’s side',
    ]);
  });

  it('counts what changed after the last look, and a search narrows it', () => {
    expect(changesSince('2026-11-03T08:00:00Z').map((one) => one.key)).toEqual(['lucia', 'ines']);
    expect(changesSince(now.toISOString())).toEqual([]);
    expect(changedRows(GUESTS, changesSince(null), 'eze', now, 'en-US')).toHaveLength(1);
  });

  it('shows the bell’s label for a change that is not a reply', () => {
    const [row] = changedRows(
      GUESTS,
      [{ key: 'kwame', kind: 'needs', at: '2026-11-02T10:00:00Z' }],
      '',
      now,
      'en-US',
    );
    expect(row?.line).toBe('Updated dietary needs · Changed Nov 2 · Groom’s side');
  });

  it('keeps the bell’s item and the filter on one look: bell, filter, bell', () => {
    seedLook(null, now);
    expect(repliesUnread()).toBe(true);
    expect(changesSince(lastLooked())).toHaveLength(5);

    const since = takeLook(now);
    expect(changesSince(since)).toHaveLength(5);
    expect(repliesUnread()).toBe(false);
    expect(changesSince(lastLooked())).toEqual([]);

    expect(changesSince(takeLook(now))).toEqual([]);
    expect(repliesUnread()).toBe(false);
  });

  it('marks the item read with Mark all read, and a state sets the look it opens on', () => {
    seedLook(null, now);
    markLooked(now);
    expect(repliesUnread()).toBe(false);

    seedLook('2026-11-03T08:00:00Z', now);
    expect(changesSince(lastLooked()).map((one) => one.key)).toEqual(['lucia', 'ines']);
    expect(repliesUnread()).toBe(true);

    seedLook(undefined, now);
    expect(repliesUnread()).toBe(false);
  });

  it('opens each state as its board draws it', () => {
    expect(areaStart('changed')).toMatchObject({ filter: 'changed', since: null });
    expect(areaStart('changedRow')).toMatchObject({ filter: 'all', menu: true, looked: null });
    expect(areaStart('changedFails')).toMatchObject({
      filter: 'all',
      menu: true,
      looked: null,
      changeFails: 'onChoose',
    });
    expect(areaStart('changedFailed')).toMatchObject({ filter: 'all', changeFails: 'failed' });
    expect(areaStart('changed').changeFails).toBeNull();
    expect(W.changedFailed).toBe('We could not load what changed.');
  });

  it('keeps the list when Changed since you looked fails, and applies it once Try again works', () => {
    expect(chooseChanged('changed', true)).toEqual({ failed: true, applies: false });
    expect(chooseChanged('changed', false)).toEqual({ failed: false, applies: true });
    expect(chooseChanged('coming', true)).toEqual({ failed: false, applies: true });
    expect(areaStart('changedNone')).toMatchObject({ filter: 'changed', since: CLOCKS.reader });
    expect(filterWord('changed')).toBe('Changed since you looked');
  });
});

describe('a reply from a guest nobody invited yet (sc-52829)', () => {
  it('invites them when it is recorded, counts them straight away, and offers no undo', () => {
    const bisi = recorded(byKey('bisi'), 'coming', 'By phone', [], '2026-11-03');
    const after = GUESTS.map((g) => (g.key === 'bisi' ? bisi : g));
    const was = countsOf(GUESTS);

    expect(invitationWords(bisi, EN)).toBe('Invited when they replied, Nov 3');
    expect(handMarked(bisi)).toBe(false);
    expect(countsOf(after)).toMatchObject({
      invited: was.invited + 1,
      coming: was.coming + 1,
      notyet: was.notyet - 1,
    });
  });

  it('opens its states on Bisi Adewale: the form, then the guest after saving', () => {
    expect(guestOf('recordNotYet')).toBe('bisi');
    expect(areaStart('recordNotYet')).toMatchObject({ open: 'bisi', overlay: 'record' });
    expect(areaStart('recordedNotYet')).toMatchObject({ open: 'bisi', recorded: true });
    expect(guestsAt('recordedNotYet').find((g) => g.key === 'bisi')?.kind).toBe('coming');
  });
});

describe('Add guest asks on Cancel only while it holds a change (sc-82245)', () => {
  const empty = {
    texts: ['', ' '],
    country: START_COUNTRY,
    language: null,
    companions: 0,
    needs: false,
    group: false,
  };

  it('leaves an empty form without asking', () => {
    expect(addHoldsChange(empty)).toBe(false);
  });

  it('asks once anything is typed or chosen', () => {
    expect(addHoldsChange({ ...empty, texts: ['Bimpe Adeyemi', ''] })).toBe(true);
    expect(addHoldsChange({ ...empty, country: 'NG' })).toBe(true);
    expect(addHoldsChange({ ...empty, language: 'fr' })).toBe(true);
    expect(addHoldsChange({ ...empty, companions: 1 })).toBe(true);
    expect(addHoldsChange({ ...empty, needs: true })).toBe(true);
    expect(addHoldsChange({ ...empty, group: true })).toBe(true);
  });
});

describe("A guest form with no name to use asks with the event form's line (sc-82245, pm 25 Nov)", () => {
  it('names the guest when there is a name', () => {
    expect(say.discardLine('Bimpe Adeyemi')).toBe(
      'Your changes to Bimpe Adeyemi have not been saved.',
    );
  });

  it('never reads a blank name', () => {
    expect(say.discardLine('')).toBe('What you changed here is not saved.');
    expect(say.discardLine('   ')).toBe('What you changed here is not saved.');
  });
});

describe('the Not added line, as the screen words it (sc-7579, PR #4337)', () => {
  it('names no companions when none were refused', () => {
    expect(say.notAddedLine(3, 0, 98)).toBe(
      '3 people were not added. Ireti at 40 has 98 people on its list.',
    );
    expect(say.notAddedLine(1, 0, 1)).toBe(
      '1 person was not added. Ireti at 40 has 1 person on its list.',
    );
  });

  it('names the companions when some were refused', () => {
    expect(say.notAddedLine(3, 2, 98)).toBe(
      '3 people and 2 companions were not added. Ireti at 40 has 98 people on its list.',
    );
    expect(say.notAddedLine(1, 1, 98)).toBe(
      '1 person and 1 companion were not added. Ireti at 40 has 98 people on its list.',
    );
  });
});
