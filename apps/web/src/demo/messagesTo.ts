import { useCallback, useMemo, useRef, useState } from 'react';

import { demoWords } from './demoWords.ts';
import type { ConvoId, MessagesState, Row, Segment } from './messages.ts';
import { NEEDS_SEAT, POPULATION } from './messagesPopulation.ts';
import { TW } from './messagesToWords.ts';
import { MW } from './messagesWords.ts';
import { MEAL_WORDS, asksMeals, readsMeals } from './messagesMeal.ts';
import { type ChooseView, chooseSeedOf, isChooseState } from './messagesChoose.ts';
import { type CountPlan, countPlanOf, opensUnnamed } from './messagesCount.ts';
import { previewCountPlanOf } from './messagesPreviewCount.ts';
import {
  type SeatLang,
  type Seats,
  FAMILY_SEATS,
  SEAT_CONDITIONS,
  SEAT_WORDS,
  holdsSeats,
  savedSeen,
  seatsOf,
} from './messagesSeats.ts';

/** Who gets it (sc-3957): conditions on the event's guests, counted live, saved under a name, and resolved when a message goes. */
export { TW };

const mw = demoWords(MW);
export const READER = 'Folake Adeyemi';
const tw = demoWords(TW);
const NUMBER = new Intl.NumberFormat('en-US');
const COLLATOR = new Intl.Collator('en', { sensitivity: 'base' });

export type Reply = 'coming' | 'notComing' | 'notSure' | 'none';
export type Plain =
  | 'replied'
  | 'notReplied'
  | 'coming'
  | 'notComing'
  | 'notSure'
  | 'mealPending'
  | 'needsSeat'
  | 'invited'
  | 'notInvited'
  | 'hasEmail'
  | 'hasMobile';
export type Condition = Plain | `group:${string}`;
export type Quick = 'coming' | 'notReplied' | 'notInvited';
export type ToPick = Quick | 'who' | 'chosen' | `saved:${string}` | `guest:${string}`;

/** One named guest (sc-3971: Send invitation on a guest), with what Guests knows of them. */
export interface OneGuest {
  id: string;
  name: string;
  greetAs: string | null;
  email: boolean;
  mobile: boolean;
  invited: string | null;
  /** Why a text cannot go to their mobile number, when it cannot. */
  noText?: string;
}

export type Audience =
  | { kind: 'all' }
  | { kind: 'who'; conditions: readonly Condition[]; pick?: ToPick; chosen?: readonly string[] }
  | { kind: 'guest'; guest: OneGuest };

export interface Group {
  id: string;
  name: string;
  deleted?: boolean;
}

export interface Saved {
  id: string;
  name: string;
  conditions: readonly Condition[];
}

export interface Book {
  groups: readonly Group[];
  saved: readonly Saved[];
}

export interface SampleGuest {
  name: string;
  reply: Reply;
  invited: boolean;
  group: string | null;
  email: boolean;
  mobile: boolean;
  /** They replied for a party in which somebody coming can still choose a meal (sc-216614). */
  mealPending?: boolean;
}

export const NO_GROUP = 'none';
export const NAME_MOST = 60;
export const SAVED_MOST = 20;

export const GROUPS: readonly Group[] = [
  { id: 'family', name: 'Family' },
  { id: 'oldSchool', name: 'Old school friends' },
  { id: 'work', name: 'Work' },
];

export const SAVED: readonly Saved[] = [
  { id: 'comingMobile', name: 'Coming, with a mobile', conditions: ['coming', 'hasMobile'] },
  { id: 'elodie', name: 'Elodie’s friends', conditions: ['group:oldSchool'] },
  {
    id: 'familyNoReply',
    name: 'Family who haven’t replied',
    conditions: ['group:family', 'notReplied'],
  },
  { id: 'noReply', name: 'No reply yet', conditions: ['notReplied'] },
  { id: 'workEmail', name: 'Work, has an email', conditions: ['group:work', 'hasEmail'] },
];

export const BOOK: Book = { groups: GROUPS, saved: SAVED };

/** Who To counts from: Messages' own 142, or an invitation's 156 (sc-3971). */
export interface World {
  all: number;
  matches: (conditions: readonly Condition[], groups: readonly Group[]) => SampleGuest[];
}

const PLAIN: Record<Plain, { word: string; line: string | null }> = {
  replied: { word: TW.hasReplied, line: TW.hasRepliedLine },
  notReplied: { word: MW.hasntReplied, line: TW.hasntRepliedLine },
  coming: { word: MW.isComing, line: TW.isComingLine },
  notComing: { word: TW.isntComing, line: TW.isntComingLine },
  notSure: { word: TW.notSureYet, line: TW.notSureYetLine },
  mealPending: { word: MEAL_WORDS.en.option, line: null },
  needsSeat: { word: SEAT_WORDS.en.needsSeat, line: null },
  invited: { word: TW.invited, line: TW.invitedLine },
  notInvited: { word: TW.notYetInvited, line: TW.notYetInvitedLine },
  hasEmail: { word: TW.hasEmail, line: TW.hasEmailLine },
  hasMobile: { word: TW.hasMobile, line: TW.hasMobileLine },
};

export const ADDABLE: readonly (Plain | 'group')[] = [
  'replied',
  'notReplied',
  'coming',
  'notComing',
  'notSure',
  'mealPending',
  'needsSeat',
  'group',
  'invited',
  'notInvited',
  'hasEmail',
  'hasMobile',
];

export const CONDITIONS: readonly Condition[] = ADDABLE.filter(
  (kind): kind is Plain => kind !== 'group',
);
export const COMING: Audience = { kind: 'who', conditions: ['coming'], pick: 'coming' };
export const NOT_REPLIED: Audience = {
  kind: 'who',
  conditions: ['notReplied'],
  pick: 'notReplied',
};

export function isGroup(condition: Condition): condition is `group:${string}` {
  return condition.startsWith('group:');
}

function groupIdOf(condition: `group:${string}`): string {
  return condition.slice('group:'.length);
}

export function addWord(kind: Plain | 'group', lang: SeatLang = 'en'): string {
  if (kind === 'mealPending') return MEAL_WORDS[lang].option;
  if (kind === 'needsSeat') return SEAT_WORDS[lang].needsSeat;

  return kind === 'group' ? TW.isInGroup : PLAIN[kind].word;
}

/** What a condition means, under its name; the meal and the seating one's names say it all (pm, #217279). */
export function addLine(kind: Plain | 'group'): string | null {
  return kind === 'group' ? TW.isInGroupLine : PLAIN[kind].line;
}

export function conditionWord(
  condition: Condition,
  groups: readonly Group[],
  lang: SeatLang = 'en',
): string {
  if (!isGroup(condition)) return addWord(condition, lang);

  const id = groupIdOf(condition);

  if (id === NO_GROUP) return tw.filled(TW.inGroup, { group: TW.noGroup });

  const group = groups.find((each) => each.id === id);
  const name = group?.name ?? id;

  return tw.filled(TW.inGroup, {
    group: group?.deleted === true ? tw.filled(TW.deletedGroup, { group: name }) : name,
  });
}

/** The deleted groups a set of conditions names: each matches nobody (Decided, 26 Oct). */
export function deletedIn(conditions: readonly Condition[], groups: readonly Group[]): Group[] {
  return conditions
    .filter(isGroup)
    .map((condition) => groups.find((group) => group.id === groupIdOf(condition)))
    .filter((group): group is Group => group?.deleted === true);
}

function groupOf(guest: SampleGuest, groups: readonly Group[]): string | null {
  const group = groups.find((each) => each.id === guest.group);

  return group == null || group.deleted === true ? null : group.id;
}

function matches(guest: SampleGuest, condition: Condition, groups: readonly Group[]): boolean {
  switch (condition) {
    case 'replied':
      return guest.reply !== 'none';
    case 'notReplied':
      return guest.invited && guest.reply === 'none';
    case 'coming':
    case 'notComing':
    case 'notSure':
      return guest.reply === condition;
    case 'mealPending':
      return guest.mealPending === true;
    case 'needsSeat':
      return NEEDS_SEAT.has(guest.name);
    case 'invited':
      return guest.invited;
    case 'notInvited':
      return !guest.invited;
    case 'hasEmail':
      return guest.email;
    case 'hasMobile':
      return guest.mobile;
    default: {
      const id = groupIdOf(condition);
      const group = groups.find((each) => each.id === id);

      if (id === NO_GROUP) return groupOf(guest, groups) == null;
      if (group == null || group.deleted === true) return false;

      return groupOf(guest, groups) === id;
    }
  }
}

export function whoMatches(
  conditions: readonly Condition[],
  groups: readonly Group[],
): SampleGuest[] {
  if (conditions.length === 0) return [];

  return POPULATION.filter((guest) =>
    conditions.every((condition) => matches(guest, condition, groups)),
  ).sort((a, b) => COLLATOR.compare(a.name, b.name));
}

export const MESSAGES_WORLD: World = { all: POPULATION.length, matches: whoMatches };

const waitedOn = (guest: SampleGuest): boolean => guest.invited && guest.reply === 'none';

/** The same event once everyone invited has replied (sc-203614). */
export const REPLIED_WORLD: World = {
  all: POPULATION.filter((guest) => !waitedOn(guest)).length,
  matches: (conditions, groups) =>
    whoMatches(conditions, groups).filter((guest) => !waitedOn(guest)),
};

/** The same event once nobody is coming any more (sc-204243). */
const NOBODY_COMING_WORLD: World = {
  all: POPULATION.length,
  matches: (conditions, groups) =>
    whoMatches(conditions, groups).filter((guest) => guest.reply !== 'coming'),
};

/** The same event with nobody left to seat, or with no seating plan (sc-216615). */
const SEATED_WORLD: World = {
  all: POPULATION.length,
  matches: (conditions, groups) =>
    conditions.includes('needsSeat') ? [] : whoMatches(conditions, groups),
};

export function worldOf(state: MessagesState | null): World {
  switch (state) {
    case 'countPendingNobody':
    case 'countNobody':
    case 'countSwitched':
    case 'countFailedNobody':
      return REPLIED_WORLD;
    case 'editCountPendingNobody':
    case 'editCountNobody':
    case 'editCountFailedNobody':
      return NOBODY_COMING_WORLD;
    case 'seatNobody':
    case 'seatNoPlan':
      return SEATED_WORLD;
    default:
      return MESSAGES_WORLD;
  }
}

export function countIn(
  conditions: readonly Condition[],
  groups: readonly Group[],
  world: World = MESSAGES_WORLD,
): number | null {
  return conditions.length === 0 ? null : world.matches(conditions, groups).length;
}

export function countOf(
  audience: Audience,
  groups: readonly Group[],
  world: World = MESSAGES_WORLD,
): number | null {
  if (audience.kind === 'guest') return 1;
  if (audience.kind === 'who' && audience.pick === 'chosen') return audience.chosen?.length ?? 0;

  return audience.kind === 'all' ? world.all : countIn(audience.conditions, groups, world);
}

export function channelsOf(guest: SampleGuest): string {
  const has = [guest.email && TW.emailAddress, guest.mobile && TW.mobileNumber].filter(
    (word): word is string => word !== false,
  );

  return has.length === 0 ? TW.noChannels : has.join(' · ');
}

export function countWords(count: number | null): string {
  return count == null ? '' : count === 0 ? MW.nobodyMatches : mw.many('guests', count);
}

export function savedInOrder(saved: readonly Saved[]): Saved[] {
  return [...saved].sort((a, b) => COLLATOR.compare(a.name, b.name));
}

export function savedOf(book: Book, pick: ToPick | 'all'): Saved | null {
  if (!pick.startsWith('saved:')) return null;

  return book.saved.find((one) => `saved:${one.id}` === pick) ?? null;
}

export function pickOf(audience: Audience, book: Book): ToPick | 'all' {
  if (audience.kind === 'all') return 'all';
  if (audience.kind === 'guest') return `guest:${audience.guest.id}`;

  const pick = audience.pick ?? 'who';

  return pick.startsWith('saved:') && savedOf(book, pick) == null ? 'who' : pick;
}

export function isQuick(pick: ToPick | 'all'): pick is Quick {
  return pick === 'coming' || pick === 'notReplied' || pick === 'notInvited';
}

export function quickWord(pick: Quick): string {
  return pick === 'coming' ? TW.coming : pick === 'notReplied' ? MW.hasntReplied : TW.notYetInvited;
}

function pickConditions(pick: ToPick | 'all', book: Book): readonly Condition[] | null {
  if (isQuick(pick)) return [pick];

  return savedOf(book, pick)?.conditions ?? null;
}

/** The message's own copy of its conditions differs from where it was picked: this message only. */
export function changedFrom(audience: Audience, book: Book): boolean {
  if (audience.kind !== 'who') return false;

  const from = pickConditions(pickOf(audience, book), book);

  return (
    from != null &&
    (from.length !== audience.conditions.length ||
      !from.every((condition) => audience.conditions.includes(condition)))
  );
}

export function audienceWords(audience: Audience, groups: readonly Group[]): string {
  if (audience.kind === 'all') return MW.allGuests;
  if (audience.kind === 'guest') return audience.guest.name;
  if (audience.pick === 'chosen') return MW.chooseGuests;

  return [MW.guestsWho, audience.conditions.map((one) => conditionWord(one, groups)).join(' · ')]
    .filter(Boolean)
    .join(' ');
}

/** A sending or sent conversation's row, as the product builds it: its audience, who sent it, how, then its status (pm, 13 Dec, on sc-144027). */
export function sentLine(
  to: Audience | string,
  groups: readonly Group[],
  channels: readonly string[],
  status: string,
): string {
  return [
    typeof to === 'string' ? to : toLine(to, groups),
    READER,
    ...(channels.length === 0 ? [] : [mw.listed(channels)]),
    status,
  ].join(' · ');
}

export function toLine(audience: Audience, groups: readonly Group[]): string {
  if (audience.kind === 'all') return MW.toAll;
  if (audience.kind === 'who' && audience.pick === 'chosen') return MW.toChosen;

  return mw.filled(MW.toAudience, { audience: audienceWords(audience, groups) });
}

/** The To chip: a quick pick as "Coming · 96", a saved audience by its name, one guest by theirs, else Guests who… with its count; the name alone while the count is not known. */
export function chipWords(
  audience: Audience,
  book: Book,
  world: World = MESSAGES_WORLD,
  count: number | null = countOf(audience, book.groups, world),
): string {
  if (audience.kind === 'all') return `${MW.allGuests} · ${NUMBER.format(world.all)}`;
  if (audience.kind === 'guest') return audience.guest.name;
  if (audience.pick === 'chosen') {
    const chosen = audience.chosen?.length ?? 0;

    return chosen === 0 ? MW.chooseGuests : `${MW.chooseGuests} · ${NUMBER.format(chosen)}`;
  }

  const pick = pickOf(audience, book);
  const kept = !changedFrom(audience, book);

  if (kept && isQuick(pick))
    return count == null ? quickWord(pick) : `${quickWord(pick)} · ${NUMBER.format(count)}`;

  const lead = (kept ? savedOf(book, pick)?.name : null) ?? MW.guestsWho;

  return count == null ? lead : `${lead} · ${countWords(count)}`;
}

/** The message keeps the meal condition, and its reader can no longer use it: nobody is counted, named or sent to (sc-216614). */
export function mealLost(audience: Audience | undefined, meals: boolean): boolean {
  return (
    !meals &&
    audience?.kind === 'who' &&
    audience.pick !== 'chosen' &&
    asksMeals(audience.conditions)
  );
}

/** The saved audiences this reader can use: without meal access, none that asks for it. */
export function usable(book: Book, meals: boolean): Book {
  return meals ? book : { ...book, saved: book.saved.filter((one) => !asksMeals(one.conditions)) };
}

/** To with no guest chosen, or no condition added yet. */
export function nobodyIn(audience: Audience): boolean {
  if (audience.kind !== 'who') return false;

  return audience.pick === 'chosen'
    ? (audience.chosen ?? []).length === 0
    : audience.conditions.length === 0;
}

/** Whether both are the same guests, whatever To calls them: a name kept for the conditions changes nobody. */
export function sameGuests(one: Audience, other: Audience): boolean {
  if (one.kind === 'guest' && other.kind === 'guest') return one.guest.name === other.guest.name;
  if (one.kind !== 'who' || other.kind !== 'who') return one.kind === other.kind;
  if ((one.pick === 'chosen') !== (other.pick === 'chosen')) return false;

  const partsOf = (to: typeof one) =>
    [...new Set<string>(to.pick === 'chosen' ? to.chosen : to.conditions)].sort().join('|');

  return partsOf(one) === partsOf(other);
}

/** Refused for nobody only on a known zero: pass null while the count is not known. */
export function refusalOf(
  audience: Audience,
  groups: readonly Group[],
  count: number | null = countOf(audience, groups),
): string | null {
  if (audience.kind !== 'who' || audience.pick === 'chosen') return null;
  if (audience.conditions.length === 0) return MW.noCondition;

  const gone = deletedIn(audience.conditions, groups)[0];

  if (gone != null) return tw.filled(TW.deletedSend, { group: gone.name });

  return count === 0 ? MW.nobodyLine : null;
}

export function nameLength(name: string): number {
  return [...name.trim()].length;
}

export function nameCount(name: string): string {
  return tw.filled(TW.nameCount, { count: nameLength(name), most: NAME_MOST });
}

function folded(name: string): string {
  return name.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('en');
}

/** A group name's rules (sc-3775): required, at most 60, and no other saved audience's name, ignoring case and accents. */
export function nameRefusal(name: string, saved: readonly Saved[], self?: string): string | null {
  if (name.trim() === '') return TW.nameBlank;
  if (nameLength(name) > NAME_MOST) return TW.nameLong;

  const taken = saved.find((one) => one.id !== self && folded(one.name) === folded(name));

  return taken == null ? null : tw.filled(TW.nameTaken, { name: taken.name });
}

export function saveRefusal(name: string, book: Book): string | null {
  return nameRefusal(name, book.saved) ?? (book.saved.length >= SAVED_MOST ? TW.full : null);
}

export function withSaved(
  book: Book,
  name: string,
  conditions: readonly Condition[],
): { book: Book; id: string } {
  let n = book.saved.length + 1;

  while (book.saved.some((one) => one.id === `audience${n}`)) n += 1;

  const id = `audience${n}`;

  return { book: { ...book, saved: [...book.saved, { id, name: name.trim(), conditions }] }, id };
}

export function withName(book: Book, id: string, name: string): Book {
  return {
    ...book,
    saved: book.saved.map((one) => (one.id === id ? { ...one, name: name.trim() } : one)),
  };
}

export function without(book: Book, id: string): Book {
  return { ...book, saved: book.saved.filter((one) => one.id !== id) };
}

export const LONG_NAME = 'Everyone on the bride’s side who hasn’t replied, with mobiles';
/** The most Name this audience takes, 60 characters, for the To row at 1024 px (sc-162660). */
export const LONGEST_NAME = 'Everyone on the bride’s side who hasn’t replied, with mobile';
const LONGEST: Saved = {
  id: 'longest',
  name: LONGEST_NAME,
  conditions: ['notReplied', 'hasMobile'],
};
export const TAKEN_NAME = 'élodie’s friends';
export const NEW_NAME = 'Reminder: Family, no reply';

const WHO_MANY: readonly Condition[] = ['notReplied', 'group:family'];
const FAMILY_REMINDER: Saved = { id: 'familyReminder', name: NEW_NAME, conditions: WHO_MANY };

const MEAL_FAMILY: Saved = {
  id: 'mealFamily',
  name: 'Family, meal still to choose',
  conditions: ['mealPending', 'group:family'],
};

const MORE_SAVED: readonly Saved[] = (
  [
    ['Coming, Family', ['coming', 'group:family']],
    ['Coming, Old school friends', ['coming', 'group:oldSchool']],
    ['Coming, Work', ['coming', 'group:work']],
    ['Coming, with an email', ['coming', 'hasEmail']],
    ['Family', ['group:family']],
    ['Has replied', ['replied']],
    ['Hasn’t replied, with an email', ['notReplied', 'hasEmail']],
    ['Invited', ['invited']],
    ['Isn’t coming', ['notComing']],
    ['No group', ['group:none']],
    ['Not sure yet', ['notSure']],
    ['Not sure, with a mobile', ['notSure', 'hasMobile']],
    ['Not yet invited', ['notInvited']],
    ['Old school friends', ['group:oldSchool']],
    ['Work', ['group:work']],
  ] as const
).map(([name, conditions], index) => ({ id: `more${index + 1}`, name, conditions }));

export function bookOf(state: MessagesState | null): Book {
  switch (state) {
    case 'whoRenamed':
      return {
        ...BOOK,
        groups: GROUPS.map((one) =>
          one.id === 'family' ? { ...one, name: 'Bride’s family' } : one,
        ),
      };
    case 'whoDeleted':
      return {
        ...BOOK,
        groups: GROUPS.map((one) => (one.id === 'family' ? { ...one, deleted: true } : one)),
      };
    case 'saveFull':
      return { ...BOOK, saved: [...SAVED, ...MORE_SAVED] };
    case 'saved':
      return { ...BOOK, saved: [...SAVED, FAMILY_REMINDER] };
    case 'toRowSaved':
      return { ...BOOK, saved: [...SAVED, LONGEST] };
    case 'mealGroup':
    case 'mealNoAccess':
    case 'mealLost':
    case 'mealLostSend':
      return { ...BOOK, saved: [...SAVED, MEAL_FAMILY] };
    case 'seatOption':
    case 'seatPicked':
    case 'seatSaved':
    case 'seatLosing':
    case 'seatNoAccess':
    case 'seatLost':
    case 'seatLostSend':
      return { ...BOOK, saved: [...SAVED, FAMILY_SEATS] };
    case 'renamed':
      return withName(BOOK, 'elodie', 'Élodie’s friends');
    case 'deletedPicked':
      return without(BOOK, 'comingMobile');
    default:
      return BOOK;
  }
}

export type SentToId = 'replyBy' | 'reminder' | 'mealReminder' | 'seats';

export const SENT_TO: readonly SentToId[] = ['seats', 'mealReminder', 'reminder', 'replyBy'];
const REPLY_SENDS: readonly SentToId[] = ['reminder', 'replyBy'];

export type ToSeed =
  | { kind: 'compose'; to: Audience; open: boolean }
  | { kind: 'convo'; id: ConvoId; more: readonly ConvoId[]; untold?: boolean };

const writing = (conditions: readonly Condition[], pick: ToPick = 'who', open = true): ToSeed => ({
  kind: 'compose',
  to: { kind: 'who', conditions, pick },
  open,
});

export function toSeedOf(state: MessagesState | null): ToSeed | null {
  switch (state) {
    case 'whoAdded':
    case 'whoCounting':
      return writing(['coming', 'hasMobile'], 'coming');
    case 'whoNone':
      return writing([]);
    case 'whoNoneSend':
      return writing([], 'who', false);
    case 'whoMany':
    case 'seeWho':
    case 'saveName':
    case 'saveBlank':
    case 'saveLong':
    case 'saveTaken':
    case 'saveFull':
      return writing(WHO_MANY);
    case 'whoGroup':
      return writing(['notReplied']);
    case 'whoNobody':
      return writing(['group:family', 'group:work']);
    case 'whoRenamed':
    case 'whoDeleted':
      return writing(['group:family', 'notReplied'], 'saved:familyNoReply');
    case 'saved':
      return writing(WHO_MANY, 'saved:familyReminder');
    case 'savedChanged':
      return writing(['coming', 'hasEmail'], 'saved:comingMobile');
    case 'toRowAll':
      return { kind: 'compose', to: { kind: 'all' }, open: false };
    case 'toRowSaved':
      return writing(LONGEST.conditions, 'saved:longest', false);
    case 'audienceMenu':
    case 'rename':
    case 'renamed':
    case 'deleteAsk':
      return writing(['coming'], 'coming');
    case 'deletedPicked':
      return writing(['coming', 'hasMobile']);
    case 'noManage':
      return { kind: 'convo', id: 'ines', more: [], untold: true };
    case 'resolvedRow':
      return { kind: 'convo', id: 'replyBy', more: REPLY_SENDS };
    case 'nobodyDue':
      return { kind: 'convo', id: 'reminder', more: REPLY_SENDS };
    case 'mealOption':
      return writing([]);
    case 'mealSeeWho':
      return writing(['mealPending']);
    case 'mealGroup':
      return writing(MEAL_FAMILY.conditions, 'saved:mealFamily');
    case 'mealNobody':
      return writing(['mealPending', 'group:work']);
    case 'mealNoAccess':
      return writing(['coming']);
    case 'mealLost':
      return writing(MEAL_FAMILY.conditions);
    case 'mealLostSend':
      return writing(MEAL_FAMILY.conditions, 'who', false);
    case 'mealNobodyDue':
      return { kind: 'convo', id: 'mealReminder', more: ['mealReminder'] };
    case 'seatOption':
      return writing([]);
    case 'seatPicked':
    case 'seatNobody':
    case 'seatNoPlan':
      return writing(SEAT_CONDITIONS);
    case 'seatSaved':
      return writing(FAMILY_SEATS.conditions, 'saved:familySeats');
    case 'seatNoAccess':
      return writing(['coming']);
    case 'seatLosing':
    case 'seatLost':
      return writing(FAMILY_SEATS.conditions);
    case 'seatLostSend':
      return writing(FAMILY_SEATS.conditions, 'who', false);
    case 'seatNobodyDue':
      return { kind: 'convo', id: 'seats', more: ['seats', 'replyBy'] };
    default:
      return null;
  }
}

export interface ToView {
  adding: 'top' | 'group' | null;
  seeing: boolean;
  counting: boolean;
  saveRefused: boolean;
  saving: { name: string; wrong: string | null } | null;
  menu: string | null;
  renaming: { id: string; name: string; wrong: string | null } | null;
  deleting: string | null;
  said: string | null;
  first: string | null;
  choose: ChooseView | null;
}

const VIEW: ToView = {
  adding: null,
  seeing: false,
  counting: false,
  saveRefused: false,
  saving: null,
  menu: null,
  renaming: null,
  deleting: null,
  said: null,
  first: null,
  choose: null,
};

export function viewOf(state: MessagesState | null, book: Book): ToView {
  const saving = (name: string, wrong: string | null): ToView => ({
    ...VIEW,
    saving: { name, wrong },
    first: 'name',
  });

  if (isChooseState(state)) {
    const seed = chooseSeedOf(state);

    return seed.open ? { ...VIEW, choose: seed.view } : VIEW;
  }

  switch (state) {
    case 'whoNone':
      return { ...VIEW, saveRefused: true, first: 'save' };
    case 'whoGroup':
      return { ...VIEW, adding: 'group', first: 'add-item' };
    case 'mealOption':
      return { ...VIEW, adding: 'top', first: 'add-mealPending' };
    case 'mealNoAccess':
      return { ...VIEW, adding: 'top', first: 'add-notSure' };
    case 'mealSeeWho':
    case 'mealGroup':
      return { ...VIEW, seeing: true, first: 'see' };
    case 'mealNobody':
    case 'mealLost':
      return { ...VIEW, first: 'add' };
    case 'whoCounting':
      return { ...VIEW, counting: true, first: 'add' };
    case 'seatOption':
      return { ...VIEW, adding: 'top', first: 'add-seats' };
    case 'seatNoAccess':
      return { ...VIEW, adding: 'top', first: 'add-group' };
    case 'seatPicked':
      return { ...VIEW, seeing: true, first: 'see' };
    case 'seatSaved':
    case 'seatNobody':
    case 'seatNoPlan':
    case 'seatLosing':
    case 'seatLost':
      return { ...VIEW, first: 'add' };
    case 'seeWho':
      return { ...VIEW, seeing: true, first: 'see' };
    case 'saveName':
      return saving('', null);
    case 'saveBlank':
      return saving('', saveRefusal('', book));
    case 'saveLong':
      return saving(LONG_NAME, saveRefusal(LONG_NAME, book));
    case 'saveTaken':
      return saving(TAKEN_NAME, saveRefusal(TAKEN_NAME, book));
    case 'saveFull':
      return saving(NEW_NAME, saveRefusal(NEW_NAME, book));
    case 'saved':
      return { ...VIEW, said: tw.filled(TW.savedSaid, { name: NEW_NAME }) };
    case 'audienceMenu':
      return { ...VIEW, menu: 'comingMobile', first: 'menu-item' };
    case 'rename':
      return {
        ...VIEW,
        renaming: { id: 'elodie', name: 'Elodie’s friends', wrong: null },
        first: 'rename',
      };
    case 'renamed':
      return {
        ...VIEW,
        said: tw.filled(TW.renamedSaid, { name: 'Élodie’s friends' }),
        first: 'more:elodie',
      };
    case 'deleteAsk':
      return { ...VIEW, deleting: 'comingMobile', first: 'keep' };
    case 'deletedPicked':
      return { ...VIEW, said: tw.filled(TW.deletedSaid, { name: 'Coming, with a mobile' }) };
    default:
      return VIEW;
  }
}

export function refusedFirst(
  state: MessagesState | null,
  audience: Audience | undefined,
  groups: readonly Group[],
  lang: SeatLang = 'en',
): string | null {
  if (audience == null) return null;
  if (state === 'seatLostSend') return SEAT_WORDS[lang].refused;

  return state === 'whoNoneSend' || state === 'whoNobody' || state === 'whoDeleted'
    ? refusalOf(audience, groups)
    : null;
}

export const SENT_TO_MESSAGES: Record<
  SentToId,
  {
    subject: string;
    body: readonly Segment[];
    to: Audience;
    channels: readonly string[];
    day: string;
    row: string;
    at: string;
  }
> = {
  replyBy: {
    subject: 'Please reply by Friday',
    body: [
      { kind: 'token', token: 'greeting' },
      { kind: 'text', text: ', please reply by Friday so we can plan the tables.' },
    ],
    to: { kind: 'who', conditions: ['notReplied', 'group:family'], pick: 'who' },
    channels: [MW.email, MW.sms],
    day: 'Thu, Oct 29',
    row: 'Oct 29',
    at: '10:00',
  },
  reminder: {
    subject: 'Reply reminder',
    body: [
      { kind: 'token', token: 'greeting' },
      { kind: 'text', text: ', a reminder to reply on your page by Friday.' },
    ],
    to: { kind: 'who', conditions: ['group:work', 'notReplied'], pick: 'who' },
    channels: [MW.email, MW.sms],
    day: 'Fri, Oct 30',
    row: 'Oct 30',
    at: '09:00',
  },
  mealReminder: {
    subject: 'Choose your meals',
    body: [
      { kind: 'token', token: 'greeting' },
      { kind: 'text', text: ', please choose your meals on your page by Friday.' },
    ],
    to: { kind: 'who', conditions: ['mealPending'], pick: 'who' },
    channels: [MW.email, MW.sms],
    day: 'Fri, Oct 30',
    row: 'Oct 30',
    at: '09:00',
  },
  seats: {
    subject: 'Your table',
    body: [
      { kind: 'token', token: 'greeting' },
      { kind: 'text', text: ', we are still finding seats for your party.' },
    ],
    to: { kind: 'who', conditions: SEAT_CONDITIONS, pick: 'who' },
    channels: [MW.email, MW.sms],
    day: 'Fri, Oct 30',
    row: 'Oct 30',
    at: '12:00',
  },
};

/** Its conditions matched nobody when it went, so it sent nothing. */
export function matchedNobody(id: SentToId): boolean {
  return id !== 'replyBy';
}

export const REPLY_BY_SEEN = 4;

export function isSentTo(id: string): id is SentToId {
  return (SENT_TO as readonly string[]).includes(id);
}

export function resolvedCount(id: SentToId): number {
  return matchedNobody(id) ? 0 : (countOf(SENT_TO_MESSAGES[id].to, GROUPS) ?? 0);
}

export function sentToHead(id: SentToId, groups: readonly Group[]): string {
  const message = SENT_TO_MESSAGES[id];

  return matchedNobody(id)
    ? toLine(message.to, groups)
    : `${toLine(message.to, groups)} · ${NUMBER.format(resolvedCount(id))}`;
}

export function sentToRow(id: SentToId, groups: readonly Group[]): Row {
  const message = SENT_TO_MESSAGES[id];
  const count = resolvedCount(id);

  return {
    id,
    title: message.subject,
    line: matchedNobody(id)
      ? `${tw.filled(TW.nobodyDueRow, { time: message.at })} · ${TW.sentNothing}`
      : sentLine(
          message.to,
          groups,
          message.channels,
          mw.filled(MW.reached, { count, total: count }),
        ),
    when: message.row,
    lead: { kind: 'many' },
    tag: null,
    fresh: false,
  };
}

export interface ToApi {
  state: MessagesState | null;
  /** Without meal access, less the saved audiences that ask for it; `everySaved` keeps them, for what is saved next. */
  book: Book;
  everySaved: Book;
  meals: boolean;
  setBook: (change: (book: Book) => Book) => void;
  manage: boolean;
  view: () => ToView;
  addresses: boolean;
  world: World;
  plan: CountPlan | null;
  /** Whether New message, Send invitations or Edit opens with To already counted, as a state's link shows it. */
  countedAtOpen: () => boolean;
  unnamedAtOpen: boolean;
  everyoneReplied: () => void;
  refused: (audience: Audience | undefined, lang?: SeatLang) => string | null;
  seats: Seats;
  /** To holds the seating condition and this person cannot see seating: nobody is counted, named or sent to. */
  seatsLost: (audience: Audience | undefined) => boolean;
  /** An audience check: where seating access has gone since, it finds so. True when it refuses. */
  checkSeats: (audience: Audience) => boolean;
  viewed: () => void;
}

/** The event's groups and saved audiences, kept in the page's memory only; nothing is sent. */
export function useTo(state: MessagesState | null, writing: boolean): ToApi {
  const [kept, setBook] = useState(() => bookOf(state));
  const shown = useRef(false);
  const [seeded] = useState(writing);
  const [allReplied, setAllReplied] = useState(false);
  const [seats, setSeats] = useState(() => seatsOf(state));
  const view = useCallback(() => (shown.current ? VIEW : viewOf(state, bookOf(state))), [state]);
  const refused = useCallback(
    (audience: Audience | undefined, lang?: SeatLang) =>
      shown.current ? null : refusedFirst(state, audience, bookOf(state).groups, lang),
    [state],
  );
  const countedAtOpen = useCallback(() => seeded && !shown.current, [seeded]);
  const viewed = useCallback(() => {
    shown.current = true;
  }, []);

  const book = useMemo(() => ({ ...kept, saved: savedSeen(kept.saved, seats) }), [kept, seats]);

  return {
    state,
    book: usable(book, readsMeals(state)),
    everySaved: kept,
    meals: readsMeals(state),
    setBook,
    manage:
      state !== 'noManage' &&
      state !== 'stoppedNoManage' &&
      state !== 'readOnly' &&
      state !== 'manyDoneReadOnly',
    view,
    addresses: state !== 'chooseNoAddresses',
    world: allReplied ? REPLIED_WORLD : worldOf(state),
    plan: allReplied ? null : (countPlanOf(state) ?? previewCountPlanOf(state)),
    countedAtOpen,
    unnamedAtOpen: opensUnnamed(state),
    everyoneReplied: () => setAllReplied(true),
    refused,
    seats,
    seatsLost: (audience) => seats === 'none' && holdsSeats(audience),
    checkSeats: (audience) => {
      if (seats === 'open' || !holdsSeats(audience)) return false;
      setSeats('none');

      return true;
    },
    viewed,
  };
}
