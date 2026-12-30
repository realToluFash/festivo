import {
  type GroupFilter,
  type GuestGroup,
  WEDDING_GROUPS,
  groupNameOf,
  groupedWedding,
  withGroup,
} from './guestGroups.ts';
import {
  type Removed,
  arrivedIn,
  companionArrivedIn,
  putBack,
  staysBecause,
} from './guestRemove.ts';
import { type EventState, listFormat } from '@soirely/domain';

import { emptyGuestCardRevealBy } from '../guestRemovalReveal.ts';
import {
  type Choice,
  DRAFT,
  type Guest,
  type ListView,
  type Reply,
  WALK_IN,
  WEDDING,
  replyByOf,
  sampleGuests,
  sorted,
  viewOf,
} from './guests.ts';
import { MOST_AT_ONCE } from './guestsMark.ts';
import { type LeftOut, nobodyWords, reminderOf } from './guestsRemind.ts';
import { figure } from './guestsWords.ts';
import type { DemoLink } from './settings.ts';

const LIST = listFormat('en', { style: 'long', type: 'conjunction' });

function counted(count: number, one: string, many: string): string {
  return `${figure(count)} ${count === 1 ? one : many}`;
}

const guests = (count: number) => counted(count, 'guest', 'guests');
const companions = (count: number) => counted(count, 'companion', 'companions');
/** A guest who stays on Remove from the list, and why: they arrived, or a companion of theirs did (sc-1454). */
export interface Stay {
  name: string;
  why: 'arrived' | 'companionArrived';
}

const hasArrived = (one: Stay) =>
  one.why === 'arrived' ? `${one.name} has arrived` : `a companion of ${one.name} has arrived`;

/** sc-3776's English, kept in the demo; [en] owns the words and the developer puts them in the four locales. */
export const MMW = {
  heldNote: 'Companions are selected with their guest, on the All tab.',
  markTheirOwn: 'Mark as invited is sc-46880’s, in its own demo at /demo/guests/select.',
  assignTheirOwn: 'Assign table is sc-4025’s, in its own demo at /demo/guests/seating.',
  cleared: 'Selection cleared.',
  clearedWhy: 'The list changed, so nothing hidden stays selected.',
  groupTitle: (count: number) =>
    count === 1 ? 'Add 1 guest to a group' : `Add ${figure(count)} guests to a group`,
  groupLine: 'Their companions go with them.',
  groupList: 'Groups on this event',
  people: (count: number) => counted(count, 'person', 'people'),
  newGroup: 'New group',
  groupName: 'Name of the new group',
  chooseOne: 'Choose a group, or make a new one.',
  moved: (count: number, group: string) => `${figure(count)} moved to ${group}.`,
  alreadyIn: (count: number, group: string) =>
    count === 1 ? `1 was already in ${group}.` : `${figure(count)} were already in ${group}.`,
  removedMeanwhile: (count: number) => `${figure(count)} not changed: someone else removed them.`,
  removeTitle: (count: number, with_: number) =>
    with_ === 0
      ? `Remove ${guests(count)}?`
      : `Remove ${guests(count)} and their ${companions(with_)}?`,
  replied: (count: number) =>
    count === 1
      ? '1 of them has replied. Their reply goes too.'
      : `${figure(count)} of them have replied. Their replies go too.`,
  companionsGo: (count: number) =>
    count === 1 ? '1 companion goes with them.' : `${figure(count)} companions go with them.`,
  stays: (one: Stay) =>
    one.why === 'arrived'
      ? `${one.name} has arrived, so they stay on the list.`
      : `A companion of ${one.name} has arrived, so they stay on the list.`,
  nothingSent: 'Nothing is sent to them.',
  keep: 'Keep on the list',
  go: (count: number) => `Remove ${figure(count)}`,
  nothingToRemove: 'Nothing removed.',
  backToSelection: 'Back to the selection',
  removed: (count: number, with_: number) =>
    with_ === 0
      ? `${guests(count)} removed.`
      : `${guests(count)} and ${companions(with_)} removed.`,
  notChangedArrived: (stays: readonly Stay[]) =>
    `${figure(stays.length)} not changed: ${LIST.format(stays.map(hasArrived))}.`,
  undoNote: 'Undo puts them all back as they were.',
  undoOpen: 'Undo is open for 10 seconds.',
  undone: (count: number) =>
    count === 1
      ? '1 guest is back on the list, as they were.'
      : `${guests(count)} are back on the list, as they were.`,
  viewOnly: 'You can see the list. Selecting guests is for people who manage guests.',
} as const;

/** The group a move goes to: one of the event's, or a new one named in the sheet (sc-3775's rules). */
export type Target = { id: string } | { name: string };

export type Action = { kind: 'move'; to: Target } | { kind: 'remove' };

export type Line =
  | { kind: 'moved'; moved: number; already: number; removed: number; group: string }
  | { kind: 'removed'; guests: number; companions: number; stayed: Stay[] }
  | { kind: 'nothingRemoved'; stayed: Stay[] }
  | { kind: 'undone'; guests: number }
  /** sc-3981: every selected guest left out, so Send reminder opened nothing; the selection stays. */
  | ({ kind: 'nobody' } & LeftOut)
  | { kind: 'failed'; action: Action };

export function lineWords(line: Line): string[] {
  switch (line.kind) {
    case 'moved':
      return [
        ...(line.moved > 0 ? [MMW.moved(line.moved, line.group)] : []),
        ...(line.already > 0 ? [MMW.alreadyIn(line.already, line.group)] : []),
        ...(line.removed > 0 ? [MMW.removedMeanwhile(line.removed)] : []),
      ];
    case 'removed':
      return [
        MMW.removed(line.guests, line.companions),
        ...(line.stayed.length > 0 ? [MMW.notChangedArrived(line.stayed)] : []),
        MMW.undoNote,
      ];
    case 'nothingRemoved':
      return [MMW.nothingToRemove, ...line.stayed.map(MMW.stays)];
    case 'undone':
      return [MMW.undone(line.guests)];
    case 'nobody':
      return nobodyWords(line);
    case 'failed':
      return ['Nothing changed. We could not reach Soirely.'];
  }
}

/** The guests a list shows as their own rows: the ones a box selects. A companion's row has none, since they follow their guest. */
export function shownGuests(view: ListView): string[] {
  const rows = view.kind === 'groups' ? view.groups.flatMap((group) => group.rows) : view.rows;

  return rows.filter((row) => row.person.companion == null).map((row) => row.person.id);
}

export const EVERY_REPLY: ReadonlySet<Reply> = new Set<Reply>([
  'coming',
  'notSure',
  'noReply',
  'notComing',
  'notYet',
  'held',
  'walkIn',
]);

/** The guests' rows top to bottom as the page opens on them, so a state's result names who stays as its rows do (sc-184313). */
function rowsOf(list: readonly Guest[], groupFilters: readonly GroupFilter[] = []): string[] {
  return shownGuests(
    viewOf(list, 'all', '', EVERY_REPLY, replyByOf(WEDDING), true, false, groupFilters).view,
  );
}

/** True when the list shows rows but none of them a guest's, as on the Held tab: the note says where companions are selected. */
export function onlyCompanions(view: ListView): boolean {
  const rows = view.kind === 'groups' ? view.groups.flatMap((group) => group.rows) : view.rows;

  return rows.length > 0 && rows.every((row) => row.person.companion != null);
}

function chosen(list: readonly Guest[], selected: ReadonlySet<string>): Guest[] {
  return list.filter((one) => selected.has(one.id));
}

export function over(count: number): boolean {
  return count > MOST_AT_ONCE;
}

/** One move, many guests, all-or-nothing for those it can move; one removed meanwhile is left out and counted, one already there is counted too. */
export function moveMany(
  list: readonly Guest[],
  selected: ReadonlySet<string>,
  groups: readonly GuestGroup[],
  id: string,
  meanwhile: readonly string[] = [],
): { list: Guest[]; line: Line } {
  const gone = new Set(meanwhile);
  const after = list.filter((one) => !gone.has(one.id));
  const picked = chosen(after, selected);
  const already = picked.filter((one) => one.group === id).length;

  return {
    list: after.map((one) => (selected.has(one.id) ? withGroup(one, id) : one)),
    line: {
      kind: 'moved',
      moved: picked.length - already,
      already,
      removed: [...selected].filter((one) => gone.has(one)).length,
      group: groupNameOf(groups, id) ?? '',
    },
  };
}

export interface RemoveQuestion {
  goes: number;
  companions: number;
  replied: number;
  stays: Stay[];
}

/** The selected guests in the order of the rows shown, so a result names them top to bottom (sc-184313); with no rows given, the list's own A to Z. */
function inRowOrder(
  list: readonly Guest[],
  selected: ReadonlySet<string>,
  rows: readonly string[] | undefined,
): Guest[] {
  const byName = sorted(chosen(list, selected));
  if (rows == null) return byName;
  const at = new Map(rows.map((id, index) => [id, index]));

  return byName
    .map((guest, index) => ({ guest, index }))
    .sort(
      (a, b) =>
        (at.get(a.guest.id) ?? rows.length + a.index) -
        (at.get(b.guest.id) ?? rows.length + b.index),
    )
    .map((one) => one.guest);
}

/** What Remove from the list asks: {n} counts only the guests it can remove; who has arrived (or whose companion has) is named and stays (sc-1454). */
export function removeQuestion(
  list: readonly Guest[],
  selected: ReadonlySet<string>,
  rows?: readonly string[],
): RemoveQuestion {
  const picked = inRowOrder(list, selected, rows);
  const goes = picked.filter((one) => staysBecause(one) == null);

  return {
    goes: goes.length,
    companions: goes.reduce((sum, one) => sum + one.companions.length, 0),
    replied: goes.filter((one) => one.reply !== 'noReply' && one.reply !== 'notYet').length,
    stays: picked.flatMap((one) => {
      const why = staysBecause(one);

      return why == null ? [] : [{ name: one.name, why }];
    }),
  };
}

/** sc-3774's remove for each guest it can remove, as one action with one Undo; the arrived stay and are named. */
export function removeMany(
  list: readonly Guest[],
  selected: ReadonlySet<string>,
  rows?: readonly string[],
): { list: Guest[]; removed: Removed[]; line: Line } {
  const asked = removeQuestion(list, selected, rows);

  if (asked.goes === 0)
    return { list: [...list], removed: [], line: { kind: 'nothingRemoved', stayed: asked.stays } };
  const removed = list.flatMap((guest, at) =>
    selected.has(guest.id) && staysBecause(guest) == null ? [{ guest, at }] : [],
  );
  const gone = new Set(removed.map((one) => one.guest.id));

  return {
    list: list.filter((one) => !gone.has(one.id)),
    removed,
    line: {
      kind: 'removed',
      guests: asked.goes,
      companions: asked.companions,
      stayed: asked.stays,
    },
  };
}

/** sc-187956: a check-in from another session, as a live update brings it while Remove from the list is asking. */
export interface Arrival {
  id: string;
  who: 'guest' | 'companion';
}

/** How long after the question opens, and after each arrival, the next one comes in the demo. */
export const ARRIVE_MS = 2500;

export function arrive(list: readonly Guest[], one: Arrival): Guest[] {
  return one.who === 'guest'
    ? arrivedIn(list, one.id, '18:05')
    : companionArrivedIn(list, one.id, '18:05');
}

/** Undo puts every guest back where they were, in the order they were taken. */
export function undoMany(list: readonly Guest[], removed: readonly Removed[]): Guest[] {
  return [...removed]
    .sort((a, b) => a.at - b.at)
    .reduce((now, one) => putBack(now, one), [...list]);
}

export const NEW_GROUP = 'new';

export interface Sheet {
  pick: string | null;
  typed: string;
  tried: boolean;
}

export interface ManyStart {
  list: Guest[];
  groups: GuestGroup[];
  manages: boolean;
  choice: Choice;
  q: string;
  groupFilters: readonly GroupFilter[];
  selected: string[];
  pretend: number | null;
  cleared: boolean;
  sheet: Sheet | null;
  asking: boolean;
  line: Line | null;
  undo: Removed[] | null;
  meanwhile: string[];
  /** sc-3981: messages.manage, which Send reminder needs beside guests.manage. */
  messages: boolean;
  /** The sample event the page is on; sc-3981's can't-send state is on a Draft. */
  event: string;
  /** sc-166734: the event's state put over the sample's, for a paused or finished event. */
  status: EventState | null;
  /** sc-4025: seating.manage on an event with a seat plan, so the bar carries Assign table. */
  seats: boolean;
  /** sc-187956: the check-ins another session makes, one at a time, while the removal question is open. */
  arrivals: Arrival[];
}

export const MANY_STATES = [
  { key: 'none', name: 'Nothing selected: a box on each guest, Select all shown' },
  { key: 'some', name: 'Some selected: the bar, and the companions with them' },
  { key: 'all', name: 'Every guest shown selected' },
  { key: 'held', name: 'The Held tab: companions only, the note, no boxes' },
  { key: 'searched', name: 'Searched: Select all counts only the guests found' },
  { key: 'filtered', name: 'Filtered by Work: all of it selected' },
  { key: 'cleared', name: 'Selection cleared by a search' },
  { key: 'noMatch', name: 'No guests match' },
  { key: 'group', name: 'Add to group: the sheet of groups, nothing chosen' },
  { key: 'groupBlank', name: 'Add to group with nothing chosen' },
  { key: 'newGroup', name: 'Add to group: New group, named' },
  { key: 'newGroupBlank', name: 'New group left blank: Enter a name for the group' },
  { key: 'moved', name: 'Moved: 3 moved to Bride’s side' },
  { key: 'movedAlready', name: 'Partly moved: 1 was already in Bride’s side' },
  { key: 'movedRemoved', name: 'Partly moved: 1 not changed, someone else removed them' },
  { key: 'remove', name: 'Remove from the list: the question, an arrived guest named' },
  { key: 'removeNoCompanions', name: 'Remove from the list: no companions, the clause dropped' },
  {
    key: 'removeArriving',
    name: 'Remove from the list as both guests arrive elsewhere: 1 left, then Nothing removed with no press (sc-187956)',
  },
  {
    key: 'removeArrivingCompanion',
    name: 'Remove from the list as a guest and then a companion arrive elsewhere: the same (sc-187956)',
  },
  { key: 'removed', name: 'Removed, with Undo for 10 seconds' },
  {
    key: 'removedAll',
    name: 'Everyone removed: Undo above the empty event, Add guest on the card (sc-50772)',
  },
  {
    key: 'removedAllFiltered',
    name: 'Everyone removed with a group filter on: Undo turns it back on, a save clears it (sc-50772)',
  },
  {
    key: 'removedAllDraft',
    name: 'A Draft, everyone removed: the whole Add guest above the line, its guidance kept (sc-178168, 17 Dec)',
  },
  {
    key: 'removedAllFilteredDraft',
    name: 'A Draft, everyone removed with a group filter on: the same, No guests yet (sc-178168, 17 Dec)',
  },
  {
    key: 'removedFiltered',
    name: 'Everyone in a filtered group removed, other guests kept: No guests match above the line (sc-178168)',
  },
  { key: 'undone', name: 'Undone: back on the list, as they were' },
  { key: 'nothingRemoved', name: 'Only arrived guests selected: nothing removed' },
  {
    key: 'nothingRemovedTwelve',
    name: 'Twelve arrived guests selected: nothing removed, the line kept to half the window at 320 (sc-173674)',
  },
  {
    key: 'removedTwelveKept',
    name: 'Removed with Undo, twelve arrived guests named and kept: the line kept to half the window at 320 (sc-173674)',
  },
  { key: 'failed', name: 'Not saved: Nothing changed, with Try again' },
  { key: 'over', name: 'Over 2,000 selected: the narrowing line' },
  { key: 'viewOnly', name: 'Without guests.manage: no boxes and no bar' },
  { key: 'remind', name: 'Send reminder: a mix selected, four with no reply (sc-3981)' },
  {
    key: 'remindNobody',
    name: 'Send reminder with only replied and uninvited guests selected: nobody to remind',
  },
  {
    key: 'remindNoMessages',
    name: 'guests.manage without messages.manage: the bar without Send reminder or Send invitations',
  },
  {
    key: 'remindCantSend',
    name: 'An event that can’t send (Draft, deleted, finished over 30 days): no Send reminder',
  },
] as const;

/** sc-166734: the bar's Send invitations, where it shows and where it does not. */
export const BAR_INVITE_STATES = [
  {
    key: 'invite',
    name: 'Send invitations: two not yet invited, one invited, one who answered by the link, and a walk-in',
  },
  { key: 'inviteSix', name: 'Every action: six pills and Clear, Mark as invited the primary' },
  { key: 'inviteWalkIns', name: 'Only a walk-in selected: no Send invitations' },
  { key: 'invitePaused', name: 'A paused event: no Send invitations and no Mark as invited' },
  { key: 'inviteFinished', name: 'A finished event: no Send invitations' },
] as const;

/** sc-3981: Send reminder pressed, New message open; the line in it says who was left out and why. */
export const REMIND_OPEN = [
  { key: 'remindAll', name: 'New message: four chosen, nobody left out, no line' },
  { key: 'remindReplied', name: 'New message: left out, 3 who have replied' },
  { key: 'remindNotInvited', name: 'New message: left out, 2 never sent an invitation' },
  { key: 'remindBoth', name: 'New message: left out, for both reasons' },
] as const;

export type RemindOpen = (typeof REMIND_OPEN)[number]['key'];

export function remindOpenOf(raw: string | null): RemindOpen | null {
  return REMIND_OPEN.find((one) => one.key === raw)?.key ?? null;
}

const NO_REPLY = ['emeka', 'tomas', 'nadia', 'seun'];
const REPLIED = ['sophie', 'folasade', 'camille'];
const UNINVITED = ['bisi', 'yusuf'];

/** The selection each New message state starts from, the bar's Send reminder pressed on it. */
export function remindSelection(state: RemindOpen): string[] {
  switch (state) {
    case 'remindAll':
      return NO_REPLY;
    case 'remindReplied':
      return [...NO_REPLY, ...REPLIED];
    case 'remindNotInvited':
      return [...NO_REPLY, ...UNINVITED];
    case 'remindBoth':
      return [...NO_REPLY, ...REPLIED, ...UNINVITED];
  }
}

/** sc-166734: the bar's Send invitations pressed, New message open on the invitation. */
export const INVITE_OPEN = [
  {
    key: 'inviteOpen',
    name: 'New message: the invitation, Who gets it on Choose guests holding the four chosen',
  },
  {
    key: 'inviteOpenCheck',
    name: 'The check: two already have their invitation, Leave them out or Send again',
  },
  {
    key: 'inviteOpenAgain',
    name: 'The check with nobody Not yet invited: no choice, Send sends it again',
  },
] as const;

export type InviteOpen = (typeof INVITE_OPEN)[number]['key'];

export function inviteOpenOf(raw: string | null): InviteOpen | null {
  return INVITE_OPEN.find((one) => one.key === raw)?.key ?? null;
}

const TO_INVITE = ['bisi', 'yusuf', 'sophie', 'ngozi', WALK_IN.id];
const ALREADY = ['sophie', 'ngozi'];

/** The selection each invitation state starts from, the bar's Send invitations pressed on it, and the step it opens at. */
export function inviteSelection(state: InviteOpen): {
  selection: string[];
  step: 'write' | 'check';
} {
  switch (state) {
    case 'inviteOpen':
      return { selection: TO_INVITE, step: 'write' };
    case 'inviteOpenCheck':
      return { selection: TO_INVITE, step: 'check' };
    case 'inviteOpenAgain':
      return { selection: ALREADY, step: 'check' };
  }
}

export type ManyState =
  (typeof MANY_STATES)[number]['key'] | (typeof BAR_INVITE_STATES)[number]['key'];

export function manyStateOf(raw: string | null): ManyState {
  return [...MANY_STATES, ...BAR_INVITE_STATES].find((one) => one.key === raw)?.key ?? 'none';
}

export const MANY_AT = '/demo/guests/many';

export const MANY_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Select many guests: Add to group, Remove from the list · sc-3776 · desk and 320',
    states: [
      ...MANY_STATES.map((one) => ({ to: `${MANY_AT}?state=${one.key}`, name: one.name })),
      {
        to: `${MANY_AT}?state=removedAll&locale=fr`,
        name: 'Everyone removed, in French: No guests yet and Add guest above the line at its cap at 320 (sc-178168)',
      },
      {
        to: `${MANY_AT}?state=removedAllFiltered&locale=pt`,
        name: 'Everyone removed with a group filter on, in Portuguese, the same at 320 (sc-178168)',
      },
      ...(['fr', 'pt'] as const).flatMap((lng) => {
        const language = lng === 'fr' ? 'French' : 'Portuguese';

        return [
          {
            to: `${MANY_AT}?state=removedAllDraft&locale=${lng}`,
            name: `A Draft, everyone removed, in ${language}: the whole Add guest 8 px above the line at its cap at 320, the heading above the window (sc-178168)`,
          },
          {
            to: `${MANY_AT}?state=removedAllFilteredDraft&locale=${lng}`,
            name: `A Draft, everyone removed with a group filter on, in ${language}, the same at 320 (sc-178168)`,
          },
        ];
      }),
      {
        to: `${MANY_AT}?state=removedFiltered&locale=fr`,
        name: 'Others kept outside the filter, in French: No guests match with Clear above the line at its cap at 320 (sc-178168)',
      },
      {
        to: `${MANY_AT}?state=removedFiltered&locale=pt`,
        name: 'Others kept outside the filter, in Portuguese, the same at 320 (sc-178168)',
      },
    ],
  },
  {
    name: 'Send reminder from the bar: New message with the chosen guests · sc-3981 · desk and 320',
    states: REMIND_OPEN.map((one) => ({ to: `${MANY_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: 'Send invitations from the bar: the invitation to just the ticked guests · sc-166734 · desk and 320',
    states: [
      ...BAR_INVITE_STATES.map((one) => ({ to: `${MANY_AT}?state=${one.key}`, name: one.name })),
      { to: `${MANY_AT}?state=inviteSix&locale=fr`, name: 'Every action, in French' },
      { to: `${MANY_AT}?state=inviteSix&locale=pt`, name: 'Every action, in Portuguese' },
      ...INVITE_OPEN.map((one) => ({ to: `${MANY_AT}?state=${one.key}`, name: one.name })),
    ],
  },
];

const SOME = ['sophie', 'tomas', 'nadia', 'seun'];
const NO_COMPANIONS = ['tomas', 'nadia', 'seun'];
/** Ticked out of row order; Nadia Haddad arrives first, then Sophie Laurent or her companion (sc-187956). */
const ARRIVING = ['sophie', 'nadia'];
/** Ticked out of row order, and those who stay added out of it too, so the line visibly follows the rows (sc-184313). */
const REMOVING = ['yusuf', 'kwame', 'tomas', 'sipho-dlamini', 'nadia', 'carlos-mendoza', 'sophie'];
const STAYING = ['yusuf', 'kwame', 'sipho-dlamini'];
const COMPANION_STAYING = 'carlos-mendoza';
const ARRIVED = 'kwame';
/** Twelve guests ticked in neither the order they were added nor their rows' (sc-173674, sc-184313). */
const TWELVE_ARRIVED = [
  'sipho-dlamini',
  'kwame',
  'catarina-reis',
  'tomas',
  'dami-oladipo',
  'amaka',
  'lina-saleh',
  'bisi',
  'femi-ogundipe',
  'yusuf',
  'elif-kaya',
  'noor-rahman',
];

function twelveArrived(list: readonly Guest[]): { list: Guest[]; arrived: string[] } {
  return {
    list: TWELVE_ARRIVED.reduce<Guest[]>((now, id) => arrivedIn(now, id, '18:05'), [...list]),
    arrived: TWELVE_ARRIVED,
  };
}

function removingArrived(list: readonly Guest[]): Guest[] {
  return companionArrivedIn(
    STAYING.reduce<Guest[]>((now, id) => arrivedIn(now, id, '18:05'), [...list]),
    COMPANION_STAYING,
    '18:05',
  );
}

export function manyStart(state: ManyState): ManyStart {
  const list = groupedWedding(sampleGuests(WEDDING));
  const groups = [...WEDDING_GROUPS];
  const start: ManyStart = {
    list,
    groups,
    manages: true,
    choice: 'all',
    q: '',
    groupFilters: [],
    selected: [],
    pretend: null,
    cleared: false,
    sheet: null,
    asking: false,
    line: null,
    undo: null,
    meanwhile: [],
    messages: true,
    event: WEDDING,
    status: null,
    seats: false,
    arrivals: [],
  };
  const some = { ...start, selected: SOME };
  const arrived = removingArrived(list);

  switch (state) {
    case 'none':
      return start;
    case 'some':
      return some;
    case 'all':
      return { ...start, selected: list.map((one) => one.id) };
    case 'held':
      return { ...start, choice: 'held' };
    case 'searched':
      return { ...start, q: 'Tomás', selected: ['tomas'] };
    case 'filtered':
      return {
        ...start,
        groupFilters: ['g-work'],
        selected: list.filter((one) => one.group === 'g-work').map((one) => one.id),
      };
    case 'cleared':
      return { ...start, q: 'Okon', cleared: true };
    case 'noMatch':
      return { ...start, q: 'Zainab' };
    case 'group':
      return { ...some, sheet: { pick: null, typed: '', tried: false } };
    case 'groupBlank':
      return { ...some, sheet: { pick: null, typed: '', tried: true } };
    case 'newGroup':
      return { ...some, sheet: { pick: NEW_GROUP, typed: 'Cousins', tried: false } };
    case 'newGroupBlank':
      return { ...some, sheet: { pick: NEW_GROUP, typed: '', tried: true } };
    case 'moved': {
      const done = moveMany(list, new Set(SOME), groups, 'g-bride');

      return { ...start, list: done.list, line: done.line };
    }
    case 'movedAlready': {
      const done = moveMany(list, new Set([...SOME, 'emeka']), groups, 'g-bride');

      return { ...start, list: done.list, line: done.line };
    }
    case 'movedRemoved': {
      const done = moveMany(list, new Set([...SOME, 'joaquin']), groups, 'g-bride', ['joaquin']);

      return { ...start, list: done.list, line: done.line };
    }
    case 'remove':
      return { ...start, list: arrived, selected: REMOVING, asking: true };
    case 'removeNoCompanions':
      return { ...start, selected: NO_COMPANIONS, asking: true };
    case 'removeArriving':
      return {
        ...start,
        selected: ARRIVING,
        asking: true,
        arrivals: [
          { id: 'nadia', who: 'guest' },
          { id: 'sophie', who: 'guest' },
        ],
      };
    case 'removeArrivingCompanion':
      return {
        ...start,
        selected: ARRIVING,
        asking: true,
        arrivals: [
          { id: 'nadia', who: 'guest' },
          { id: 'sophie', who: 'companion' },
        ],
      };
    case 'removed': {
      const done = removeMany(arrived, new Set(REMOVING), rowsOf(arrived));

      return { ...start, list: done.list, line: done.line, undo: done.removed };
    }
    case 'removedAll': {
      const done = removeMany(list, new Set(list.map((one) => one.id)), rowsOf(list));

      return { ...start, list: done.list, line: done.line, undo: done.removed };
    }
    case 'removedAllDraft': {
      const done = removeMany(list, new Set(list.map((one) => one.id)));

      return { ...start, event: DRAFT, list: done.list, line: done.line, undo: done.removed };
    }
    case 'removedAllFilteredDraft': {
      const done = removeMany(list, new Set(list.map((one) => one.id)));

      return {
        ...start,
        event: DRAFT,
        list: done.list,
        groupFilters: ['g-work'],
        line: done.line,
        undo: done.removed,
      };
    }
    case 'removedAllFiltered': {
      const work = list.filter((one) => one.group === 'g-work');
      const done = removeMany(work, new Set(work.map((one) => one.id)), rowsOf(work, ['g-work']));

      return {
        ...start,
        list: done.list,
        groupFilters: ['g-work'],
        line: done.line,
        undo: done.removed,
      };
    }
    case 'removedFiltered': {
      const work = list.filter((one) => one.group === 'g-work').map((one) => one.id);
      const done = removeMany(list, new Set(work), rowsOf(list, ['g-work']));

      return {
        ...start,
        list: done.list,
        groupFilters: ['g-work'],
        line: done.line,
        undo: done.removed,
      };
    }
    case 'undone':
      return {
        ...start,
        list: arrived,
        line: { kind: 'undone', guests: removeMany(arrived, new Set(REMOVING)).removed.length },
      };
    case 'nothingRemoved':
      return {
        ...start,
        list: arrivedIn(list, ARRIVED, '18:05'),
        selected: [ARRIVED],
        line: { kind: 'nothingRemoved', stayed: [{ name: 'Kwame Mensah', why: 'arrived' }] },
      };
    case 'nothingRemovedTwelve': {
      const twelve = twelveArrived(list);
      const done = removeMany(twelve.list, new Set(twelve.arrived), rowsOf(twelve.list));

      return { ...start, list: twelve.list, selected: twelve.arrived, line: done.line };
    }
    case 'removedTwelveKept': {
      const twelve = twelveArrived(list);
      const picked = [
        ...twelve.arrived,
        ...list
          .filter((one) => !twelve.arrived.includes(one.id))
          .slice(0, 4)
          .map((one) => one.id),
      ];
      const done = removeMany(twelve.list, new Set(picked), rowsOf(twelve.list));

      return { ...start, list: done.list, line: done.line, undo: done.removed };
    }
    case 'failed':
      return {
        ...some,
        line: { kind: 'failed', action: { kind: 'move', to: { id: 'g-bride' } } },
      };
    case 'over':
      return { ...start, selected: list.map((one) => one.id), pretend: 2140 };
    case 'viewOnly':
      return { ...start, manages: false };
    case 'remind':
      return { ...start, selected: [...NO_REPLY, ...REPLIED, ...UNINVITED] };
    case 'remindNobody': {
      const selected = new Set([...REPLIED, ...UNINVITED]);
      const left = reminderOf(list, selected);

      return { ...start, selected: [...selected], line: { kind: 'nobody', ...left } };
    }
    case 'remindNoMessages':
      return { ...some, messages: false };
    case 'invite':
      return { ...start, list: [...list, WALK_IN], selected: TO_INVITE };
    case 'inviteSix':
      return { ...start, list: [...list, WALK_IN], selected: TO_INVITE, seats: true };
    case 'inviteWalkIns':
      return { ...start, list: [...list, WALK_IN], selected: [WALK_IN.id] };
    case 'invitePaused':
      return { ...start, selected: TO_INVITE.slice(0, 4), status: 'paused' };
    case 'inviteFinished':
      return { ...start, selected: TO_INVITE.slice(0, 4), status: 'ended' };
    case 'remindCantSend': {
      const draft = sampleGuests(DRAFT);

      return {
        ...start,
        event: DRAFT,
        list: draft,
        groups: [],
        selected: draft.slice(0, 4).map((one) => one.id),
      };
    }
  }
}

/** sc-178168 (#182972, #183093, 17 Dec): how far the window moves once a removal empties the event at 320, up or down. It moves only when the card has gone wholly above the window, so nothing but the reserved room shows, as the product's reveal after removal (#7340); a removal that leaves content in view moves nothing (sc-173674). Add guest's foot then rests a gap above the docked line. If that gap would lift the heading past the window's top but heading and Add guest fit without it, the heading's top rests at the window's top instead. Only when they cannot fit at all, as in a Draft, does the heading go above the window. */
export function emptyRevealBy(
  cardFoot: number,
  headingTop: number,
  actionFoot: number,
  dockTop: number,
  gap: number,
): number {
  if (cardFoot > 0) return 0;

  return emptyGuestCardRevealBy(headingTop, actionFoot, dockTop, gap);
}

/** sc-178168 (#187784): how far the window moves once a removal that leaves guests shown has taken the last row, or No guests match, wholly above the window at 320, as the product's reveal after removal (#7340, #7480). No guests match comes to rest with its top at the window's top; the last row with its top at the window's top too, or its foot on the docked line if it is taller than the room above it. Anything still in view moves nothing (sc-173674). */
export function listRevealBy(top: number, foot: number, dockTop: number, panel: boolean): number {
  if (foot > 0 || dockTop <= 0) return 0;

  return panel ? top : Math.max(top, foot - dockTop);
}
