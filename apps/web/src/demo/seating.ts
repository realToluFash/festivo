import { writtenTime } from './clock.ts';
import { demoWords } from './demoWords.ts';
import { CRUMB_WORDS, type CrumbLang, LONG_NAME, QA_NAME, SW } from './seatingWords.ts';
import type { DemoLink } from './settings.ts';
import type { Feature } from './roomFeatures.ts';
import { NOTE_GROUP, NOTE_KEYS, NOTE_STATES } from './seatingNotes.ts';
import { LIST_GROUP, LIST_SEATING_KEYS, LIST_SEATING_STATES } from './seatListStates.ts';
import { FEATURE_GROUP, FEATURE_KEYS, FEATURE_STATES } from './roomFeatureStates.ts';
import { LAYOUT_GROUP, LAYOUT_KEYS, LAYOUT_STATES } from './seatingLayoutStates.ts';
import { UNDO_GROUP, UNDO_KEYS, UNDO_STATES } from './floorUndo.ts';
import { SHARE_STATES } from './shareTables.ts';

export { countryName } from './taxInvoices.ts';

/** Seating · A · The room (page e31, board/seating-a-spec.md): the sample, the room's geometry and the plan's rules; the words are in seatingWords.ts. */
export { CRUMB_WORDS, type CrumbLang, LONG_NAME, QA_NAME, SW };

const WORDS = demoWords(SW);

export const { filled: say, many, listed } = WORDS;

export type Kind = 'round' | 'rect' | 'head' | 'cocktail' | 'row' | 'single';
export type ChairState = 'taken' | 'held' | 'empty' | 'unusable';
export type Colour = 'Blue' | 'Purple' | 'Plum' | 'Wine' | 'Rose' | 'Brown' | 'Olive' | 'Teal';
export type Units = 'metric' | 'us';

export const COLOURS: readonly Colour[] = [
  'Blue',
  'Purple',
  'Plum',
  'Wine',
  'Rose',
  'Brown',
  'Olive',
  'Teal',
];

export interface Chair {
  state: ChairState;
  who?: string | undefined;
  party?: string | undefined;
  /** sc-214481: the guest they came with, when they were seated away from their party. */
  host?: string | undefined;
  /** sc-5031: a companion entered with no name; `who` is the words the room prints for them, and their host is their party's name. */
  unnamed?: true | undefined;
  reply?: Reply | undefined;
  /** Auto-seat's proposal on an Empty chair (sc-4019): the seat stays free until it is accepted. */
  proposed?: string | undefined;
  proposedParty?: string | undefined;
  /** sc-4010: a chair position with no chair; it still counts as a seat. */
  space?: boolean | undefined;
}

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  label?: string | undefined;
  x: number;
  y: number;
  d?: number | undefined;
  w?: number | undefined;
  l?: number | undefined;
  ends?: number | undefined;
  spacing?: number | undefined;
  rot: number;
  sec: string | null;
  chairs: Chair[];
  /** sc-5028's write path: the item's version and who last changed it, from the seating serialiser. */
  version?: number | undefined;
  changedBy?: string | null | undefined;
}

export interface Section {
  id: string;
  name: string;
  colour: Colour;
}

export interface Room {
  name: string;
  w: number;
  l: number;
}

export interface Plan {
  room: Room | null;
  items: Item[];
  sections: Section[];
  features?: Feature[] | undefined;
}

export type Reply = 'coming' | 'notSure' | 'noReply';

export interface Party {
  id: string;
  name: string;
  companions: string[];
  group: string | null;
  reply: Reply;
  behind?: boolean;
  /** How many of `companions`, counted from the last, came with no name of their own. */
  unnamed?: number;
  /** sc-5223: the named guest of a household coming without them, who is not on the plan. */
  without?: string;
}

export function freedParty(who: string): Party {
  return { id: `back-${who}`, name: who, companions: [], group: null, reply: 'coming' };
}

export function freedFrom(items: readonly Item[]): Party[] {
  return items.flatMap((item) =>
    item.chairs.flatMap((chair, index) => {
      if (chair.state === 'held') return [freedCompanion(item, index)];
      return chair.state === 'taken' && chair.who != null ? [freedParty(chair.who)] : [];
    }),
  );
}

export function guestBefore(item: Item, index: number): string | null {
  return (
    item.chairs
      .slice(0, index)
      .reverse()
      .find((chair) => chair.state === 'taken' && chair.who != null)?.who ?? null
  );
}

function freedCompanion(item: Item, index: number): Party {
  const name = guestBefore(item, index) ?? item.name;
  const who = item.chairs[index]?.who ?? say(SW.guestOf, { name });

  return { ...freedParty(who), id: `back-${item.id}-${index}` };
}

export interface Person {
  name: string;
  initials: string;
  tone: number;
  viewer: boolean;
}

/** `seat` counts chairs from 0; the ring's name says it from 1. */
export interface Choice {
  who: Person;
  seat?: number;
}

export type Rings = Readonly<Record<string, readonly Choice[]>>;

export type Presence = 'chips' | 'overflow' | 'reconnecting';

const isColleague = (one: Choice): boolean => !one.who.viewer;

export function chosenWords(choices: readonly Choice[] | undefined): string {
  const shown = (choices ?? []).filter(isColleague);
  const whole = shown.filter((one) => one.seat == null).map((one) => one.who.name);
  const seats = [...new Set(shown.flatMap((one) => (one.seat == null ? [] : [one.seat])))].map(
    (seat) => say(SW.seatChosenBy, { n: seat + 1, name: listed(namesOf(onSeat(shown, seat))) }),
  );

  return (whole.length === 0 ? '' : say(SW.chosenBy, { name: listed(whole) })) + seats.join('');
}

/** The colleagues whose choice marks an item, in the order they chose it: never a viewer, and nobody while your own connection is down (sc-60717). */
export function marksOf(rings: Rings, presence: Presence, id: string): readonly Choice[] {
  if (presence === 'reconnecting') return [];
  return (rings[id] ?? []).filter(isColleague);
}

/** A chair on a Tables card draws at most three marks: up to three colleagues ringed, and from the fourth two rings and a +n in the third pill's place (sc-139836). */
export const CHAIR_MARKS = 3;

function onSeat(choices: readonly Choice[], seat: number): readonly Choice[] {
  return choices.filter((one) => one.seat === seat);
}

const namesOf = (choices: readonly Choice[]): readonly string[] =>
  choices.map((one) => one.who.name);

export function chairMarksOf(
  choices: readonly Choice[],
  seat: number,
): { rings: readonly Choice[]; more: number } {
  const on = onSeat(choices, seat);
  const ringed = on.length > CHAIR_MARKS ? CHAIR_MARKS - 1 : on.length;

  return { rings: on.slice(0, ringed), more: on.length - ringed };
}

/** A chair's own words: who chose that seat, joined as the language joins a list. */
export function seatChosenWords(choices: readonly Choice[], seat: number): string {
  const names = namesOf(onSeat(choices, seat));

  return names.length === 0 ? '' : say(SW.chosenBy, { name: listed(names) });
}

export const EVENT_ID = 'evt-wed-4';
export const SEATING_AT = `/demo/events/${EVENT_ID}/seating`;
export const EVENT_NAME = 'Adaeze & Tunde’s wedding';
export const VENUE = 'The Landmark';
export const CITY = 'London';
export const ORGANISATION = 'Ire Events';
export const ORGANISATION_COUNTRY = 'GB';
export const EVENT_DAY = '2026-11-05T17:00:00Z';
export const MADE_AT = '2026-11-03T16:05:00Z';
export const TIME_ZONE = 'Europe/London';

export function eventDay(iso: string, locale: string, timeZone = TIME_ZONE): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}

/** When a document was made (sc-4024): the reader's date and the 24-hour time (sc-30243), "Tuesday, November 3, 16:05" in en-US. */
export function asOf(iso: string, locale: string, timeZone = TIME_ZONE): string {
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone,
  }).format(new Date(iso));

  return `${day}, ${writtenTime(iso, locale, timeZone)}`;
}

/** The reader's locale, as the browser gives it; dates on paper follow it (CLDR). */
export function readerLocale(): string {
  return navigator.language === '' ? 'en-US' : navigator.language;
}

/** sc-138040: the PDF dates a paper in its language alone, and English as en-GB (SupportedLocales::dates), so "As of" breaks where the build's does. */
export function paperDates(locale: string): string {
  const language = (locale.split(/[-_]/)[0] ?? '').toLowerCase();

  return language === 'en' ? 'en-GB' : language;
}

/** CLDR's paperSize: the regions where Letter is the usual sheet. */
const LETTER_REGIONS = new Set([
  'BZ',
  'CA',
  'CL',
  'CO',
  'CR',
  'GT',
  'MX',
  'NI',
  'PA',
  'PH',
  'PR',
  'SV',
  'US',
  'VE',
]);

/** The paper usual in the organisation's country (sc-127585, CLDR paperSize); the browser's language plays no part. */
export function usualPaper(country: string): 'A4' | 'Letter' {
  return LETTER_REGIONS.has(country.toUpperCase()) ? 'Letter' : 'A4';
}

export const ROOM: Room = { name: 'Main hall', w: 2400, l: 1800 };

export const YOU: Person = { name: 'Folake Adeyemi', initials: 'FA', tone: 2, viewer: false };
export const PRIYA: Person = { name: 'Priya Shah', initials: 'PS', tone: 0, viewer: false };
export const SADE: Person = { name: 'Sade Bello', initials: 'SB', tone: 1, viewer: true };
export const SIX: readonly Person[] = [
  PRIYA,
  SADE,
  { name: 'Ana Souza', initials: 'AS', tone: 2, viewer: false },
  { name: 'Julien Moreau', initials: 'JM', tone: 3, viewer: false },
  { name: 'Kemi Okafor', initials: 'KO', tone: 4, viewer: true },
  { name: 'Tom Baker', initials: 'TB', tone: 5, viewer: false },
];

const SECTIONS: readonly Section[] = [
  { id: 'stage', name: 'Stage side', colour: 'Plum' },
  { id: 'garden', name: 'Garden side', colour: 'Teal' },
  { id: 'bar', name: 'By the bar', colour: 'Olive' },
];

const SEATED_AT: Readonly<Record<string, readonly string[]>> = {
  top: [
    'Adaeze Obi',
    'Tunde Bakare',
    'Chiamaka Obi',
    'Oluwaseun Bakare',
    'Ngozi Obi',
    'Kunle Bakare',
  ],
  t1: [
    'Ike Nwosu',
    'Amaka Nwosu',
    'Tobi Ade',
    'Kemi Ade',
    'Sam Okoro',
    'Joy Okoro',
    'Paul Mensah',
    'Efua Asante',
    'Ben Asante',
    'Abena Asante',
  ],
  t2: [
    'Ngozi Okeke',
    'Ike Okeke',
    'Chioma Eze',
    'Obinna Eze',
    'Lara Silva',
    'Bruno Silva',
    'Fatima Bello',
    'Musa Bello',
    'Emma Clarke',
    'James Clarke',
  ],
  t3: [
    'Ifeoma Uche',
    'Chuka Uche',
    'Rosa Lima',
    'Tiago Lima',
    'Aisha Bello',
    'Sani Bello',
    'Nkem Obi',
    'Dapo Obi',
  ],
  t4: [
    'Ada Obi',
    'Chidi Obi',
    'Funmi Adeyemi',
    'Bisi Bakare',
    'Kola Bakare',
    'Yemi Bakare',
    'Grace Mensah',
    'Daniel Mensah',
  ],
  t5: [
    'Inês Costa',
    'Rui Costa',
    'Maria Santos',
    'João Santos',
    'Ana Ferreira',
    'Pedro Ferreira',
    'Lucas Moreau',
    'Claire Moreau',
    'Hana Sato',
    'Kenji Sato',
  ],
  t6: [
    'Elena Rossi',
    'Marco Rossi',
    'Ama Owusu',
    'Kwesi Owusu',
    'Lina Haddad',
    'Sami Haddad',
    'Zara Khan',
    'Imran Khan',
    'Lea Martin',
  ],
  t7: [
    'Tola Bakare',
    'Femi Bakare',
    'Ronke Bakare',
    'Dayo Bakare',
    'Bayo Bakare',
    'Lola Bakare',
    'Seun Bakare',
  ],
  t8: ['Amara Diallo', 'Moussa Diallo', 'Leila Haddad', 'Omar Haddad', 'Zoe Martin'],
  t9: ['Sofia Rossi', 'Luca Rossi', 'Yaa Mensah', 'Kojo Mensah', 'Nia Okafor', 'Obi Okafor'],
  rowA: ['Priyanka Nair', 'Yuki Tanaka', 'Emeka Obi', 'Lars Johansson'],
  door: ['Grace Obi'],
};

/** The seated who have not said Coming; everyone else seated is Coming. */
const SEATED_REPLY: Readonly<Record<string, Reply>> = { 'Sofia Rossi': 'notSure' };

function chairsFor(
  id: string,
  seats: number,
  taken: number,
  unusable: readonly number[] = [],
  held: readonly number[] = [],
): Chair[] {
  const names = [...(SEATED_AT[id] ?? [])];
  let left = taken;

  return Array.from({ length: seats }, (_, index): Chair => {
    const number = index + 1;

    if (unusable.includes(number)) return { state: 'unusable' };
    if (held.includes(number)) return { state: 'held' };
    if (left <= 0) return { state: 'empty' };
    left -= 1;
    const who = names.shift();

    return { state: 'taken', who, reply: who == null ? undefined : SEATED_REPLY[who] };
  });
}

function table(
  id: string,
  kind: Kind,
  name: string,
  x: number,
  y: number,
  seats: number,
  taken: number,
  sec: string | null,
  shape: Partial<Item> = {},
  unusable: readonly number[] = [],
  held: readonly number[] = [],
): Item {
  return {
    id,
    kind,
    name,
    x,
    y,
    rot: 0,
    sec,
    chairs: chairsFor(id, seats, taken, unusable, held),
    ...shape,
  };
}

export function sampleItems(): Item[] {
  return [
    table('top', 'head', 'Top table', 1200, 230, 6, 6, null, { w: 360, l: 76, ends: 0 }),
    table('t1', 'round', 'Table 1', 420, 620, 10, 10, 'stage', { d: 180 }),
    table('t2', 'round', 'Table 2', 810, 620, 10, 10, 'stage', { d: 180 }),
    table('t3', 'round', 'Table 3', 1200, 620, 10, 8, 'stage', { d: 180 }, [7]),
    table('t4', 'round', 'Table 4', 1590, 620, 10, 8, 'stage', { d: 180 }),
    table('t5', 'round', 'Table 5', 1980, 620, 10, 10, 'stage', { d: 180 }),
    table('t6', 'round', 'Table 6', 420, 1020, 10, 9, 'garden', { d: 180 }),
    table('t7', 'round', 'Table 7', 810, 1020, 10, 7, 'garden', { d: 180 }, [], [8]),
    table('t8', 'round', 'Table 8', 1200, 1020, 10, 5, 'garden', { d: 180 }),
    table('t9', 'rect', 'Table 9', 1590, 1020, 8, 6, 'garden', { w: 240, l: 76, ends: 2 }),
    table('t10', 'round', 'Table 10', 1980, 1020, 10, 0, 'garden', { d: 180 }),
    table('bar1', 'cocktail', 'Bar 1', 1800, 1700, 4, 0, 'bar', { d: 60 }),
    table('bar2', 'cocktail', 'Bar 2', 2060, 1700, 4, 0, 'bar', { d: 60 }),
    table('rowA', 'row', 'Row A', 560, 1480, 8, 4, null, { label: 'A', spacing: 50 }),
    table('door', 'single', 'By the door', 180, 1690, 1, 1, null),
    table('interp', 'single', 'Interpreter', 1760, 230, 1, 0, null),
  ];
}

export function moreTables(): Item[] {
  return [11, 12, 13, 14, 15, 16, 17, 18].map((n, i) =>
    table(`t${n}`, 'round', `Table ${n}`, 300 + 260 * i, 1980, 8, 0, 'garden', { d: 140 }),
  );
}

export function samplePlan(): Plan {
  return { room: { ...ROOM }, items: sampleItems(), sections: SECTIONS.map((one) => ({ ...one })) };
}

function party(
  id: string,
  name: string,
  companions: readonly string[],
  group: string | null,
  reply: Reply = 'coming',
  unnamed = 0,
): Party {
  return { id, name, companions: [...companions], group, reply, ...(unnamed > 0 && { unnamed }) };
}

const FAMILY = 'Adaeze’s family';

export function sampleTray(): Party[] {
  return [
    party('kwame', 'Kwame Mensah', ['Guest of Kwame Mensah'], 'Friends', 'coming', 1),
    party('ines', 'Inês Duarte', ['Rui Duarte'], 'Friends'),
    party('lucia', 'Lucía Ortega', [], 'Friends'),
    party('tomas', 'Tomás Ferreira', [], 'Friends'),
    party('amaka', 'Amaka Eze', ['Guest of Amaka Eze', 'Guest of Amaka Eze'], FAMILY, 'coming', 2),
    party('sophie', 'Sophie Laurent', ['Marc Laurent'], 'Work'),
    party('marta', 'Marta Silva', [], 'Work'),
    party('hugo', 'Hugo Lambert', [], 'Work', 'notSure'),
    party('nadia', 'Nadia Rahman', ['Guest of Nadia Rahman'], 'Friends', 'noReply', 1),
  ];
}

/** sc-5223's Chief case: the household waits led by its first named companion, and its unnamed place reads as the named guest's. */
export const CHIEF_HOUSEHOLD: Party = {
  ...party(
    'okonkwo',
    'Ifeoma Okonkwo-Williams',
    ['Kamsi Okonkwo-Williams', 'Guest of Chief Okonkwo-Williams'],
    FAMILY,
    'coming',
    1,
  ),
  without: 'Chief Okonkwo-Williams',
};

/** Who waits once the lead is seated alone: a household without its named guest is led by its next named companion, and its unnamed places alone read as the named guest's. */
export function restOf(party: Party): Party {
  if (party.without == null) return { ...party, behind: true };
  const [next, ...others] = party.companions;

  return next != null && party.companions.length > (party.unnamed ?? 0)
    ? { ...party, name: next, companions: others }
    : { ...party, name: party.without, behind: true };
}

/** The wedding's guests who are not sure yet or have not replied (10 and 21, Guests A); the tray lists two of them, as Desk-4 does. */
export const UNSURE_GUESTS = 31;

export function unsureLeft(tray: readonly Party[]): number {
  return UNSURE_GUESTS - 2 + tray.filter((party) => party.reply !== 'coming').length;
}

export const GROUP_ORDER: readonly string[] = [FAMILY, 'Friends', 'Work'];

/** Who a party's Seat just seats: its lead, or the first of a seated lead's companions (sc-177723). */
export function firstOf(party: Party): string {
  return party.behind === true ? (party.companions[0] ?? party.name) : party.name;
}

/** The one Seat just seats, and who still waits after them; null when nobody does. */
export function splitFirst(party: Party): { first: Party; rest: Party | null } {
  if (party.behind !== true) return { first: { ...party, companions: [] }, rest: restOf(party) };
  const { unnamed: _unnamed, ...plain } = party;
  const [one, ...others] = party.companions;
  const unnamed = party.unnamed ?? 0;
  const left = Math.min(unnamed, others.length);

  return {
    first: {
      ...plain,
      companions: one == null ? [] : [one],
      ...(unnamed >= party.companions.length && { unnamed: 1 }),
    },
    rest:
      others.length === 0
        ? null
        : { ...plain, companions: others, ...(left > 0 && { unnamed: left }) },
  };
}

export function peopleIn(party: Party): number {
  return (party.behind === true ? 0 : 1) + party.companions.length;
}

/** Without a seat's count: everyone in the rows it lists, the undecided too while Not sure yet is on (sc-177723). */
export function trayPeople(tray: readonly Party[], unsure: boolean): number {
  return tray
    .filter((party) => unsure || party.reply === 'coming')
    .reduce((sum, party) => sum + peopleIn(party), 0);
}

/** The summary line's numbers, as sc-103 counts them: seated and coming are Coming guests only, so a seated Not sure yet guest counts in neither. */
export function planSummary(
  plan: Plan,
  tray: readonly Party[],
): { tables: number; seated: number; coming: number; free: number } {
  const seated = plan.items
    .flatMap((item) => item.chairs)
    .filter(
      (chair) =>
        chair.state === 'held' ||
        (chair.state === 'taken' && (chair.reply ?? 'coming') === 'coming'),
    ).length;
  const waiting = tray
    .filter((party) => party.reply === 'coming')
    .reduce((sum, party) => sum + peopleIn(party), 0);

  return {
    tables: plan.items.filter(isTable).length,
    seated,
    coming: seated + waiting,
    free: plan.items.reduce((sum, item) => sum + free(item), 0),
  };
}

export function partyTitle(party: Party): string {
  if (party.behind === true) {
    const guestOf = say(SW.guestOf, { name: party.name });

    return party.companions.length > 1
      ? say(SW.party, { name: guestOf, n: party.companions.length - 1 })
      : guestOf;
  }
  return party.companions.length > 0
    ? say(SW.party, { name: party.name, n: party.companions.length })
    : party.name;
}

function plain(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('en');
}

export function shownParties(ui: {
  tray: Party[];
  unsure: boolean;
  search: string;
  groups: string[];
}): Party[] {
  const q = plain(ui.search.trim());

  return ui.tray.filter(
    (party) =>
      (ui.unsure || party.reply === 'coming') &&
      (q === '' || [party.name, ...party.companions].some((name) => plain(name).includes(q))) &&
      (ui.groups.length === 0 || ui.groups.includes(party.group ?? SW.noGroup)),
  );
}

export const CHAIR_R = 22;
const GAP_ROUND = 28;
const GAP_COCKTAIL = 24;
const ROW_TAB = 52;
export const AT_100 = 0.5;
export const ZOOMS: readonly number[] = [25, 40, 50, 75, 100, 150, 200, 300, 400];
export const SMALLEST_SCALE = 0.25 * AT_100;
export const LARGEST_SCALE = 4 * AT_100;
export const FIT_PAD = { top: 84, right: 16, bottom: 84, left: 16 } as const;
/** sc-115089 */
export const CHOOSE_BOTTOM = 124;
/** sc-115089 */
export const UNDER_CHOOSE = 32;

/** sc-115089 */
export function fitTop(chooseBottom: number | null): number {
  return chooseBottom == null ? FIT_PAD.top : Math.max(FIT_PAD.top, chooseBottom + UNDER_CHOOSE);
}

/** Where Add to the room's top edge stands above the canvas's foot: its usual place, above the zoom bar, and above the stepped-up zoom bar (sc-224520). */
export const ROOM_ADD_TOP = { usual: 124, zoomDown: 166, zoomUp: 234 } as const;
/** Between the room and Add to the room: below 50% an item's words hang under it (sc-224520). */
export const OVER_ROOM_ADD = { chairs: 12, words: 28 } as const;
/** How much of the bottom wall may run under Add to the room, so a 24 × 18 m room keeps its chairs at 1280 × 800 (sc-224520). */
export const WALL_UNDER = 16;

export type Point = readonly [number, number];

export function turn([x, y]: Point, deg: number): Point {
  const a = (deg * Math.PI) / 180;

  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

function spread(count: number, length: number): number[] {
  return Array.from(
    { length: count },
    (_, index) => -length / 2 + (length * (index + 0.5)) / count,
  );
}

/** Where a table's chairs go round it, from its centre before turning: seat 1 at the top, then clockwise; seat 1 of a row on the left of someone sitting in it. */
export function sidesOf(item: Item): { top: number; right: number; bottom: number; left: number } {
  const seats = item.chairs.length;
  const ends = item.ends ?? 0;
  const side = seats - ends;

  return item.kind === 'head'
    ? { top: 0, right: Math.floor(ends / 2), bottom: side, left: Math.ceil(ends / 2) }
    : {
        top: Math.ceil(side / 2),
        right: Math.floor(ends / 2),
        bottom: Math.floor(side / 2),
        left: Math.ceil(ends / 2),
      };
}

export function chairsOf(item: Item): Point[] {
  const seats = item.chairs.length;

  switch (item.kind) {
    case 'round':
    case 'cocktail': {
      const r = (item.d ?? 180) / 2 + (item.kind === 'round' ? GAP_ROUND : GAP_COCKTAIL);

      return Array.from({ length: seats }, (_, index) => {
        const a = ((-90 + (360 * index) / seats) * Math.PI) / 180;

        return [r * Math.cos(a), r * Math.sin(a)] as const;
      });
    }
    case 'rect':
    case 'head': {
      const w = item.w ?? 180;
      const l = item.l ?? 76;
      const { top, right, bottom, left } = sidesOf(item);

      return [
        ...spread(top, w).map((x) => [x, -l / 2 - GAP_ROUND] as const),
        ...spread(right, l).map((y) => [w / 2 + GAP_ROUND, y] as const),
        ...spread(bottom, w)
          .reverse()
          .map((x) => [x, l / 2 + GAP_ROUND] as const),
        ...spread(left, l)
          .reverse()
          .map((y) => [-w / 2 - GAP_ROUND, y] as const),
      ];
    }
    case 'row': {
      const s = item.spacing ?? 50;

      return Array.from(
        { length: seats },
        (_, index) => [(-(seats - 1) / 2) * s + index * s, 0] as const,
      );
    }
    default:
      return [[0, 0]];
  }
}

export const POINTER_TARGET = 44;

/** The closest two of a table's chairs, in cm: a chair takes a pointer once this is a 44 target on screen (sc-5030). */
export function chairGap(item: Item): number {
  const points = chairsOf(item);
  let gap = Infinity;

  points.forEach(([ax, ay], a) => {
    points.slice(a + 1).forEach(([bx, by]) => {
      gap = Math.min(gap, Math.hypot(ax - bx, ay - by));
    });
  });
  return gap;
}

export function chairsTakePointer(item: Item, s: number): boolean {
  return chairGap(item) * s >= POINTER_TARGET - 1e-9;
}

export function extent(item: Item): Point {
  switch (item.kind) {
    case 'round':
    case 'cocktail': {
      const r = (item.d ?? 180) / 2 + (item.kind === 'round' ? GAP_ROUND : GAP_COCKTAIL) + CHAIR_R;

      return [r, r];
    }
    case 'rect':
    case 'head': {
      const { right, left } = sidesOf(item);
      const ends = right + left > 0 ? GAP_ROUND + CHAIR_R : 0;

      return [(item.w ?? 180) / 2 + ends, (item.l ?? 76) / 2 + GAP_ROUND + CHAIR_R];
    }
    case 'row':
      return [((item.chairs.length - 1) / 2) * (item.spacing ?? 50) + CHAIR_R + ROW_TAB, CHAIR_R];
    default:
      return [CHAIR_R, CHAIR_R];
  }
}

/** A Tables card's drawing (sc-4013), and its chairs as targets: 24 px each, the web's floor (WCAG 2.2 SC 2.5.8). */
export const CARD_SIZE = { w: 188, h: 132 } as const;
export const CHAIR_HIT = 24;

/** How much smaller than the room a card draws its table: as large as the card holds, never above 0.45. */
export function cardScale(item: Item): number {
  const [ex, ey] = extent(item);
  const turned = item.rot % 180 !== 0 ? [ey, ex] : [ex, ey];

  return Math.min(
    (CARD_SIZE.w - 16) / (2 * turned[0]!),
    (CARD_SIZE.h - 12) / (2 * turned[1]!),
    0.45,
  );
}

/** Whether a card draws its chairs far enough apart for each to be a 24 px target (WCAG 2.2 SC 2.5.8); a long row does not, and is one target. */
export function chairsFit(item: Item): boolean {
  const s = cardScale(item);
  const at = chairsOf(item).map((point) => turn(point, item.rot));

  return at.every(([x, y], i) =>
    at.slice(i + 1).every(([x2, y2]) => Math.hypot(x - x2, y - y2) * s >= CHAIR_HIT),
  );
}

export function isRound(item: Item): boolean {
  return item.kind === 'round' || item.kind === 'cocktail' || item.kind === 'single';
}

/** How far past its box a focused item's ring and halo reach once turned with it, in screen px: the halo's 17.5 offset and half its 5 px stroke (sc-57361); with `drawn`, the box is the drawn one that already holds the halo, so only the half stroke. */
export function focusReach(item: Item, drawn = false): number {
  const reach = (drawn ? 0 : 17.5) + 5 / 2;

  if (isRound(item)) return reach;
  const angle = (item.rot * Math.PI) / 180;

  return reach * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
}

export function turns(item: Item): boolean {
  return item.kind === 'rect' || item.kind === 'head' || item.kind === 'row';
}

export function bounds(
  item: Item,
  at: Point = [item.x, item.y],
): { x0: number; y0: number; x1: number; y1: number } {
  const [ex, ey] = extent(item);

  if (isRound(item)) return { x0: at[0] - ex, y0: at[1] - ey, x1: at[0] + ex, y1: at[1] + ey };
  const corners = [
    [-ex, -ey],
    [ex, -ey],
    [ex, ey],
    [-ex, ey],
  ].map((corner) => turn(corner as unknown as Point, item.rot));
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);

  return {
    x0: at[0] + Math.min(...xs),
    y0: at[1] + Math.min(...ys),
    x1: at[0] + Math.max(...xs),
    y1: at[1] + Math.max(...ys),
  };
}

export function inside(item: Item, room: Room, at: Point = [item.x, item.y]): boolean {
  const box = bounds(item, at);

  return box.x0 >= -0.5 && box.y0 >= -0.5 && box.x1 <= room.w + 0.5 && box.y1 <= room.l + 0.5;
}

export function within(item: Item, room: Room, at: Point): Point {
  const box = bounds(item, at);
  const half = [(box.x1 - box.x0) / 2, (box.y1 - box.y0) / 2];
  const cx = at[0] - (box.x0 + box.x1) / 2;
  const cy = at[1] - (box.y0 + box.y1) / 2;
  const x = Math.min(Math.max((box.x0 + box.x1) / 2, half[0]!), room.w - half[0]!);
  const y = Math.min(Math.max((box.y0 + box.y1) / 2, half[1]!), room.l - half[1]!);

  return [x + cx, y + cy];
}

function axesOf(rot: number): Point[] {
  return [turn([1, 0], rot), turn([0, 1], rot)];
}

/** What overlap needs of a shape, worked out once: a round one's circle, or a convex one's corners and unit axes. */
type Outline = {
  circle?: { at: Point; r: number };
  corners: readonly Point[];
  axes: readonly Point[];
};

function outlineOf(item: Item): Outline {
  const [ex, ey] = extent(item);

  if (isRound(item)) return { circle: { at: [item.x, item.y], r: ex }, corners: [], axes: [] };
  const corners = (
    [
      [-ex, -ey],
      [ex, -ey],
      [ex, ey],
      [-ex, ey],
    ] as const
  ).map((corner): Point => {
    const [x, y] = turn(corner, item.rot);

    return [item.x + x, item.y + y];
  });

  return { corners, axes: axesOf(item.rot) };
}

/** The outline of an item drawn at the origin, moved to x and y, as outlineOf would draw it there. */
function outlineAt(origin: Outline, x: number, y: number): Outline {
  return {
    ...origin,
    ...(origin.circle && { circle: { ...origin.circle, at: [x, y] } }),
    corners: origin.corners.map(([cx, cy]): Point => [x + cx, y + cy]),
  };
}

function project(points: readonly Point[], axis: Point): [number, number] {
  let low = Infinity;
  let high = -Infinity;

  for (const [x, y] of points) {
    const value = x * axis[0] + y * axis[1];

    if (value < low) low = value;
    if (value > high) high = value;
  }
  return [low, high];
}

export function overlap(a: Item, b: Item): boolean {
  return outlinesOverlap(outlineOf(a), outlineOf(b));
}

/** Whether an item overlaps a convex outline given by its corners in order, as a room feature's are. */
export function overlapsCorners(item: Item, corners: readonly Point[]): boolean {
  const axes = corners.map(([x, y], index): Point => {
    const [nx, ny] = corners[(index + 1) % corners.length]!;
    const side = Math.hypot(nx - x, ny - y);

    return [(ny - y) / side, (x - nx) / side];
  });

  return outlinesOverlap(outlineOf(item), { corners, axes });
}

function distanceTo(corners: readonly Point[], [px, py]: Point): number {
  let inside = true;
  let nearest = Infinity;

  corners.forEach(([x, y], index) => {
    const [nx, ny] = corners[(index + 1) % corners.length]!;
    const [dx, dy] = [nx - x, ny - y];
    const [ox, oy] = [px - x, py - y];
    const along = Math.max(0, Math.min(1, (ox * dx + oy * dy) / (dx * dx + dy * dy)));

    if (dx * oy - dy * ox < 0) inside = false;
    nearest = Math.min(nearest, Math.hypot(ox - along * dx, oy - along * dy));
  });
  return inside ? 0 : nearest;
}

function outlinesOverlap(a: Outline, b: Outline): boolean {
  const gap = 1;

  if (a.circle != null && b.circle != null) {
    const [ax, ay] = a.circle.at;
    const [bx, by] = b.circle.at;

    return Math.hypot(ax - bx, ay - by) < a.circle.r + b.circle.r - gap;
  }
  if (a.circle != null) return distanceTo(b.corners, a.circle.at) < a.circle.r - gap;
  if (b.circle != null) return distanceTo(a.corners, b.circle.at) < b.circle.r - gap;

  return [...a.axes, ...b.axes].every((axis) => {
    const [a0, a1] = project(a.corners, axis);
    const [b0, b1] = project(b.corners, axis);

    return a1 - gap > b0 && b1 - gap > a0;
  });
}

export function overlapsOf(item: Item, items: readonly Item[]): Item[] {
  return items.filter((other) => other.id !== item.id && overlap(item, other));
}

export function snapTo(value: number, units: Units, on = true): number {
  const step = units === 'us' ? 15.24 : 10;

  return on ? Math.round(value / step) * step : Math.round(value);
}

export const PLACE_CLEAR = 46;
export const SEAT_NAME_ROOM = 160;

function placingBox(item: Item, at: Point = [item.x, item.y]) {
  const box = bounds(item, at);

  return item.kind === 'single' ? { ...box, x1: box.x1 + SEAT_NAME_ROOM } : box;
}

type Box = { x0: number; y0: number; x1: number; y1: number };

function apart(a: Box, b: Box, clear: number): boolean {
  return (
    a.x1 + clear <= b.x0 || b.x1 + clear <= a.x0 || a.y1 + clear <= b.y0 || b.y1 + clear <= a.y0
  );
}

function shifted(box: Box, x: number, y: number): Box {
  return { x0: box.x0 + x, y0: box.y0 + y, x1: box.x1 + x, y1: box.y1 + y };
}

export function keepsClear(item: Item, items: readonly Item[], clear = PLACE_CLEAR): boolean {
  const a = placingBox(item);

  return items.every((other) => other.id === item.id || apart(a, placingBox(other), clear));
}

function preferred([dx, dy]: Point): number {
  if (Math.abs(dy) > Math.abs(dx)) return dy > 0 ? 0 : 1;
  return dx > 0 ? 2 : 3;
}

const RING_STEP = 10;
const CLEAR_REACH = Math.ceil((PLACE_CLEAR + SEAT_NAME_ROOM) / RING_STEP);
const NEAR_CELL = 100;
/** How far from the pointer, in cm, a new item goes to keep every name clear; past it, the nearest spot that overlaps no item wins. */
export const NAMES_REACH = 500;

/** The boxes that an own box moved to a point could come within clear of, looked up by the point's cell, so a full room is not searched box by box at every point. */
function nearOf(
  boxes: readonly Box[],
  own: Box,
  clear: number,
): (x: number, y: number) => number[] {
  const cells = new Map<number, number[]>();
  const cell = (v: number) => Math.floor(v / NEAR_CELL);
  const key = (cx: number, cy: number) => cx * 1_000_000 + cy;

  boxes.forEach((box, i) => {
    for (
      let cx = cell(box.x0 - clear - own.x1 - 1);
      cx <= cell(box.x1 + clear - own.x0 + 1);
      cx += 1
    )
      for (
        let cy = cell(box.y0 - clear - own.y1 - 1);
        cy <= cell(box.y1 + clear - own.y0 + 1);
        cy += 1
      ) {
        const near = cells.get(key(cx, cy));

        if (near == null) cells.set(key(cx, cy), [i]);
        else near.push(i);
      }
  });

  return (x, y) => cells.get(key(cell(x), cell(y))) ?? [];
}

const rings: Point[][] = [];

function ringOf(ring: number): Point[] {
  const known = rings[ring];

  if (known != null) return known;
  const tries: Point[] = [];

  for (let dx = -ring; dx <= ring; dx += 1) {
    const edge = Math.abs(dx) === ring;

    for (let dy = -ring; dy <= ring; dy += edge ? 1 : 2 * ring)
      tries.push([dx * RING_STEP, dy * RING_STEP]);
  }
  tries.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || preferred(a) - preferred(b));
  rings[ring] = tries;

  return tries;
}

/** An item as the plan draws it, in cm: its outline, the tint round it once chosen, and its name or badge. */
export interface Drawn {
  body: Box;
  chosen: Box;
  words: readonly Box[];
}

export type DrawnOf = (item: Item) => Drawn;

/** What a new item keeps clear of, past the items themselves; `mine` is what it would cover. */
export interface Clearance {
  drawnOf: DrawnOf;
  /** Below 50%, where words grow past the gaps between items, only the items themselves are kept clear. */
  zoomedOut?: boolean;
  namesKept?: (mine: readonly Box[]) => boolean;
  /** Whether the host can see it all where it lands, and how far from the pointer that can be. */
  sight?: { reach: number; sees: (mine: readonly Box[]) => boolean };
}

/** Whether an item moved to a point and chosen there covers no other item or its words, and has its own words clear and inside the walls. */
function staysLegible(
  item: Item,
  others: readonly Item[],
  room: Room,
  clearance: Clearance | undefined,
): ((x: number, y: number) => boolean) | null {
  if (clearance == null || clearance.zoomedOut === true) return null;
  const { drawnOf, namesKept } = clearance;
  const own = drawnOf({ ...item, x: 0, y: 0 });
  const theirs = others.map(drawnOf).flatMap(({ body, words }) => [body, ...words]);

  return (x, y) => {
    const words = own.words.map((box) => shifted(box, x, y));
    const mine = [shifted(own.chosen, x, y), ...words];

    return (
      words.every((box) => box.x0 >= 0 && box.y0 >= 0 && box.x1 <= room.w && box.y1 <= room.l) &&
      mine.every((box) => theirs.every((other) => apart(box, other, 0))) &&
      (namesKept == null || namesKept(mine))
    );
  };
}

function staysSeen(
  item: Item,
  clearance: Clearance | undefined,
): { last: number; at: (x: number, y: number) => boolean } | null {
  const sight = clearance?.sight;

  if (clearance == null || sight == null) return null;
  const { body, words } = clearance.drawnOf({ ...item, x: 0, y: 0 });

  return {
    last: Math.ceil(sight.reach / RING_STEP),
    at: (x, y) => sight.sees([body, ...words].map((box) => shifted(box, x, y))),
  };
}

const toTen = (value: number): number => Math.round(value / 10) * 10;

export function nearestFree(
  item: Item,
  items: readonly Item[],
  room: Room,
  from: Point,
  settle: (value: number) => number = toTen,
  clearance?: Clearance,
): Point {
  const others = items.filter((other) => other.id !== item.id);
  const spaces = others.map((other) => placingBox(other));
  const bodies = others.map((other) => bounds(other));
  const outlines = others.map((other) => outlineOf(other));
  const space = placingBox(item, [0, 0]);
  const body = bounds(item, [0, 0]);
  const outline = outlineOf({ ...item, x: 0, y: 0 });
  const crowding = nearOf(spaces, space, PLACE_CLEAR);
  const touching = nearOf(bodies, body, 0);
  const reachX = Math.max(room.w + 0.5 - body.x1 - from[0], from[0] + 0.5 + body.x0);
  const reachY = Math.max(room.l + 0.5 - body.y1 - from[1], from[1] + 0.5 + body.y0);
  const legible = staysLegible(item, others, room, clearance);
  const seen = staysSeen(item, clearance);
  const last = Math.min(
    Math.ceil(Math.max(room.w, room.l) / RING_STEP),
    Math.ceil((Math.max(reachX, reachY) + RING_STEP) / RING_STEP),
  );

  type Allowed = (x: number, y: number) => boolean;

  function search(rings: number, allowed?: Allowed): Point | null {
    let free: Point | null = null;
    let freeRing = 0;

    for (let ring = 0; ring <= rings; ring += 1) {
      if (free != null && ring > freeRing + CLEAR_REACH) return free;
      for (const [dx, dy] of ringOf(ring)) {
        const x = settle(from[0] + dx);
        const y = settle(from[1] + dy);
        const at = shifted(body, x, y);

        if (at.x0 < -0.5 || at.y0 < -0.5 || at.x1 > room.w + 0.5 || at.y1 > room.l + 0.5) continue;
        if (allowed != null && !allowed(x, y)) continue;
        const mine = shifted(space, x, y);

        const roomy = crowding(x, y).every((i) => apart(mine, spaces[i]!, PLACE_CLEAR));

        if (roomy) return [x, y];
        if (free != null) continue;
        const moved = outlineAt(outline, x, y);

        if (
          touching(x, y).every(
            (i) => apart(at, bodies[i]!, 0) || !outlinesOverlap(moved, outlines[i]!),
          )
        ) {
          free = [x, y];
          freeRing = ring;
        }
      }
    }

    return free;
  }

  function named(rings: number, allowed?: Allowed): Point | null {
    if (legible == null) return search(rings, allowed);
    const near = (x: number, y: number) =>
      Math.hypot(x - from[0], y - from[1]) <= NAMES_REACH &&
      (allowed == null || allowed(x, y)) &&
      legible(x, y);

    return search(Math.min(rings, NAMES_REACH / RING_STEP), near) ?? search(rings, allowed);
  }

  return (
    (seen == null ? null : named(Math.min(last, seen.last), seen.at)) ??
    named(last) ??
    within(item, room, from)
  );
}

/** As the API's FloorGeometry::inReadingOrder, for Tab, the List, the grid and Renumber: a line holds the items whose centres sit within half the first one's depth of it, so tables a few centimetres out of line don't read in a zigzag. */
export function readingOrder(items: readonly Item[]): Item[] {
  const left = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: Item[] = [];

  while (left.length > 0) {
    const first = left[0]!;
    const b = bounds(first);
    const reach = (b.y1 - b.y0) / 2;
    const line = left.filter((item) => Math.abs(item.y - first.y) <= reach);

    out.push(...line.sort((a, c) => a.x - c.x));
    for (const item of line) left.splice(left.indexOf(item), 1);
  }
  return out;
}

export function fitOf(
  width: number,
  height: number,
  room: Room,
  top: number = FIT_PAD.top,
): { s: number; ox: number; oy: number } {
  const w = width - FIT_PAD.left - FIT_PAD.right;
  const h = height - top - FIT_PAD.bottom;

  return centred(width, height, room, Math.max(0.05, Math.min(w / room.w, h / room.l)), top);
}

export function clampScale(s: number): number {
  return Math.min(LARGEST_SCALE, Math.max(SMALLEST_SCALE, s));
}

/** The plan's Fit the room, held to the zoom bar's 25% to 400%: a room too large to fit at 25% shows its centre (sc-57678), unless the floor under the bars still takes it, when its top wall and caption stay clear of the select bar (sc-222875). With Add to the room over the plan, the room stands above it, and one too tall for that starts at the top (sc-224520). */
export function planFitOf(
  width: number,
  height: number,
  room: Room,
  top: number = FIT_PAD.top,
  addTop: number | null = null,
): { s: number; ox: number; oy: number } {
  if (addTop == null) {
    const fit = centred(width, height, room, clampScale(fitOf(width, height, room, top).s), top);

    return top + room.l * fit.s <= height ? { ...fit, oy: Math.max(fit.oy, top) } : fit;
  }

  const line = height - addTop;
  const tallest = (line + WALL_UNDER - top) / room.l;
  const s = clampScale(Math.min(fitOf(width, height, room, top).s, tallest));
  const over = OVER_ROOM_ADD[detailOf(s) === 'out' ? 'words' : 'chairs'];
  const spare = line - over - top - room.l * s;

  return { ...centred(width, height, room, s, top), oy: top + Math.max(0, spare / 2) };
}

function centred(width: number, height: number, room: Room, s: number, top: number) {
  const w = width - FIT_PAD.left - FIT_PAD.right;
  const h = height - top - FIT_PAD.bottom;

  return { s, ox: FIT_PAD.left + (w - room.w * s) / 2, oy: top + (h - room.l * s) / 2 };
}

/** How far to slide the picture, in screen px, so a focused box (canvas px) shows clear of the floating bars (WCAG 2.2 2.4.11). Each axis is decided on its own: one where the box is larger than the view lines up with its top or left edge, and the bars are cleared along the other (sc-57361). */
export function intoView(
  box: Box,
  width: number,
  height: number,
  bars: readonly Box[] = [],
  margin = 8,
): Point {
  const left = FIT_PAD.left + margin;
  const right = width - FIT_PAD.right - margin;
  const top = FIT_PAD.top + margin;
  const bottom = height - FIT_PAD.bottom - margin;
  const slide = (from: number, to: number, lo: number, hi: number): number => {
    if (to - from > hi - lo || from < lo) return lo - from;
    if (to > hi) return hi - to;
    return 0;
  };
  const wide = box.x1 - box.x0 > right - left;
  const tall = box.y1 - box.y0 > bottom - top;
  let dx = slide(box.x0, box.x1, left, right);
  let dy = slide(box.y0, box.y1, top, bottom);

  for (const bar of bars) {
    if (wide && tall) break;
    const x0 = box.x0 + dx;
    const x1 = box.x1 + dx;
    const y0 = box.y0 + dy;
    const y1 = box.y1 + dy;

    if (x1 <= bar.x0 - margin || x0 >= bar.x1 + margin) continue;
    if (y1 <= bar.y0 - margin || y0 >= bar.y1 + margin) continue;
    const across: Point[] = [
      [bar.x0 - margin - x1, 0],
      [bar.x1 + margin - x0, 0],
    ];
    const along: Point[] = [
      [0, bar.y0 - margin - y1],
      [0, bar.y1 + margin - y0],
    ];
    const ways = wide ? along : tall ? across : [...across, ...along];
    const shortest = ways
      .filter(
        ([mx, my]) =>
          (wide || (x0 + mx >= left && x1 + mx <= right)) &&
          (tall || (y0 + my >= top && y1 + my <= bottom)),
      )
      .sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]))[0];

    if (shortest != null) {
      dx += shortest[0];
      dy += shortest[1];
    } else if (wide) {
      dy = top - box.y0;
    } else if (tall) {
      dx = left - box.x0;
    }
  }

  return [dx, dy];
}

export function percentOf(s: number): number {
  return Math.round((s / AT_100) * 100);
}

export function percentWritten(pct: number, locale = 'en'): string {
  return new Intl.NumberFormat(locale, { style: 'percent' }).format(pct / 100);
}

/** Under 50% a table is its outline, name and how full; from 50% its chairs; from 150% their numbers. */
export type Detail = 'out' | 'fit' | 'near';

export function detailOf(s: number): Detail {
  if (s < 0.25 - 1e-9) return 'out';
  return s >= 0.75 - 1e-9 ? 'near' : 'fit';
}

export function initials(name: string): string {
  const parts = name
    .replace(/^(Guest of|Chief Mrs|Chief|Dr|Mrs|Mr|Ms)\s+/u, '')
    .split(/\s+/u)
    .filter(Boolean);

  return `${parts[0]?.[0] ?? ''}${parts.at(-1)?.[0] ?? ''}`.toUpperCase();
}

export function usable(item: Item): number {
  return item.chairs.filter((chair) => chair.state !== 'unusable').length;
}

export function filled(item: Item): number {
  return item.chairs.filter((chair) => chair.state === 'taken' || chair.state === 'held').length;
}

export function free(item: Item): number {
  return item.chairs.filter((chair) => chair.state === 'empty').length;
}

export function ofWords(item: Item): string {
  return `${filled(item)} of ${usable(item)}`;
}

export function isTable(item: Item): boolean {
  return item.kind !== 'row' && item.kind !== 'single';
}

export function shapeWord(item: Item): string {
  switch (item.kind) {
    case 'round':
      return SW.roundTable;
    case 'rect':
      return SW.rectTable;
    case 'head':
      return SW.headTable;
    case 'cocktail':
      return SW.cocktailTable;
    case 'row':
      return say(SW.rowOf, { n: item.chairs.length });
    default:
      return SW.singleSeat;
  }
}

export function shapeShort(kind: Kind): string {
  return {
    round: SW.round,
    rect: SW.rect,
    head: SW.head,
    cocktail: SW.cocktail,
    row: SW.round,
    single: SW.round,
  }[kind];
}

export function sectionOf(plan: Plan, item: Item): Section | null {
  return plan.sections.find((one) => one.id === item.sec) ?? null;
}

export function sectionName(plan: Plan, item: Item): string {
  return sectionOf(plan, item)?.name ?? SW.noSection;
}

export function itemLine(plan: Plan, item: Item): string {
  return say(SW.itemLine, {
    shape: shapeWord(item),
    section: sectionName(plan, item),
    taken: filled(item),
    seats: usable(item),
  });
}

export function itemName(plan: Plan, item: Item, extra = ''): string {
  const kind = {
    round: SW.kindRound,
    rect: SW.kindRect,
    head: SW.kindHead,
    cocktail: SW.kindCocktail,
    row: say(SW.kindRow, { n: item.chairs.length }),
    single: SW.kindSingle,
  }[item.kind];
  const section = sectionOf(plan, item);

  return (
    say(SW.itemName, {
      name: item.name,
      kind,
      taken: filled(item),
      seats: usable(item),
      section: section == null ? '' : `, ${section.name}`,
    }) + extra
  );
}

const REPLY_WORD: Record<Reply, string> = {
  coming: SW.coming,
  notSure: SW.notSureYet,
  noReply: SW.noReply,
};

export function chairWord(chair: Chair): string {
  if (chair.state === 'taken') return chair.who ?? SW.taken;
  if (chair.proposed != null)
    return chair.proposed.startsWith('Guest of ')
      ? SW.proposedHeld
      : say(SW.proposedChair, { name: chair.proposed });
  return { held: SW.held, empty: SW.empty, unusable: SW.unusable }[chair.state];
}

/** Only the chair on the picture adds its guest's reply, Coming included (sc-5030); Tables and the List keep chairWord. */
export function chairSaid(chair: Chair): string {
  if (chair.state === 'taken' && chair.who != null)
    return `${chair.who}, ${REPLY_WORD[chair.reply ?? 'coming']}`;
  return chairWord(chair);
}

export function stateWord(state: ChairState): string {
  return { taken: SW.taken, held: SW.held, empty: SW.empty, unusable: SW.unusable }[state];
}

export function sectionLine(plan: Plan, id: string | null): string {
  const items = plan.items.filter((item) => item.sec === id);
  const tables = items.filter(isTable).length;
  const rows = items.filter((item) => item.kind === 'row').length;
  const singles = items.filter((item) => item.kind === 'single').length;
  const seats = items.reduce((sum, item) => sum + item.chairs.length, 0);
  const colour = plan.sections.find((one) => one.id === id)?.colour;
  const parts = [
    colour,
    tables > 0 || id != null ? many('tables', tables) : null,
    rows > 0 ? many('rows', rows) : null,
    singles > 0 ? many('singles', singles) : null,
    seats > 0 ? many('seatsCount', seats) : null,
  ].filter((part): part is string => part != null);

  return parts.join(' · ');
}

export function leastUsed(sections: readonly Section[]): Colour {
  const used = (colour: Colour) => sections.filter((one) => one.colour === colour).length;

  return COLOURS.reduce((best, colour) => (used(colour) < used(best) ? colour : best), COLOURS[0]!);
}

function natural(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

export function inSectionOrder(plan: Plan): Item[] {
  const order = (item: Item) => {
    const index = plan.sections.findIndex((one) => one.id === item.sec);

    return index < 0 ? plan.sections.length : index;
  };

  return [...plan.items].sort((a, b) => order(a) - order(b) || natural(a.name, b.name));
}

export function metres(cm: number): string {
  const m = cm / 100;

  return Number.isInteger(Math.round(m * 100) / 100) && Math.round(m * 100) % 100 === 0
    ? `${Math.round(m)} m`
    : `${m.toFixed(2)} m`;
}

export function feet(cm: number): string {
  const inches = Math.round(cm / 2.54);
  const ft = Math.floor(inches / 12);
  const left = inches - ft * 12;

  return left === 0 ? `${ft} ft` : `${ft} ft ${left} in`;
}

export function lengthOf(cm: number, units: Units): string {
  return units === 'us' ? feet(cm) : metres(cm);
}

export function sizeOf(cm: number, units: Units): string {
  return units === 'us' ? feet(cm) : String(Math.round(cm));
}

export function sizeWords(item: Item): string {
  return isRound(item) ? `${item.d ?? 0} cm` : `${item.w ?? 0} × ${item.l ?? 0} cm`;
}

export function readFeet(text: string): number | null {
  const typed = text
    .trim()
    .replaceAll('’', '′')
    .replaceAll("'", '′')
    .replaceAll('"', '″')
    .replaceAll('”', '″');
  const both = /^(\d+(?:\.\d+)?)\s*(?:ft|′)\s*(\d+(?:\.\d+)?)?\s*(?:in|″)?$/u.exec(typed);

  if (both != null) return (Number(both[1]) * 12 + Number(both[2] ?? 0)) * 2.54;
  const inches = /^(\d+(?:\.\d+)?)\s*(?:in|″)$/u.exec(typed);

  if (inches != null) return Number(inches[1]) * 2.54;
  return null;
}

export function readMetres(text: string): number | null {
  const typed = text.trim().replace(',', '.');
  const cm = /^(\d+(?:\.\d+)?)\s*cm$/u.exec(typed);

  if (cm != null) return Number(cm[1]);
  const m = /^(\d+(?:\.\d+)?)\s*(?:m)?$/u.exec(typed);

  return m == null ? null : Number(m[1]) * 100;
}

export function readPlace(text: string, units: Units): number | null {
  return units === 'us' ? readFeet(text) : readMetres(text);
}

export function readSize(text: string, units: Units): number | null {
  if (units === 'us') return readFeet(text);
  const typed = text.trim().replace(/\s*cm$/u, '');

  return /^\d+(?:\.\d+)?$/u.test(typed) ? Number(typed) : null;
}

/** A table's or a row's size (sc-5033, 8 Nov 2026): one that can't be read or is too small is refused beside its field, never reverted in silence. */
export function readItemSize(text: string, units: Units): { cm: number } | { refused: string } {
  const cm = readSize(text, units);

  if (units === 'us') {
    if (cm == null) return { refused: SW.usHint };
    return cm < 30.48 - 1e-6 ? { refused: SW.sizeMinFeet } : { cm };
  }
  return cm == null || cm < 30 ? { refused: SW.sizeMin } : { cm };
}

export const TABLE_LIMITS = {
  seats: 30,
  cm: { min: 40, max: 1000 },
  feet: { min: 16 * 2.54, max: 393 * 2.54 },
} as const;

function unitWords(value: number, unit: 'centimeter' | 'meter' | 'foot' | 'inch'): string {
  return new Intl.NumberFormat('en', { style: 'unit', unit, maximumFractionDigits: 2 }).format(
    value,
  );
}

export function limitWords(cm: number, units: Units): string {
  if (units === 'metric')
    return cm < 100 ? unitWords(cm, 'centimeter') : unitWords(cm / 100, 'meter');
  const inches = Math.round(cm / 2.54);
  const ft = unitWords(Math.floor(inches / 12), 'foot');

  return inches % 12 === 0
    ? ft
    : say(SW.feetInches, { feet: ft, inches: unitWords(inches % 12, 'inch') });
}

export function tableSizeRefusal(units: Units): string {
  const range = units === 'us' ? TABLE_LIMITS.feet : TABLE_LIMITS.cm;

  return say(SW.tableSize, {
    min: limitWords(range.min, units),
    max: limitWords(range.max, units),
  });
}

export function readTableSize(text: string, units: Units): { cm: number } | { refused: string } {
  const cm = readSize(text, units);
  const range = units === 'us' ? TABLE_LIMITS.feet : TABLE_LIMITS.cm;
  const refused = tableSizeRefusal(units);

  if (cm == null && units === 'us') return { refused: SW.usHint };
  if (cm == null || cm < range.min - 1e-6 || cm > range.max + 1e-6) return { refused };
  return { cm };
}

export function readTableSeats(
  text: string,
  cocktail: boolean,
): { n: number } | { refused: string } {
  const n = readCount(text);

  if (n == null || n < 1 || n > TABLE_LIMITS.seats)
    return { refused: cocktail ? SW.placesRange : SW.seatsRange };
  return { n };
}

export function readEnds(text: string, seats: number): { n: number } | { refused: string } {
  const n = readCount(text);

  if (n == null || n > seats) return { refused: say(SW.endsRange, { max: seats }) };
  return { n };
}

export function readCount(text: string): number | null {
  const typed = text.trim();

  return /^\d+$/u.test(typed) ? Number(typed) : null;
}

export const FEET_RANGE = { min: 7, max: 1640 } as const;

export function readRoom(
  text: string,
  which: 'width' | 'length',
  units: Units = 'metric',
): { cm: number } | { refused: string } {
  const typed = text.trim().replace(',', '.').replace(/\s*m$/u, '');

  if (typed === '') return { refused: which === 'width' ? SW.enterWidth : SW.enterLength };
  if (units === 'us') {
    const cm = readFeet(typed) ?? readFeet(`${typed} ft`);
    const ft = cm == null ? null : cm / 30.48;

    return ft == null || ft < FEET_RANGE.min || ft > FEET_RANGE.max + 0.99
      ? { refused: say(SW.roomRangeFeet, FEET_RANGE) }
      : { cm: Math.round(cm!) };
  }
  const value = Number(typed);

  if (!Number.isFinite(value) || value < 2 || value > 500) return { refused: SW.roomRange };
  return { cm: Math.round(value * 100) };
}

export function sameName(a: string, b: string): boolean {
  const plain = (value: string) =>
    value
      .normalize('NFD')
      .replaceAll(/\p{Diacritic}/gu, '')
      .trim()
      .toLocaleLowerCase('en');

  return plain(a) === plain(b);
}

export function nextName(items: readonly Item[], kind: Kind): { name: string; label?: string } {
  if (kind === 'row') {
    const used = items.filter((item) => item.kind === 'row').map((item) => item.label ?? '');
    const label =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((letter) => !used.includes(letter)) ?? 'Z';

    return { name: `Row ${label}`, label };
  }
  const stem = kind === 'single' ? 'Seat' : 'Table';
  let n = 1;

  while (items.some((item) => sameName(item.name, `${stem} ${n}`))) n += 1;
  return { name: `${stem} ${n}` };
}

export const DEFAULTS: Record<
  'round' | 'rect' | 'head' | 'cocktail',
  Partial<Item> & { seats: number }
> = {
  round: { d: 180, seats: 10 },
  rect: { w: 180, l: 76, ends: 0, seats: 6 },
  head: { w: 240, l: 76, ends: 0, seats: 4 },
  cocktail: { d: 60, seats: 4 },
};

export function newItem(kind: Kind, items: readonly Item[], at: Point): Item {
  const { name, label } = nextName(items, kind);
  const base: Item = {
    id: `new-${kind}-${items.length}-${Math.round(at[0])}`,
    kind,
    name,
    x: at[0],
    y: at[1],
    rot: 0,
    sec: null,
    chairs: [],
  };

  if (kind === 'row') return { ...base, label, spacing: 50, chairs: emptyChairs(10) };
  if (kind === 'single') return { ...base, chairs: emptyChairs(1) };
  const { seats, ...shape } = DEFAULTS[kind];

  return { ...base, ...shape, chairs: emptyChairs(seats) };
}

export function emptyChairs(count: number): Chair[] {
  return Array.from({ length: count }, () => ({ state: 'empty' }));
}

/** Past the walls a new item has no preview, and a click adds none. */
export function onRoomFloor([x, y]: Point, room: Room): boolean {
  return x >= 0 && y >= 0 && x <= room.w && y <= room.l;
}

/** Where a click at a point puts a new item, which is also where its preview shows. */
export function landing(
  kind: Kind,
  plan: { items: readonly Item[]; room: Room },
  at: Point,
  units: Units,
  snap: boolean,
  clearance?: Clearance,
): Item {
  const draft = newItem(kind, plan.items, at);
  const settle = (value: number) => snapTo(value, units, snap);
  const from: Point = [settle(at[0]), settle(at[1])];
  const [x, y] = nearestFree(draft, plan.items, plan.room, from, settle, clearance);

  return { ...draft, x, y };
}

/** sc-4000's squeeze: below 55 cm a chair, never on a cocktail table. */
export function squeezed(item: Item): boolean {
  if (item.kind === 'cocktail' || item.kind === 'row' || item.kind === 'single') return false;
  if (item.kind === 'round') return (Math.PI * (item.d ?? 180)) / item.chairs.length < 55;
  const { top, right, bottom, left } = sidesOf(item);
  const w = item.w ?? 180;
  const l = item.l ?? 76;
  const room = [
    top > 0 ? w / top : Infinity,
    bottom > 0 ? w / bottom : Infinity,
    right > 0 ? l / right : Infinity,
    left > 0 ? l / left : Infinity,
  ];

  return Math.min(...room) < 55;
}

export function squeezeWords(item: Item): string {
  return say(SW.squeeze, { n: item.chairs.length, size: sizeWords(item) });
}

export function keepSeats(item: Item): number {
  let last = 0;

  item.chairs.forEach((chair, index) => {
    if (chair.state === 'taken' || chair.state === 'held') last = index + 1;
  });

  return last;
}

export function withSeats(item: Item, seats: number): Item {
  const chairs = item.chairs.slice(0, seats);

  while (chairs.length < seats) chairs.push({ state: 'empty' });
  return { ...item, chairs, ends: Math.min(item.ends ?? 0, seats) };
}

export function endsLine(item: Item): string {
  const { top, right, bottom, left } = sidesOf(item);

  if (item.kind === 'head') {
    return right + left > 0
      ? say(SW.headEndsLine, { n: bottom, left, right })
      : say(SW.headLine, { n: bottom });
  }
  return say(SW.endsLine, { left, right, a: top, b: bottom });
}

/** A shape change resets the size to the new shape's default and keeps the seats (sc-4000). */
export function reshaped(
  item: Item,
  kind: 'round' | 'rect' | 'head' | 'cocktail',
): { item: Item; note: string } {
  const { seats: _seats, ...shape } = DEFAULTS[kind];
  const next: Item = {
    ...item,
    kind,
    d: undefined,
    w: undefined,
    l: undefined,
    ends: undefined,
    rot: 0,
    ...shape,
  };
  const word = {
    round: 'round',
    rect: 'rectangular',
    head: 'head table',
    cocktail: 'cocktail table',
  }[kind];

  return {
    item: next,
    note: say(SW.sizeReset, { shape: word, size: sizeWords(next), n: next.chairs.length }),
  };
}

export function copyOf(item: Item, items: readonly Item[], room: Room): Item {
  const { name, label } = nextName(items, item.kind);
  const copy: Item = {
    ...item,
    id: `copy-${item.id}-${items.length}`,
    name,
    label,
    chairs: item.chairs.map((chair) => (chair.state === 'unusable' ? chair : { state: 'empty' })),
  };
  const [x, y] = nearestFree(copy, items, room, [item.x, item.y + 420]);

  return { ...copy, x, y };
}

export function seatedIn(items: readonly Item[]): number {
  return items.reduce(
    (sum, item) => sum + item.chairs.filter((chair) => chair.state === 'taken').length,
    0,
  );
}

export function planCounts(plan: Plan): string {
  const sections = plan.sections.length;
  const tables = plan.items.filter(isTable).length;
  const rows = plan.items.filter((item) => item.kind === 'row').length;
  const singles = plan.items.filter((item) => item.kind === 'single').length;

  return listed(
    [
      sections > 0 ? many('sections', sections) : null,
      tables > 0 ? many('tables', tables) : null,
      rows > 0 ? many('rows', rows) : null,
      singles > 0 ? many('singles', singles) : null,
    ].filter((part): part is string => part != null),
  );
}

/** Deleting a section names every kind it leaves with no section, the verb from the total; an empty section says nothing (sc-54060). */
export function sectionDeleteWords(items: readonly Item[], sec: string): string {
  const inIt = items.filter((item) => item.sec === sec);
  const tables = inIt.filter(isTable).length;
  const rows = inIt.filter((item) => item.kind === 'row').length;
  const singles = inIt.filter((item) => item.kind === 'single').length;
  const counts = listed(
    [
      tables > 0 ? many('tables', tables) : null,
      rows > 0 ? many('rows', rows) : null,
      singles > 0 ? many('singles', singles) : null,
    ].filter((part): part is string => part != null),
  );

  return counts === '' ? '' : many('sectionDeleteBody', tables + rows + singles, { counts });
}

/** Delete the plan's ask (pm, 8 Nov 2026): what it deletes, sections counted, then who loses a seat, held chairs too; a sentence with nothing to say is left out. */
export function deletePlanWords(plan: Plan): string {
  const counts = planCounts(plan);
  const seated = plan.items.reduce((sum, item) => sum + filled(item), 0);
  const guests = seated === 0 ? SW.deletePlanNobody : many('deletePlanSeated', seated);

  return counts === '' ? guests : `${say(SW.deletePlanDeletes, { counts })} ${guests}`;
}

/** Free chairs side by side, round a table or along a row, for a party of n: the first run that fits, else null. */
export function sideBySide(item: Item, n: number): number[] | null {
  const count = item.chairs.length;
  const ring = item.kind !== 'row';

  for (let start = 0; start < count; start += 1) {
    const run: number[] = [];

    for (let step = 0; step < n; step += 1) {
      const index = start + step;

      if (!ring && index >= count) break;
      const at = index % count;

      if (item.chairs[at]?.state !== 'empty') break;
      run.push(at);
    }
    if (run.length === n) return run;
  }

  return null;
}

export function firstFree(item: Item, n: number, from = 0): number[] {
  const count = item.chairs.length;
  const out: number[] = [];

  for (let step = 0; step < count && out.length < n; step += 1) {
    const at = (from + step) % count;

    if (item.chairs[at]?.state === 'empty') out.push(at);
  }

  return out;
}

export function membersOf(party: Party): string[] {
  return party.behind === true ? [...party.companions] : [party.name, ...party.companions];
}

export function seatAt(item: Item, party: Party, chairs: readonly number[]): Item {
  const who = membersOf(party);
  const named = who.length - Math.min(party.unnamed ?? 0, party.companions.length);

  return {
    ...item,
    chairs: item.chairs.map((chair, index) => {
      const at = chairs.indexOf(index);

      return at < 0 || who[at] == null
        ? chair
        : {
            state: 'taken',
            who: who[at],
            party: party.id,
            reply: party.reply,
            ...(at >= named && { unnamed: true as const }),
          };
    }),
  };
}

const SHARE_GROUP = 'Share tables with guests (sc-4022)';
const AUTO_GROUP = 'Auto-seat by group (sc-4019)';

const PRINT_FEATURES = 'The floor plan with the room’s features (sc-110753)';
const PRINT_CROWDED = 'The crowded floor plan (sc-111738)';
const PRINT_PARTS = 'The plan on several pages (sc-124567)';

export const SEATING_STATES = [
  { key: 'plan', name: 'The plan in use, nothing chosen', group: 'The plan' },
  {
    key: 'planWide',
    name: 'A 40 m × 18 m room: the caption under the select bar (sc-115089)',
    group: 'The plan',
  },
  {
    key: 'planTall',
    name: 'An 18 m × 24 m room: the caption under the select bar',
    group: 'The plan',
  },
  {
    key: 'planNarrow',
    name: 'A 10 m × 30 m room: the caption under the select bar',
    group: 'The plan',
  },
  {
    key: 'planSlim',
    name: 'A 12 m × 20 m room: the caption under the select bar at 641 to 720 (sc-222875)',
    group: 'The plan',
  },
  {
    key: 'planLongRoom',
    name: 'A long room name under the select bar',
    group: 'The plan',
  },
  { key: 'noPlan', name: 'No seating plan yet', group: 'The plan' },
  { key: 'startBlank', name: 'Start the plan, Length blank', group: 'The plan' },
  { key: 'startRange', name: 'Start the plan, out of range', group: 'The plan' },
  { key: 'newPlan', name: 'A new plan, an empty room', group: 'The plan' },
  {
    key: 'featuresNoTable',
    name: 'A stage and a bar, no table yet: the banner at the top (sc-114994)',
    group: 'The plan',
  },
  {
    key: 'featuresNoTableWide',
    name: 'A 40 m room with a stage, no table yet: the banner clears the caption',
    group: 'The plan',
  },
  {
    key: 'featuresNoTableTall',
    name: 'An 18 m × 24 m room with a stage, no table yet: the caption above the banner',
    group: 'The plan',
  },
  {
    key: 'featuresNoTableNarrow',
    name: 'A 10 m × 30 m room with a stage, no table yet: the caption above the banner',
    group: 'The plan',
  },
  {
    key: 'featuresNoTableLong',
    name: 'A long room name with a stage, no table yet: the name gives way before the banner',
    group: 'The plan',
  },
  {
    key: 'featuresNoTableLongWide',
    name: 'A long room name, 40 m, with a stage: the caption below the banner, whole',
    group: 'The plan',
  },
  { key: 'loading', name: 'Loading', group: 'The plan' },
  { key: 'failed', name: 'Could not load', group: 'The plan' },
  { key: 'readOnly', name: 'Read only, Can view', group: 'The plan' },
  {
    key: 'readOnlyTable',
    name: 'Read only, a rectangular table chosen',
    group: 'The plan',
  },
  {
    key: 'readOnlyTableUs',
    name: 'Read only, a default rectangular table in feet',
    group: 'The plan',
  },
  { key: 'zoomOut', name: 'Zoomed out, 40%', group: 'The plan' },
  { key: 'corner', name: 'One corner at 200%, seat 9 chosen', group: 'The plan' },
  { key: 'sparse', name: 'The sparse plan, one table', group: 'The plan' },
  { key: 'roomSettings', name: 'Room settings', group: 'The room and its sections' },
  { key: 'shrinkRefused', name: 'A smaller room, refused', group: 'The room and its sections' },
  { key: 'deletePlan', name: 'Delete the plan asks first', group: 'The room and its sections' },
  {
    key: 'roomChanged',
    name: 'A colleague changed the room (412)',
    group: 'The room and its sections',
  },
  { key: 'usCustomary', name: 'Feet and inches', group: 'The room and its sections' },
  { key: 'sectionAdd', name: 'Add a section', group: 'The room and its sections' },
  { key: 'sectionTaken', name: 'A section name already used', group: 'The room and its sections' },
  { key: 'sectionBlank', name: 'A section with no name', group: 'The room and its sections' },
  { key: 'sectionLimit', name: 'A 31st section', group: 'The room and its sections' },
  { key: 'sectionEdit', name: 'Edit a section', group: 'The room and its sections' },
  { key: 'sectionDelete', name: 'Delete a section', group: 'The room and its sections' },
  {
    key: 'sectionDeleteRows',
    name: 'Delete a section of rows and single seats',
    group: 'The room and its sections',
  },
  {
    key: 'sectionDeleteEmpty',
    name: 'Delete an empty section',
    group: 'The room and its sections',
  },
  { key: 'addMenu', name: 'Add table, the four shapes', group: 'Tables, rows and seats' },
  { key: 'placing', name: 'Placing a round table', group: 'Tables, rows and seats' },
  {
    key: 'placingFree',
    name: 'Placing a round table, Snap to grid off',
    group: 'Tables, rows and seats',
  },
  { key: 'placed', name: 'Placed, its fields open', group: 'Tables, rows and seats' },
  {
    key: 'zoomAbove',
    name: 'The zoom above the folded bar, as in pt at 1024',
    group: 'Tables, rows and seats',
  },
  {
    key: 'zoomAboveMap',
    name: 'The zoom above the folded bar, the small map above it',
    group: 'Tables, rows and seats',
  },
  {
    key: 'rowStepped',
    name: 'Saved and Print a line down, as at 1024',
    group: 'Tables, rows and seats',
  },
  {
    key: 'tapChooses',
    name: 'A click chooses a table for Arrange',
    group: 'Tables, rows and seats',
  },
  { key: 'rect', name: 'A rectangular table', group: 'Tables, rows and seats' },
  { key: 'head', name: 'The head table', group: 'Tables, rows and seats' },
  { key: 'cocktail', name: 'A cocktail table', group: 'Tables, rows and seats' },
  { key: 'shapeChanged', name: 'Round to rectangular', group: 'Tables, rows and seats' },
  { key: 'squeeze', name: 'The squeeze warning', group: 'Tables, rows and seats' },
  { key: 'nameTaken', name: 'A table name already used', group: 'Tables, rows and seats' },
  { key: 'belowSeated', name: 'Fewer seats than guests', group: 'Tables, rows and seats' },
  { key: 'fieldBlank', name: 'A table’s name left blank', group: 'Tables, rows and seats' },
  { key: 'seatsRange', name: 'Seats out of range', group: 'Tables, rows and seats' },
  { key: 'sizeRange', name: 'A size out of range', group: 'Tables, rows and seats' },
  { key: 'notNumber', name: 'A size that is not a number', group: 'Tables, rows and seats' },
  { key: 'endsRange', name: 'More on the ends than seats', group: 'Tables, rows and seats' },
  { key: 'chair', name: 'A chair chosen', group: 'Tables, rows and seats' },
  { key: 'unusable', name: 'A chair marked unusable', group: 'Tables, rows and seats' },
  {
    key: 'unusableRefused',
    name: 'A taken chair can’t be marked',
    group: 'Tables, rows and seats',
  },
  { key: 'duplicated', name: 'Duplicate', group: 'Tables, rows and seats' },
  { key: 'deleteTable', name: 'Delete a table', group: 'Tables, rows and seats' },
  { key: 'deleteEmpty', name: 'Delete an empty table', group: 'Tables, rows and seats' },
  {
    key: 'tableChanged',
    name: 'A colleague changed the table (412)',
    group: 'Tables, rows and seats',
  },
  { key: 'rowAdded', name: 'Add row', group: 'Tables, rows and seats' },
  { key: 'rowTurned', name: 'A turned row, seat 4 chosen', group: 'Tables, rows and seats' },
  { key: 'rowLabelTaken', name: 'A row label already used', group: 'Tables, rows and seats' },
  { key: 'rowBelowSeated', name: 'A row shortened past a guest', group: 'Tables, rows and seats' },
  { key: 'deleteRow', name: 'Delete a row', group: 'Tables, rows and seats' },
  { key: 'seatAdded', name: 'Add seat', group: 'Tables, rows and seats' },
  { key: 'seatNameTaken', name: 'A seat name already used', group: 'Tables, rows and seats' },
  {
    key: 'rowChanged',
    name: 'A colleague changed the row (412)',
    group: 'Tables, rows and seats',
  },
  {
    key: 'seatChanged',
    name: 'A colleague changed the seat (412)',
    group: 'Tables, rows and seats',
  },
  { key: 'drag', name: 'Dragging Table 10', group: 'Moving and the keyboard' },
  { key: 'resize', name: 'Resizing Table 9', group: 'Moving and the keyboard' },
  { key: 'turn', name: 'R turns Table 9', group: 'Moving and the keyboard' },
  { key: 'several', name: 'Three chosen, moved together', group: 'Moving and the keyboard' },
  { key: 'overlap', name: 'Overlapping Table 8', group: 'Moving and the keyboard' },
  { key: 'wall', name: 'Stopped at the wall', group: 'Moving and the keyboard' },
  { key: 'acrossRefused', name: 'Across typed past the wall', group: 'Moving and the keyboard' },
  { key: 'saving', name: 'Saving…', group: 'Moving and the keyboard' },
  { key: 'retrying', name: 'Couldn’t save, trying again', group: 'Moving and the keyboard' },
  { key: 'notSaved', name: 'This change wasn’t saved', group: 'Moving and the keyboard' },
  { key: 'stepRefused', name: 'A step refused (412)', group: 'Moving and the keyboard' },
  { key: 'tabOrder', name: 'Tab order', group: 'Moving and the keyboard' },
  { key: 'arrows', name: 'Shift and → moves a metre', group: 'Moving and the keyboard' },
  { key: 'duplicateKey', name: '⌘ D duplicates', group: 'Moving and the keyboard' },
  {
    key: 'screenReader',
    name: 'A screen reader entering the room',
    group: 'Moving and the keyboard',
  },
  { key: 'boxDrawing', name: 'A box drawn on empty floor, tables joining', group: 'Choosing many' },
  { key: 'addOff', name: 'Add to choice off, Table 1 chosen', group: 'Choosing many' },
  { key: 'addOn', name: 'Add to choice on, its hint and rules', group: 'Choosing many' },
  {
    key: 'addBox',
    name: 'Add to choice on, a box adding a row and a seat',
    group: 'Choosing many',
  },
  { key: 'addMixed', name: 'Add to choice on, a mixed choice of 6', group: 'Choosing many' },
  { key: 'selectAll', name: 'Select all', group: 'Choosing many' },
  { key: 'kindMenu', name: 'Select all of a kind', group: 'Choosing many' },
  { key: 'selection', name: 'Six tables chosen, the Selection panel', group: 'Choosing many' },
  { key: 'spaceTwo', name: 'Two chosen, Space evenly off', group: 'Choosing many' },
  { key: 'aligned', name: 'Lined up on their top edges, with Undo', group: 'Choosing many' },
  { key: 'gridOpen', name: 'Arrange in a grid, the outline', group: 'Choosing many' },
  { key: 'gridWall', name: 'A grid crossing the wall, amber', group: 'Choosing many' },
  { key: 'gridEdge', name: 'A grid refused at the wall', group: 'Choosing many' },
  { key: 'gridWide', name: 'A grid wider than the room', group: 'Choosing many' },
  { key: 'gridFields', name: 'Columns and Gap out of range', group: 'Choosing many' },
  { key: 'gridFeet', name: 'A gap out of range, in feet', group: 'Choosing many' },
  { key: 'renumberOpen', name: 'Renumber, a row in the choice', group: 'Choosing many' },
  { key: 'renumberClash', name: 'Renumber, a name already taken', group: 'Choosing many' },
  { key: 'renumberBlank', name: 'Renumber, Start at blank', group: 'Choosing many' },
  { key: 'sectionOpen', name: 'Section for five tables', group: 'Choosing many' },
  { key: 'duplicatedMany', name: 'Duplicate, the copies chosen', group: 'Choosing many' },
  { key: 'deleteMany', name: 'Delete 6 tables, guests seated', group: 'Choosing many' },
  { key: 'deleteManyEmpty', name: 'Delete 3 tables, nobody seated', group: 'Choosing many' },
  { key: 'deleteMixed', name: 'Delete 3 items, mixed kinds', group: 'Choosing many' },
  {
    key: 'deleteManyChanged',
    name: '6 tables deleted, a freed guest seated since',
    group: 'Choosing many',
  },
  { key: 'toolChanged', name: 'A colleague changed one first (412)', group: 'Choosing many' },
  {
    key: 'readOnlyMany',
    name: 'Read only, nothing to choose for changing',
    group: 'Choosing many',
  },
  { key: 'presenceOne', name: 'Priya Shah is here', group: 'Who else is here' },
  {
    key: 'presenceComesGoes',
    name: 'Priya Shah joins, then leaves (sc-222875)',
    group: 'Who else is here',
  },
  { key: 'presenceChose', name: 'Priya Shah has chosen Table 7', group: 'Who else is here' },
  { key: 'presenceBoth', name: 'You and Priya Shah chose Table 7', group: 'Who else is here' },
  { key: 'presenceSix', name: 'Six people here', group: 'Who else is here' },
  { key: 'presenceViewer', name: 'A viewer’s choice', group: 'Who else is here' },
  {
    key: 'presenceStackWall',
    name: 'Five colleagues on Table 2 by the top wall, the bar showing',
    group: 'Who else is here',
  },
  {
    key: 'presenceSeatTables',
    name: 'Tables: Julien Moreau has chosen seat 2 of Table 9',
    group: 'Who else is here',
  },
  {
    key: 'presenceSeatList',
    name: 'List: Julien Moreau’s seat, Table 9 open',
    group: 'Who else is here',
  },
  {
    key: 'presenceTwoTables',
    name: 'Tables: two colleagues on Table 7, three on Table 4',
    group: 'Who else is here',
  },
  {
    key: 'presenceTwoList',
    name: 'List: two colleagues on Table 7, three on Table 4',
    group: 'Who else is here',
  },
  {
    key: 'presenceFiveTables',
    name: 'Tables: five colleagues on Table 4, the fifth as +1, four on Tables 3 and 6',
    group: 'Who else is here',
  },
  {
    key: 'presenceChairFive',
    name: 'Tables: five colleagues on seat 1 of Table 6, the third to fifth as +3',
    group: 'Who else is here',
  },
  {
    key: 'presenceBothTables',
    name: 'Tables: you and Priya Shah chose Table 7',
    group: 'Who else is here',
  },
  { key: 'reconnecting', name: 'Reconnecting', group: 'Who else is here' },
  { key: 'left', name: 'Priya Shah left', group: 'Who else is here' },
  { key: 'arriving', name: 'A colleague’s change arrives', group: 'Who else is here' },
  { key: 'seat', name: 'Seat: Without a seat 12', group: 'Seating guests' },
  {
    key: 'householdWithout',
    name: 'A household coming without its named guest: Ifeoma Okonkwo-Williams + 2 (sc-5223)',
    group: 'Seating guests',
  },
  {
    key: 'householdPlaceLeft',
    name: 'That household with only its unnamed place waiting: Guest of Chief Okonkwo-Williams',
    group: 'Seating guests',
  },
  {
    key: 'companionsLeft',
    name: 'A lead seated with Seat just, two unnamed companions waiting: Guest of Amaka Eze + 1 (sc-177723)',
    group: 'Seating guests',
  },
  { key: 'picked', name: 'A party picked, every table free or Full', group: 'Seating guests' },
  {
    key: 'pickedOut',
    name: 'A party picked at 40%, the table the target',
    group: 'Seating guests',
  },
  {
    key: 'chairLabel',
    name: 'A party picked at 150%, a chair’s label on hover',
    group: 'Seating guests',
  },
  {
    key: 'pickedTight',
    name: 'A party picked, tables close together: each free tag where it can be read',
    group: 'Seating guests',
  },
  { key: 'seated', name: 'Seated, with Undo', group: 'Seating guests' },
  { key: 'apart', name: 'Not side by side', group: 'Seating guests' },
  { key: 'full', name: 'A full table', group: 'Seating guests' },
  { key: 'short', name: 'Too small for the party', group: 'Seating guests' },
  { key: 'swap', name: 'A taken chair: Swap', group: 'Seating guests' },
  { key: 'race', name: 'Someone took the seat first', group: 'Seating guests' },
  {
    key: 'raceSeated',
    name: 'Someone took the seat first, and a colleague has seated the guest',
    group: 'Seating guests',
  },
  { key: 'undoRefused', name: 'Undo refused', group: 'Seating guests' },
  { key: 'tableGuests', name: 'A table’s guests', group: 'Seating guests' },
  { key: 'moveAll', name: 'Move everyone to…', group: 'Seating guests' },
  {
    key: 'moveAllNone',
    name: 'Move everyone to…, no other table has room',
    group: 'Seating guests',
  },
  {
    key: 'moveAllThree',
    name: 'Move everyone to…, three tables have room',
    group: 'Seating guests',
  },
  {
    key: 'moveAllMany',
    name: 'Move everyone to…, 17 tables have room: the list scrolls',
    group: 'Seating guests',
  },
  { key: 'undone', name: 'Undone: the message stays, focus on it', group: 'Seating guests' },
  { key: 'emptyTable', name: 'An empty table', group: 'Seating guests' },
  { key: 'everyoneSeated', name: 'Everyone coming has a seat', group: 'Seating guests' },
  { key: 'nobodyComing', name: 'Nobody coming yet', group: 'Seating guests' },
  { key: 'noMatch', name: 'A search that matches nobody', group: 'Seating guests' },
  { key: 'notSureYet', name: 'Not sure yet and no reply too', group: 'Seating guests' },
  { key: 'tables', name: 'The Tables view', group: 'Seating guests' },
  { key: 'tablesPicked', name: 'The Tables view, a party picked', group: 'Seating guests' },
  {
    key: 'tablesChair',
    name: 'The Tables view, a guest picked and a free chair under the pointer',
    group: 'Seating guests',
  },
  {
    key: 'tablesSwap',
    name: 'The Tables view, a taken chair tapped: Swap with',
    group: 'Seating guests',
  },
  {
    key: 'tablesMoving',
    name: 'The Tables view, a seated guest picked to move',
    group: 'Seating guests',
  },
  { key: 'tablesMoved', name: 'The Tables view, a seated guest moved', group: 'Seating guests' },
  { key: 'tablesMoveAll', name: 'The Tables view, Move everyone to…', group: 'Seating guests' },
  {
    key: 'tablesMoveAllNone',
    name: 'The Tables view, Move everyone to…, no other table has room',
    group: 'Seating guests',
  },
  {
    key: 'tablesMoveAllThree',
    name: 'The Tables view, Move everyone to…, three tables have room',
    group: 'Seating guests',
  },
  {
    key: 'tablesMoveAllMany',
    name: 'The Tables view, Move everyone to…, 17 tables have room: the list scrolls',
    group: 'Seating guests',
  },
  { key: 'tablesUndone', name: 'The Tables view, Undone', group: 'Seating guests' },
  {
    key: 'accessPicked',
    name: 'A party picked, what each wrote in Access, Other under their row (sc-202198)',
    group: 'Seating guests',
  },
  {
    key: 'accessPickedOne',
    name: 'A party picked, only the unnamed companion wrote in Access, Other',
    group: 'Seating guests',
  },
  {
    key: 'accessPickedNone',
    name: 'A party picked, neither wrote in Access, Other: no text and no label',
    group: 'Seating guests',
  },
  {
    key: 'accessCompanion',
    name: 'The unnamed companion picked, their own Access, Other',
    group: 'Seating guests',
  },
  {
    key: 'accessNone',
    name: 'A guest picked who wrote nothing in Access, Other',
    group: 'Seating guests',
  },
  {
    key: 'accessTable',
    name: 'The List, All, Table 10 opened: each Access, Other on its own seat’s line',
    group: 'Seating guests',
  },
  {
    key: 'accessRow',
    name: 'The List, All, Row A opened: each Access, Other on its own seat’s line',
    group: 'Seating guests',
  },
  {
    key: 'accessSeat',
    name: 'The List, All, By the door opened: the unnamed companion’s Access, Other',
    group: 'Seating guests',
  },
  {
    key: 'accessFloor',
    name: 'The Floor plan, Table 10 selected: each Access, Other on its own seat’s line in the panel',
    group: 'Seating guests',
  },
  {
    key: 'accessLong',
    name: 'A party picked, a 100-character Access, Other',
    group: 'Seating guests',
  },
  {
    key: 'accessLongSeated',
    name: 'The List, All, a 100-character Access, Other at Table 10',
    group: 'Seating guests',
  },
  {
    key: 'accessReadOnly',
    name: 'The List, Can view: no Access, Other',
    group: 'Seating guests',
  },
  {
    key: 'accessNoGuests',
    name: 'A party picked without Guests: Manage: no Access, Other',
    group: 'Seating guests',
  },
  { key: 'list', name: 'The List view', group: 'Seating guests' },
  { key: 'listOpen', name: 'The List, Table 8 opened', group: 'Seating guests' },
  {
    key: 'listSeated',
    name: 'The List, Table 7 opened, nobody picked: chairs to pick, Unseat, the row’s actions',
    group: 'Seating guests',
  },
  {
    key: 'listMoving',
    name: 'The List, a seated guest picked: Seat here, Swap with',
    group: 'Seating guests',
  },
  {
    key: 'listSwap',
    name: 'The List, a guest picked from Without a seat: Swap with',
    group: 'Seating guests',
  },
  { key: 'listUnseated', name: 'The List, a guest unseated, with Undo', group: 'Seating guests' },
  {
    key: 'listUndoRefused',
    name: 'The List, a guest unseated and their chair taken since: Undo refused',
    group: 'Seating guests',
  },
  { key: 'listReadOnly', name: 'The List, Table 7 opened, Can view', group: 'Seating guests' },
  { key: 'listMoveAll', name: 'The List, Move everyone to…', group: 'Seating guests' },
  {
    key: 'listMoveAllNone',
    name: 'The List, Move everyone to…, no other table has room',
    group: 'Seating guests',
  },
  {
    key: 'listMoveAllThree',
    name: 'The List, Move everyone to…, three tables have room',
    group: 'Seating guests',
  },
  {
    key: 'listMoveAllMany',
    name: 'The List, Move everyone to…, 17 tables have room: the list scrolls',
    group: 'Seating guests',
  },
  { key: 'listUndone', name: 'The List, Undone', group: 'Seating guests' },
  { key: 'print', name: 'Print', group: 'Print and paper' },
  {
    key: 'printA4',
    name: 'Print, an organisation in the United Kingdom: A4',
    group: 'Print and paper',
  },
  {
    key: 'printLetter',
    name: 'Print, an organisation in the United States: US Letter',
    group: 'Print and paper',
  },
  { key: 'printPreparing', name: 'Print, preparing', group: 'Print and paper' },
  { key: 'printDone', name: 'Print, downloaded', group: 'Print and paper' },
  {
    key: 'printFloorDone',
    name: 'Print, the floor plan downloaded as an image',
    group: 'Print and paper',
  },
  { key: 'printWhoPreparing', name: 'Print, preparing Who sits where', group: 'Print and paper' },
  { key: 'printWhoDone', name: 'Print, Who sits where downloaded', group: 'Print and paper' },
  { key: 'printFailed', name: 'Print, failed', group: 'Print and paper' },
  { key: 'printReadOnly', name: 'Print, read only', group: 'Print and paper' },
  { key: 'paperFloor', name: 'Paper: the floor plan, A4', group: 'Print and paper' },
  { key: 'paperFloorLetter', name: 'Paper: the floor plan, US Letter', group: 'Print and paper' },
  { key: 'paperFloorImage', name: 'Paper: the floor plan, image', group: 'Print and paper' },
  {
    key: 'paperFeatures',
    name: 'The room’s features and a wheelchair space, A4',
    group: PRINT_FEATURES,
  },
  { key: 'paperFeaturesLetter', name: 'The room’s features, US Letter', group: PRINT_FEATURES },
  { key: 'paperFeaturesImage', name: 'The room’s features, image', group: PRINT_FEATURES },
  { key: 'paperFeaturesTurned', name: 'An oval area turned to 45°', group: PRINT_FEATURES },
  {
    key: 'paperFeaturesSpaces',
    name: 'A wheelchair space empty and one taken',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesLong',
    name: 'Long names typed in Spanish, French and Portuguese',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesCrowded',
    name: 'A bar whose middle falls under Table 10’s name',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesHemmed',
    name: 'A small pillar with names between it and every spot beside it',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesEdge',
    name: 'A pillar whose edge Table 9’s name covers, its only clear spot beyond that name',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesCorner',
    name: 'A pillar whose far corner Table 2’s name clips, named just below it',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesSpacePillar',
    name: 'A pillar beside Table 7’s empty wheelchair space, named clear of it',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesSpaceTaken',
    name: 'The same pillar with the wheelchair space taken',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesSpaceLetter',
    name: 'The same pillar with the space taken, US Letter',
    group: PRINT_FEATURES,
  },
  {
    key: 'paperFeaturesSpaceBoxed',
    name: 'A pillar whose every spot beside it covers a wheelchair space or a name',
    group: PRINT_FEATURES,
  },
  { key: 'paperFeaturesDense', name: '120 tables and 20 features', group: PRINT_FEATURES },
  {
    key: 'paperFeaturesWide',
    name: 'A long room whose Exit goes to a narrow margin, drawn smaller',
    group: PRINT_FEATURES,
  },
  {
    key: 'crowdedA4',
    name: 'QA’s 120 tables, Table 1 to Table 120: references and the key, A4',
    group: PRINT_CROWDED,
  },
  { key: 'crowdedLetter', name: 'The same on Letter: the key at 7 pt', group: PRINT_CROWDED },
  { key: 'crowdedImage', name: 'The same as the image', group: PRINT_CROWDED },
  {
    key: 'crowdedNumbers',
    name: 'Tables named 1 to 120: each carries its own name',
    group: PRINT_CROWDED,
  },
  {
    key: 'crowdedRenamed',
    name: 'Table 5 renamed 12: it carries 12, and Table 12 carries 5',
    group: PRINT_CROWDED,
  },
  {
    key: 'crowdedLong',
    name: 'A table with an 84-character name, wrapping whole',
    group: PRINT_CROWDED,
  },
  { key: 'crowdedLongLetter', name: 'The long name on Letter', group: PRINT_CROWDED },
  {
    key: 'crowdedFeatures',
    name: 'The 120 tables with sc-110753’s 20 features',
    group: PRINT_CROWDED,
  },
  {
    key: 'crowdedMixed',
    name: 'Sections, a row, single seats, and a table named 12 beside Table 12',
    group: PRINT_CROWDED,
  },
  {
    key: 'crowdedFeaturesLetter',
    name: 'The 120 tables with the features on Letter: two names above the plan',
    group: PRINT_CROWDED,
  },
  {
    key: 'crowdedSmall',
    name: '120 tables of 40 cm, A4: every reference on a line',
    group: PRINT_CROWDED,
  },
  {
    key: 'crowdedRefused',
    name: '200 tables of 40 cm: Print refuses the floor plan (before sc-124567)',
    group: PRINT_CROWDED,
  },
  {
    key: 'crowdedNamesRefused',
    name: 'sc-110753’s named grid on US Letter: Print refuses the floor plan',
    group: PRINT_CROWDED,
  },
  {
    key: 'partsA4',
    name: '200 tables of 40 cm in 60 × 40 m, A4: the overview and 4 parts',
    group: PRINT_PARTS,
  },
  {
    key: 'partsSmallRoom',
    name: '200 tables of 40 cm in 40 × 26 m, A4: 2 upright parts',
    group: PRINT_PARTS,
  },
  { key: 'partsLetter', name: 'The 200 tables on US Letter', group: PRINT_PARTS },
  {
    key: 'partsSpace',
    name: 'The 200 tables with a wheelchair space at Table 8, in Part A',
    group: PRINT_PARTS,
  },
  {
    key: 'partsTwo',
    name: '120 tables in a 60 × 20 m room: 2 parts',
    group: PRINT_PARTS,
  },
  { key: 'partsSix', name: 'Tables set out over the whole hall: 6 parts', group: PRINT_PARTS },
  {
    key: 'partsNine',
    name: 'Tables 1.8 m apart over the whole hall: 9 parts',
    group: PRINT_PARTS,
  },
  { key: 'partsImage', name: 'The 200 tables as the Image (PNG): the .zip', group: PRINT_PARTS },
  {
    key: 'partsFeatures',
    name: 'The 200 tables around the Garden exit on the A|B edge: each part page names its features (sc-145401)',
    group: PRINT_PARTS,
  },
  {
    key: 'partsMiddleFeature',
    name: 'Tables 1.8 m apart with a pillar in the middle part: its name off the plan (sc-145401)',
    group: PRINT_PARTS,
  },
  {
    key: 'partsOnCut',
    name: 'The 200 tables with Table 201 on the A|B cut and Table 202 on the B|D cut: references inside their part, items cut off at the strip (sc-149337)',
    group: PRINT_PARTS,
  },
  {
    key: 'partsRefused',
    name: 'Tables 1.6 m apart: refused even on 9 parts',
    group: PRINT_PARTS,
  },
  { key: 'partsPreparing', name: 'Print, preparing the floor plan', group: PRINT_PARTS },
  { key: 'paperLists', name: 'Paper: table lists, page 1', group: 'Print and paper' },
  { key: 'paperListsEnd', name: 'Paper: table lists, page 3', group: 'Print and paper' },
  { key: 'paperNobody', name: 'Paper: table lists, nobody seated', group: 'Print and paper' },
  { key: 'paperCard', name: 'Paper: a table card', group: 'Print and paper' },
  { key: 'paperCardTop', name: 'Paper: the head table’s card', group: 'Print and paper' },
  {
    key: 'paperWho',
    name: 'Paper: who sits where, page 1, A4, page breaks estimated',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoLetter',
    name: 'Paper: who sits where, page 1, US Letter, page breaks estimated',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoEnd',
    name: 'Paper: who sits where, last page, A4, page breaks estimated',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoEndLetter',
    name: 'Paper: who sits where, last page, US Letter, page breaks estimated',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoNobody',
    name: 'Paper: who sits where, nobody seated, A4',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoNobodyLetter',
    name: 'Paper: who sits where, nobody seated, US Letter',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoGuests',
    name: 'Paper: who sits where, unnamed companions after their host, A4',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoGuestsLetter',
    name: 'Paper: who sits where, unnamed companions after their host, US Letter',
    group: 'Print and paper',
  },
  {
    key: 'paperListsLongWord',
    name: 'Paper: table lists, page 1, a 120-character one-word name and venue (sc-137985)',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoLongWord',
    name: 'Paper: who sits where, page 1, A4, a 120-character one-word name and venue, page breaks estimated (sc-137985)',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoLongWordLetter',
    name: 'Paper: who sits where, page 1, US Letter, a 120-character one-word name and venue, page breaks estimated (sc-137985)',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoLongWordEnd',
    name: 'Paper: who sits where, last page, A4, a 120-character one-word name and venue, page breaks estimated (sc-137985)',
    group: 'Print and paper',
  },
  {
    key: 'paperWhoLongWordEndLetter',
    name: 'Paper: who sits where, last page, US Letter, a 120-character one-word name and venue, page breaks estimated (sc-137985)',
    group: 'Print and paper',
  },
  {
    key: 'paperFloorLongWord',
    name: 'Paper: floor plan, A4, a 120-character one-word name and venue (sc-137985)',
    group: 'Print and paper',
  },
  {
    key: 'paperFloorLongWordLetter',
    name: 'Paper: floor plan, US Letter, a 120-character one-word name and venue (sc-137985)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardLongWord',
    name: 'Paper: a table card, Table 12, A4, a 120-character one-word event name (sc-138040)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardLongWordLetter',
    name: 'Paper: a table card, Table 12, US Letter, a 120-character one-word event name (sc-138040)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardLongWordName',
    name: 'Paper: a table card, a 30-character one-word table name, A4, a 120-character one-word event name (sc-138040)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardLongWordNameLetter',
    name: 'Paper: a table card, a 30-character one-word table name, US Letter, a 120-character one-word event name (sc-138040)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardTopLetter',
    name: 'Paper: the head table’s card, US Letter, 99 pt (sc-134110)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardWords',
    name: 'Paper: a table card, “The bride’s university friends”, A4, 72 pt (sc-134110)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardWordsLetter',
    name: 'Paper: a table card, “The bride’s university friends”, US Letter, 72 pt (sc-134110)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardCjk',
    name: 'Paper: a table card, 30 Chinese characters, A4, shrunk to 64 pt (sc-134110)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardCjkLetter',
    name: 'Paper: a table card, 30 Chinese characters, US Letter, shrunk to 64 pt (sc-134110)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardHangul',
    name: 'Paper: a table card, 30 Korean characters, A4, whole at 72 pt (sc-134110)',
    group: 'Print and paper',
  },
  {
    key: 'paperCardHangulLetter',
    name: 'Paper: a table card, 30 Korean characters, US Letter, whole at 72 pt (sc-134110)',
    group: 'Print and paper',
  },
  { key: 'autoBefore', name: 'Auto-seat by group, before a run', group: AUTO_GROUP },
  { key: 'autoAsk', name: 'The confirmation: who it seats', group: AUTO_GROUP },
  { key: 'autoNobody', name: 'Nobody to seat: the button disabled', group: AUTO_GROUP },
  {
    key: 'autoProposed',
    name: 'Proposed: the room, the tray and the announcement',
    group: AUTO_GROUP,
  },
  {
    key: 'autoLeftOver',
    name: 'Proposed, a smaller room: every reason left over',
    group: AUTO_GROUP,
  },
  { key: 'autoAccepted', name: 'One table accepted, with Undo', group: AUTO_GROUP },
  { key: 'autoChanged', name: 'A table changed since: Accept refused', group: AUTO_GROUP },
  { key: 'autoAllChanged', name: 'Accept all with a changed table', group: AUTO_GROUP },
  {
    key: 'autoReplace',
    name: 'Run again: the confirmation replaces Priya Shah’s',
    group: AUTO_GROUP,
  },
  { key: 'autoTables', name: 'Proposed, in the Tables view', group: AUTO_GROUP },
  { key: 'autoList', name: 'Proposed, in the List view', group: AUTO_GROUP },
  { key: 'autoReadOnly', name: 'Without seating.manage: no button', group: AUTO_GROUP },
  ...LIST_SEATING_KEYS.map((key) => ({
    key,
    name: LIST_SEATING_STATES[key],
    group: LIST_GROUP,
  })),
  ...NOTE_KEYS.map((key) => ({ key, name: NOTE_STATES[key], group: NOTE_GROUP })),
  ...FEATURE_KEYS.map((key) => ({ key, name: FEATURE_STATES[key], group: FEATURE_GROUP })),
  ...LAYOUT_KEYS.map((key) => ({ key, name: LAYOUT_STATES[key], group: LAYOUT_GROUP })),
  ...UNDO_KEYS.map((key) => ({ key, name: UNDO_STATES[key], group: UNDO_GROUP })),
  { key: 'shareNotShared', name: SHARE_STATES.shareNotShared.name, group: SHARE_GROUP },
  { key: 'shareAllSeated', name: SHARE_STATES.shareAllSeated.name, group: SHARE_GROUP },
  { key: 'shareBySet', name: SHARE_STATES.shareBySet.name, group: SHARE_GROUP },
  { key: 'shareByBlank', name: SHARE_STATES.shareByBlank.name, group: SHARE_GROUP },
  { key: 'shareByAfterEvent', name: SHARE_STATES.shareByAfterEvent.name, group: SHARE_GROUP },
  { key: 'shareByPast', name: SHARE_STATES.shareByPast.name, group: SHARE_GROUP },
  { key: 'shareByPassed', name: SHARE_STATES.shareByPassed.name, group: SHARE_GROUP },
  { key: 'shareConfirm', name: SHARE_STATES.shareConfirm.name, group: SHARE_GROUP },
  { key: 'shareFailed', name: SHARE_STATES.shareFailed.name, group: SHARE_GROUP },
  { key: 'shareShared', name: SHARE_STATES.shareShared.name, group: SHARE_GROUP },
  { key: 'shareConfirmStop', name: SHARE_STATES.shareConfirmStop.name, group: SHARE_GROUP },
  { key: 'shareStopped', name: SHARE_STATES.shareStopped.name, group: SHARE_GROUP },
  { key: 'shareReadOnly', name: SHARE_STATES.shareReadOnly.name, group: SHARE_GROUP },
  { key: 'shareReadOnlyShared', name: SHARE_STATES.shareReadOnlyShared.name, group: SHARE_GROUP },
  { key: 'longName', name: 'A 120-character event name', group: 'The breadcrumb' },
  { key: 'longNameFr', name: 'A 120-character event name, in French', group: 'The breadcrumb' },
  {
    key: 'crumbWidths',
    name: 'The header band at 320 and 375, English and French',
    group: 'The breadcrumb',
  },
  { key: 'crumbFocus', name: 'A focused link, its ring whole', group: 'The breadcrumb' },
] as const;

export type SeatingState = (typeof SEATING_STATES)[number]['key'];

const LONG_STATES: readonly (SeatingState | null)[] = ['longName', 'longNameFr'];

export function crumbOf(
  state: SeatingState | null,
  name: string,
): { name: string; lang: CrumbLang } {
  return {
    name: LONG_STATES.includes(state) ? LONG_NAME : name,
    lang: state === 'longNameFr' ? 'fr' : 'en',
  };
}

export function seatingStateOf(raw: string | null): SeatingState | null {
  return SEATING_STATES.find((one) => one.key === raw)?.key ?? null;
}

const GROUPS = [...new Set(SEATING_STATES.map((one) => one.group))];

export const SEATING_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = GROUPS.map(
  (group) => ({
    name: group,
    states: SEATING_STATES.filter((one) => one.group === group).map((one) => ({
      to: one.key === 'plan' ? SEATING_AT : `${SEATING_AT}?state=${one.key}`,
      name: one.name,
    })),
  }),
);
