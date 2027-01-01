import {
  MEAL_TO_STATES,
  MEAL_WORDS,
  type MealLanguage,
  type MealToState,
  asksMeals,
  isMealToState,
  mealStateOf,
} from './MealCondition.ts';
import {
  BOOK,
  type Book,
  type Condition,
  type Flag,
  GROUPS,
  type Group,
  LONG_NAME,
  MEAL_FAMILY,
  MORE_SAVED,
  NEW_NAME,
  NO_GROUP,
  PICKABLE,
  POPULATION,
  type Pickable,
  type Plain,
  SAVED,
  type SampleGuest,
  type Saved,
  TAKEN_NAME,
  folded,
  idOf,
  pickables,
  pickedOf,
} from './ToSample.ts';
import { CHW, TW, filled, guests } from './ToWords.ts';

/** Who gets it, in the app (sc-31556 over sc-3957 and sc-3942): conditions on the event's guests, counted live, saved under a name, and resolved when a message goes. */
export type Quick = 'coming' | 'notReplied';
export type ToPick = Quick | 'who' | 'chosen' | `saved:${string}`;
export type Base = 'all' | Quick;

export type Audience =
  | { kind: 'all' }
  | { kind: 'who'; conditions: readonly Condition[]; pick: ToPick; chosen?: readonly string[] };

export const NAME_MOST = 60;
export const SAVED_MOST = 20;
export const COUNTING_MS = 600;
export const QUICKS: readonly Quick[] = ['coming', 'notReplied'];
const BY_NAME = new Intl.Collator('en', { sensitivity: 'base' });

const PLAIN: Record<Plain, { word: string; line: string | null }> = {
  replied: { word: TW.hasReplied, line: TW.hasRepliedLine },
  notReplied: { word: TW.hasntReplied, line: TW.hasntRepliedLine },
  coming: { word: TW.isComing, line: TW.isComingLine },
  notComing: { word: TW.isntComing, line: TW.isntComingLine },
  notSure: { word: TW.notSureYet, line: TW.notSureYetLine },
  mealPending: { word: MEAL_WORDS.en.option, line: null },
  invited: { word: TW.invited, line: TW.invitedLine },
  notInvited: { word: TW.notYetInvited, line: TW.notYetInvitedLine },
  hasEmail: { word: TW.hasEmail, line: TW.hasEmailLine },
  hasMobile: { word: TW.hasMobile, line: TW.hasMobileLine },
};

export type Addable = Plain | 'group';

export const ADDABLE: readonly Addable[] = [
  'replied',
  'notReplied',
  'coming',
  'notComing',
  'notSure',
  'mealPending',
  'group',
  'invited',
  'notInvited',
  'hasEmail',
  'hasMobile',
];

export function isGroup(condition: Condition): condition is `group:${string}` {
  return condition.startsWith('group:');
}

function groupIdOf(condition: `group:${string}`): string {
  return condition.slice('group:'.length);
}

export function addWord(kind: Addable, language: MealLanguage = 'en'): string {
  if (kind === 'mealPending') return MEAL_WORDS[language].option;

  return kind === 'group' ? TW.isInGroup : PLAIN[kind].word;
}

export function addLine(kind: Addable): string | null {
  return kind === 'group' ? TW.isInGroupLine : PLAIN[kind].line;
}

export function conditionWord(
  condition: Condition,
  groups: readonly Group[],
  language: MealLanguage = 'en',
): string {
  if (!isGroup(condition)) return addWord(condition, language);
  const id = groupIdOf(condition);
  if (id === NO_GROUP) return filled(TW.inGroup, { group: TW.noGroup });
  const group = groups.find((each) => each.id === id);
  const name = group?.name ?? id;

  return filled(TW.inGroup, {
    group: group?.deleted === true ? filled(TW.deletedGroup, { group: name }) : name,
  });
}

export function conditionsLine(
  conditions: readonly Condition[],
  groups: readonly Group[],
  language: MealLanguage = 'en',
): string {
  return conditions.map((one) => conditionWord(one, groups, language)).join(' · ');
}

export function deletedIn(conditions: readonly Condition[], groups: readonly Group[]): Group[] {
  return conditions
    .filter(isGroup)
    .map((condition) => groups.find((group) => group.id === groupIdOf(condition)))
    .filter((group): group is Group => group?.deleted === true);
}

function liveGroupOf(guest: SampleGuest, groups: readonly Group[]): string | null {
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
      if (id === NO_GROUP) return liveGroupOf(guest, groups) == null;
      const group = groups.find((each) => each.id === id);
      if (group == null || group.deleted === true) return false;

      return liveGroupOf(guest, groups) === id;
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
  ).sort((a, b) => BY_NAME.compare(a.name, b.name));
}

export function countIn(conditions: readonly Condition[], groups: readonly Group[]): number | null {
  return conditions.length === 0 ? null : whoMatches(conditions, groups).length;
}

export function chosenOf(audience: Audience | undefined): readonly string[] {
  return audience?.kind === 'who' && audience.pick === 'chosen' ? (audience.chosen ?? []) : [];
}

export function isChosen(audience: Audience | undefined): boolean {
  return audience?.kind === 'who' && audience.pick === 'chosen';
}

export function countOf(audience: Audience, groups: readonly Group[]): number | null {
  if (audience.kind === 'all') return POPULATION.length;
  if (audience.pick === 'chosen') return chosenOf(audience).length;

  return countIn(audience.conditions, groups);
}

export function countWords(count: number | null): string {
  return count == null ? '' : count === 0 ? TW.nobodyMatches : guests(count);
}

/** The message keeps the meal condition, and its reader can no longer use it: nobody is counted, named or sent to (sc-216614). */
export function mealLost(audience: Audience | undefined, book: Book): boolean {
  return (
    book.noMeals === true &&
    audience?.kind === 'who' &&
    audience.pick !== 'chosen' &&
    asksMeals(audience.conditions)
  );
}

export function mealRefusal(book: Book): string {
  return MEAL_WORDS[book.mealLanguage ?? 'en'].refusal;
}

/** The saved audiences this reader can use: without meal access, none that asks for it. */
export function usableSaved(book: Book): readonly Saved[] {
  return book.noMeals === true
    ? book.saved.filter((one) => !asksMeals(one.conditions))
    : book.saved;
}

export function savedInOrder(saved: readonly Saved[]): Saved[] {
  return [...saved].sort((a, b) => BY_NAME.compare(a.name, b.name));
}

export function savedOf(book: Book, pick: ToPick | 'all'): Saved | null {
  if (!pick.startsWith('saved:')) return null;

  return usableSaved(book).find((one) => `saved:${one.id}` === pick) ?? null;
}

export function pickOf(audience: Audience, book: Book): ToPick | 'all' {
  if (audience.kind === 'all') return 'all';
  const pick = audience.pick;

  return pick.startsWith('saved:') && savedOf(book, pick) == null ? 'who' : pick;
}

export function isQuick(pick: ToPick | 'all'): pick is Quick {
  return pick === 'coming' || pick === 'notReplied';
}

export function quickWord(pick: Quick): string {
  return pick === 'coming' ? TW.coming : TW.hasntReplied;
}

function pickConditions(pick: ToPick | 'all', book: Book): readonly Condition[] | null {
  if (isQuick(pick)) return [pick];

  return savedOf(book, pick)?.conditions ?? null;
}

function same(one: readonly Condition[], other: readonly Condition[]): boolean {
  return one.length === other.length && one.every((condition) => other.includes(condition));
}

export function changedFrom(audience: Audience, book: Book): boolean {
  if (audience.kind !== 'who' || audience.pick === 'chosen') return false;
  const from = pickConditions(pickOf(audience, book), book);

  return from != null && !same(from, audience.conditions);
}

/** All guests, and Coming or Hasn't replied as picked: the three the app sent to before, which keep sending exactly as then. */
export function baseOf(audience: Audience | undefined, book: Book): Base | null {
  if (audience == null || audience.kind === 'all') return 'all';
  const pick = pickOf(audience, book);

  return isQuick(pick) && same([pick], audience.conditions) ? pick : null;
}

export function chipWords(audience: Audience, book: Book): string {
  const number = new Intl.NumberFormat('en-US');
  if (audience.kind === 'all') return `${TW.allGuests} · ${number.format(POPULATION.length)}`;
  if (audience.pick === 'chosen') {
    const chosen = chosenOf(audience).length;

    return chosen === 0 ? TW.chooseGuests : `${TW.chooseGuests} · ${number.format(chosen)}`;
  }
  const count = mealLost(audience, book) ? null : countIn(audience.conditions, book.groups);
  const pick = pickOf(audience, book);
  const kept = !changedFrom(audience, book);
  if (kept && isQuick(pick)) return `${quickWord(pick)} · ${number.format(count ?? 0)}`;
  const lead = (kept ? savedOf(book, pick)?.name : null) ?? TW.guestsWho;

  return count == null ? lead : `${lead} · ${countWords(count)}`;
}

export function audienceWords(audience: Audience, groups: readonly Group[]): string {
  if (audience.kind === 'all') return TW.allGuests;
  if (audience.pick === 'chosen') return TW.chooseGuests;

  return [TW.guestsWho, conditionsLine(audience.conditions, groups)].filter(Boolean).join(' ');
}

export type Refusal = { words: string; at: 'to' | 'send' };

/** Why Send or Done goes nowhere, said beside what was pressed: To for chosen guests, Send's row for conditions. */
export function refusalOf(audience: Audience | undefined, book: Book): Refusal | null {
  const groups = book.groups;
  if (audience == null || audience.kind !== 'who') return null;
  if (audience.pick === 'chosen')
    return chosenOf(audience).length === 0 ? { words: TW.chooseOne, at: 'to' } : null;
  if (audience.conditions.length === 0) return { words: TW.noCondition, at: 'send' };
  if (mealLost(audience, book)) return { words: mealRefusal(book), at: 'send' };
  const gone = deletedIn(audience.conditions, groups)[0];
  if (gone != null) return { words: filled(TW.deletedSend, { group: gone.name }), at: 'send' };

  return countIn(audience.conditions, groups) === 0 ? { words: TW.nobodyLine, at: 'send' } : null;
}

export function groupOptions(
  who: readonly Condition[],
  groups: readonly Group[],
): { condition: Condition; word: string }[] {
  return [
    ...groups
      .filter((group) => group.deleted !== true)
      .sort((a, b) => BY_NAME.compare(a.name, b.name))
      .map((group) => ({ condition: `group:${group.id}` as const, word: group.name })),
    { condition: `group:${NO_GROUP}` as const, word: TW.noGroup },
  ].filter((option) => !who.includes(option.condition));
}

export function leftToAdd(who: readonly Condition[], book: Book): Addable[] {
  return ADDABLE.filter((kind) =>
    kind === 'group'
      ? groupOptions(who, book.groups).length > 0
      : !who.includes(kind) && (kind !== 'mealPending' || book.noMeals !== true),
  );
}

export function channelsOf(guest: Pick<SampleGuest, 'email' | 'mobile'>): string {
  const has = [
    ...(guest.email ? [TW.emailAddress] : []),
    ...(guest.mobile ? [TW.mobileNumber] : []),
  ];

  return has.length === 0 ? TW.noChannels : has.join(' · ');
}

export function nameLength(name: string): number {
  return [...name.trim()].length;
}

export function nameCount(name: string): string {
  return filled(TW.nameCount, { count: nameLength(name), most: NAME_MOST });
}

/** A saved audience's name: required, at most 60, and no other saved audience's name, ignoring case and accents. */
export function nameRefusal(name: string, saved: readonly Saved[], self?: string): string | null {
  if (name.trim() === '') return TW.nameBlank;
  if (nameLength(name) > NAME_MOST) return TW.nameLong;
  const taken = saved.find((one) => one.id !== self && folded(one.name) === folded(name));

  return taken == null ? null : filled(TW.nameTaken, { name: taken.name });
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

export function flagWord(flag: Flag): string {
  return flag === 'noAddress' ? CHW.noEmail : flag === 'bouncing' ? CHW.bouncing : CHW.complained;
}

export function matching(typed: string, addresses: boolean): readonly Pickable[] {
  const looked = folded(typed);
  if (looked === '') return pickables();

  return pickables().filter(
    (guest) =>
      folded(guest.name).includes(looked) ||
      (addresses && guest.email != null && folded(guest.email).includes(looked)),
  );
}

export function chosenAudience(ids: readonly string[]): Audience {
  return { kind: 'who', conditions: [], pick: 'chosen', chosen: ids };
}

export function pickableLabel(guest: Pickable, addresses: boolean): string {
  return [
    guest.name,
    addresses ? guest.email : null,
    guest.flag == null ? null : flagWord(guest.flag),
  ]
    .filter(Boolean)
    .join(', ');
}

export interface ChooseOpening {
  audience: Audience;
  first: 'find' | 'retry';
}

export function chooseOpening(
  audience: Audience,
  memory: readonly string[],
  guestsLoaded: boolean,
): ChooseOpening {
  return guestsLoaded
    ? { audience: chosenAudience(memory), first: 'find' }
    : { audience, first: 'retry' };
}

export type Reached = Pick<SampleGuest, 'name' | 'email' | 'mobile'> &
  Pick<Pickable, 'country' | 'stopped'>;

export function resolvedOf(audience: Audience, book: Book): readonly Reached[] {
  if (audience.kind === 'all') return POPULATION;
  if (audience.pick === 'chosen') {
    return pickedOf(chosenOf(audience)).map((one) => ({
      name: one.name,
      email: one.email != null,
      mobile: one.mobile,
      ...(one.country == null ? {} : { country: one.country }),
      ...(one.stopped === true ? { stopped: true } : {}),
    }));
  }

  return whoMatches(audience.conditions, book.groups);
}

export const TO_STATES = [
  'toNoSaved',
  'toMenu',
  'toOffline',
  'toNotLoaded',
  'choose',
  'chooseFind',
  'chooseNoMatch',
  'chooseFlags',
  'chooseNone',
  'chooseNoAddresses',
  'chooseNotLoaded',
  'whoCount',
  'whoCounting',
  'whoNobody',
  'whoDeleted',
  'whoDeletedSend',
  'whoNone',
  'whoNoneSend',
  'whoGroup',
  'seeWho',
  'saveName',
  'saveBlank',
  'saveLong',
  'saveTaken',
  'saveFull',
  'saved',
  'rename',
  'renamed',
  'deleteAsk',
  'deleted',
  ...MEAL_TO_STATES,
] as const;

export type ToState = (typeof TO_STATES)[number] | 'to';

export function isToState(state: string | null): state is ToState {
  return state === 'to' || TO_STATES.some((one) => one === state);
}

export type Panel =
  | { kind: 'list' }
  | { kind: 'choose'; typed: string }
  | { kind: 'save'; name: string; wrong: string | null }
  | { kind: 'rename'; id: string; name: string; wrong: string | null };

export interface ToView {
  panel: Panel;
  adding: 'top' | 'group' | null;
  seeing: boolean;
  counting: boolean;
  saveRefused: string | null;
  menu: string | null;
  deleting: string | null;
  said: string | null;
  first: string | null;
}

export const LIST_VIEW: ToView = {
  panel: { kind: 'list' },
  adding: null,
  seeing: false,
  counting: false,
  saveRefused: null,
  menu: null,
  deleting: null,
  said: null,
  first: null,
};

/** A list To had not loaded when the connection went (sc-31556, #148975): it says so in its place, with Try again. */
export type Unloaded = 'saved' | 'guests';

export interface ToStart {
  audience: Audience;
  open: boolean;
  book: Book;
  view: ToView;
  refused: Refusal | null;
  offline: boolean;
  unloaded: readonly Unloaded[];
  addresses: boolean;
}

const WHO_MANY: readonly Condition[] = ['notReplied', 'group:family'];
const FAMILY_REMINDER: Saved = { id: 'familyReminder', name: NEW_NAME, conditions: WHO_MANY };
const COMING_PICK: Audience = { kind: 'who', conditions: ['coming'], pick: 'coming' };
const COMING_MOBILE: Audience = {
  kind: 'who',
  conditions: ['coming', 'hasMobile'],
  pick: 'coming',
};
const FAMILY_NO_REPLY: Audience = {
  kind: 'who',
  conditions: ['group:family', 'notReplied'],
  pick: 'saved:familyNoReply',
};
const who = (conditions: readonly Condition[], pick: ToPick = 'who'): Audience => ({
  kind: 'who',
  conditions,
  pick,
});
const ids = (names: readonly string[]) => names.map(idOf);

function mealBookOf(state: MealToState): Book {
  const { base, language } = mealStateOf(state);
  const book: Book = { ...BOOK, mealLanguage: language };

  switch (base) {
    case 'mealGroup':
      return { ...book, saved: [...SAVED, MEAL_FAMILY] };
    case 'mealNoAccess':
    case 'mealLost':
    case 'mealLostSend':
      return { ...book, saved: [...SAVED, MEAL_FAMILY], noMeals: true };
    default:
      return book;
  }
}

function bookOf(state: ToState): Book {
  if (isMealToState(state)) return mealBookOf(state);

  switch (state) {
    case 'toNoSaved':
      return { ...BOOK, saved: [] };
    case 'whoDeleted':
    case 'whoDeletedSend':
      return {
        ...BOOK,
        groups: GROUPS.map((one) => (one.id === 'family' ? { ...one, deleted: true } : one)),
      };
    case 'saveFull':
      return { ...BOOK, saved: [...SAVED, ...MORE_SAVED] };
    case 'saved':
      return { ...BOOK, saved: [...SAVED, FAMILY_REMINDER] };
    case 'renamed':
      return withName(BOOK, 'elodie', 'Élodie’s friends');
    case 'deleted':
      return without(BOOK, 'comingMobile');
    default:
      return BOOK;
  }
}

function unloadedOf(state: ToState): readonly Unloaded[] {
  if (state === 'toNotLoaded') return ['saved', 'guests'];
  if (state === 'chooseNotLoaded') return ['guests'];

  return [];
}

function mealStartOf(
  state: MealToState,
  base: Omit<ToStart, 'audience' | 'view'>,
  view: (change: Partial<ToView>) => ToView,
): ToStart {
  const family = who(MEAL_FAMILY.conditions);

  switch (mealStateOf(state).base) {
    case 'mealOption':
      return {
        ...base,
        audience: who([]),
        view: view({ adding: 'top', first: 'add:mealPending' }),
      };
    case 'mealSeeWho':
      return {
        ...base,
        audience: who(['mealPending']),
        view: view({ seeing: true, first: 'see' }),
      };
    case 'mealGroup':
      return {
        ...base,
        audience: who(MEAL_FAMILY.conditions, 'saved:mealFamily'),
        view: view({ seeing: true, first: 'see' }),
      };
    case 'mealNobody':
      return {
        ...base,
        audience: who(['mealPending', 'group:work']),
        view: view({ first: 'add' }),
      };
    case 'mealNoAccess':
      return {
        ...base,
        audience: who(['coming']),
        view: view({ adding: 'top', first: 'add:notSure' }),
      };
    case 'mealLost':
      return { ...base, audience: family, view: view({ first: 'add' }) };
    case 'mealLostSend':
      return {
        ...base,
        open: false,
        audience: family,
        view: LIST_VIEW,
        refused: refusalOf(family, base.book),
      };
  }
}

export function toStartOf(state: ToState): ToStart {
  const book = bookOf(state);
  const base = {
    open: true,
    book,
    refused: null,
    offline: state === 'toOffline' || state === 'toNotLoaded' || state === 'chooseNotLoaded',
    unloaded: unloadedOf(state),
    addresses: state !== 'chooseNoAddresses',
  };
  const view = (change: Partial<ToView>): ToView => ({ ...LIST_VIEW, ...change });
  const choosing = (typed: string, names: readonly string[] = [], first = 'find'): ToStart => ({
    ...base,
    audience: chosenAudience(ids(names)),
    view: view({ panel: { kind: 'choose', typed }, first }),
  });
  const saving = (name: string): ToStart => ({
    ...base,
    audience: who(WHO_MANY),
    view: view({
      panel: {
        kind: 'save',
        name,
        wrong: name === '' && state === 'saveName' ? null : saveRefusal(name, book),
      },
      first: 'name',
    }),
  });

  if (isMealToState(state)) return mealStartOf(state, base, view);

  switch (state) {
    case 'to':
    case 'toNoSaved':
      return { ...base, audience: COMING_PICK, view: LIST_VIEW };
    case 'toMenu':
      return {
        ...base,
        audience: COMING_PICK,
        view: view({ menu: 'comingMobile', first: 'menu' }),
      };
    case 'toOffline':
      return { ...base, audience: COMING_MOBILE, view: LIST_VIEW };
    case 'toNotLoaded':
      return { ...base, audience: COMING_PICK, view: view({ first: 'retry' }) };
    case 'chooseNotLoaded': {
      const opening = chooseOpening(COMING_PICK, [], !base.unloaded.includes('guests'));
      return {
        ...base,
        audience: opening.audience,
        view: view({ panel: { kind: 'choose', typed: '' }, first: opening.first }),
      };
    }
    case 'choose':
      return choosing('');
    case 'chooseFind':
      return choosing('ade');
    case 'chooseNoMatch':
      return choosing('Zainab');
    case 'chooseFlags':
      return choosing('amoah', ['Dayo Amoah', 'Diego Amoah'], `guest:${idOf('Dayo Amoah')}`);
    case 'chooseNoAddresses':
      return choosing('dayo');
    case 'chooseNone':
      return {
        ...base,
        open: false,
        audience: chosenAudience([]),
        view: LIST_VIEW,
        refused: { words: TW.chooseOne, at: 'to' },
      };
    case 'whoCount':
      return { ...base, audience: COMING_MOBILE, view: LIST_VIEW };
    case 'whoCounting':
      return { ...base, audience: COMING_MOBILE, view: view({ counting: true }) };
    case 'whoNobody':
      return { ...base, audience: who(['group:family', 'group:work']), view: LIST_VIEW };
    case 'whoDeleted':
      return { ...base, audience: FAMILY_NO_REPLY, view: LIST_VIEW };
    case 'whoDeletedSend':
      return {
        ...base,
        open: false,
        audience: FAMILY_NO_REPLY,
        view: LIST_VIEW,
        refused: refusalOf(FAMILY_NO_REPLY, book),
      };
    case 'whoNone':
      return {
        ...base,
        audience: who([]),
        view: view({ saveRefused: TW.noCondition, first: 'save' }),
      };
    case 'whoNoneSend':
      return {
        ...base,
        open: false,
        audience: who([]),
        view: LIST_VIEW,
        refused: { words: TW.noCondition, at: 'send' },
      };
    case 'whoGroup':
      return { ...base, audience: who(['notReplied']), view: view({ adding: 'group' }) };
    case 'seeWho':
      return { ...base, audience: FAMILY_NO_REPLY, view: view({ seeing: true, first: 'see' }) };
    case 'saveName':
      return saving('');
    case 'saveBlank':
      return saving('');
    case 'saveLong':
      return saving(LONG_NAME);
    case 'saveTaken':
      return saving(TAKEN_NAME);
    case 'saveFull':
      return saving(NEW_NAME);
    case 'saved':
      return {
        ...base,
        audience: who(WHO_MANY, 'saved:familyReminder'),
        view: view({ said: filled(TW.savedSaid, { name: NEW_NAME }) }),
      };
    case 'rename':
      return {
        ...base,
        audience: COMING_PICK,
        view: view({
          panel: { kind: 'rename', id: 'elodie', name: 'Elodie’s friends', wrong: null },
          first: 'name',
        }),
      };
    case 'renamed':
      return {
        ...base,
        audience: COMING_PICK,
        view: view({ said: filled(TW.renamedSaid, { name: 'Élodie’s friends' }) }),
      };
    case 'deleteAsk':
      return {
        ...base,
        audience: COMING_PICK,
        view: view({ deleting: 'comingMobile', first: 'keep' }),
      };
    case 'deleted':
      return {
        ...base,
        audience: who(['coming', 'hasMobile']),
        view: view({ said: filled(TW.deletedSaid, { name: 'Coming, with a mobile' }) }),
      };
  }
}

export { BOOK, type Book, type Condition, type Group, type Pickable, type Saved, PICKABLE };
