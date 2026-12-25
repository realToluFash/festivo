import { usualPaper } from '@soirely/domain';

import {
  CARD_RINGS,
  CHAIR_MARKS,
  type Pad,
  type Point,
  type Room,
  type View,
  feetInches,
  filled,
  free,
  inReadingOrder,
  metres,
  cardScale,
  detailOf,
  usable,
} from './SeatingGeometry.ts';
import {
  COLOURS,
  type ColourName,
  NO_SECTION_EDGE,
  type Item,
  type Kind,
  type Party,
  type Person,
  type Section,
} from './SeatingSample.ts';
import { proposedWord } from '../assistant/seatProposal.ts';
import type { LayoutPick } from './SeatingLayouts.ts';
import { W, say } from './SeatingWords.ts';

/** A zoom on a point: in the middle of the room's box, or that many points in from its right or bottom edge. */
export interface Zoom {
  s: number;
  centre: Point;
  from?: { right?: number; bottom?: number };
}

/** Every ?state= of seating-a-spec §6, by the names both demos use; the app opens the plan in use for a state it does not have. */
export const SEATING_STATES = [
  'plan',
  'noPlan',
  'startBlank',
  'startRange',
  'newPlan',
  'loading',
  'failed',
  'readOnly',
  'offline',
  'backOnline',
  'offlineNoPlan',
  'offlineStart',
  'layCard',
  'layCardNone',
  'layFrom',
  'layFromChosen',
  'layFromNothing',
  'layFromNone',
  'layFromDeleted',
  'layFromFailed',
  'layUseFailed',
  'layFromOffline',
  'layFromDrops',
  'layFromFeet',
  'layFromLong',
  'layConflict',
  'layUsed',
  'offlineRoom',
  'offlineSectionDrops',
  'offlineSectionBack',
  'offlineSectionEdit',
  'offlineDeletePlan',
  'zoomOut',
  'corner',
  'roomSettings',
  'shrinkRefused',
  'deletePlan',
  'roomChanged',
  'usCustomary',
  'sectionAdd',
  'sectionKeysUp',
  'sectionTaken',
  'sectionBlank',
  'sectionLimit',
  'sectionEdit',
  'sectionDelete',
  'sectionDeleteRows',
  'sectionDeleteEmpty',
  'sparse',
  'addMenu',
  'placing',
  'placed',
  'rect',
  'head',
  'cocktail',
  'shapeChanged',
  'squeeze',
  'nameTaken',
  'belowSeated',
  'fieldBlank',
  'seatsRange',
  'sizeRange',
  'notNumber',
  'endsRange',
  'chair',
  'unusable',
  'unusableRefused',
  'duplicated',
  'deleteTable',
  'deleteEmpty',
  'tableChanged',
  'rowAdded',
  'rowTurned',
  'rowLabelTaken',
  'rowBelowSeated',
  'deleteRow',
  'seatAdded',
  'seatNameTaken',
  'rowChanged',
  'seatChanged',
  'drag',
  'dragRight',
  'dragBottom',
  'dragCorner',
  'resize',
  'resizeRight',
  'turn',
  'several',
  'overlap',
  'wall',
  'acrossRefused',
  'keysUp',
  'saving',
  'retrying',
  'notSaved',
  'stepRefused',
  'tabOrder',
  'arrows',
  'duplicateKey',
  'screenReader',
  'presenceOne',
  'presenceChose',
  'presenceBoth',
  'presenceChoseFit',
  'presenceBothFit',
  'presenceSix',
  'presenceViewer',
  'presenceSeatTables',
  'presenceSeatList',
  'presenceTwoTables',
  'presenceTwoList',
  'presenceFiveTables',
  'presenceChairFive',
  'presenceBothTables',
  'presenceStack',
  'presenceStackOut',
  'presenceStackSeat',
  'presenceStackChosen',
  'presenceStackWall',
  'reconnecting',
  'left',
  'arriving',
  'tapChooses',
  'sectionChosen',
  'sectionNone',
  'sectionLong',
  'seat',
  'householdWithout',
  'householdPlaceLeft',
  'companionsLeft',
  'picked',
  'seated',
  'apart',
  'full',
  'short',
  'swap',
  'race',
  'raceSeated',
  'raceSeatedLong',
  'undoRefused',
  'tableGuests',
  'moveAll',
  'emptyTable',
  'everyoneSeated',
  'nobodyComing',
  'noMatch',
  'notSureYet',
  'tables',
  'tablesPicked',
  'list',
  'listOpen',
  'listNames',
  'listSwap',
  'listChair',
  'listAllOpen',
  'listAllChair',
  'listRefused',
  'listRaceSeated',
  'listReadOnly',
  'listShort',
  'liveListOpen',
  'liveListLeaves',
  'accessPicked',
  'accessPickedLow',
  'accessPickedOne',
  'accessPickedNone',
  'accessCompanion',
  'accessNone',
  'accessTable',
  'accessLong',
  'accessLongSeated',
  'accessReadOnly',
  'accessNoGuests',
  'print',
  'printLetter',
  'printImage',
  'printPreparing',
  'printDone',
  'printFailed',
  'printReadOnly',
  'printOffline',
  'refresh',
  'guestSeat',
  'guestNoSeat',
  'guestCanView',
  'changePlan',
  'changePlanNear',
  'changeTables',
  'changeList',
] as const;

export type SeatingState = (typeof SEATING_STATES)[number];

export function seatingStateOf(value: string | undefined): SeatingState | null {
  return SEATING_STATES.find((state) => state === value) ?? null;
}

export type Layout = 'phone' | 'portrait' | 'landscape';
export type ViewName = 'Floor plan' | 'Tables' | 'List';
export type Tab = 'Arrange' | 'Seat';
export type ListTab = 'With space' | 'Full' | 'All';
export type SaveLine = 'saved' | 'saving' | 'retry' | 'failed';
export type Load = 'ready' | 'loading' | 'failed' | 'noPlan' | 'start' | 'layouts';
export type ArrangeShows = 'room' | 'roomSettings' | 'sectionAdd' | 'sectionEdit' | 'sectionLimit';
export type Doc = 'Table lists' | 'Table cards' | 'Floor plan' | 'Who sits where';
export const DOCS: readonly Doc[] = ['Table lists', 'Table cards', 'Floor plan', 'Who sits where'];
export type FileKind = 'pdf' | 'png';
/** The files each document comes as: the Floor plan also as an image (sc-5032, sc-5034). */
export const FILES: Record<Doc, readonly FileKind[]> = {
  'Table lists': ['pdf'],
  'Table cards': ['pdf'],
  'Floor plan': ['pdf', 'png'],
  'Who sits where': ['pdf'],
};

const SHEET_PAPER = { a4: 'A4', letter: 'Letter' } as const;

/** The paper Print opens on: the organisation's country's usual size, never the phone's language (sc-127585). */
export function sheetPaper(country: string): 'A4' | 'Letter' {
  return SHEET_PAPER[usualPaper(country)];
}

export interface Bar {
  kind: 'tint' | 'amber' | 'white';
  words: string;
  undo?: boolean;
  cancel?: boolean;
  placing?: boolean;
  glyph?: 'tick' | 'offline';
}

export type Ask =
  | { kind: 'deletePlan' }
  | { kind: 'deleteSection'; key: string }
  | { kind: 'deleteItem'; id: string }
  | { kind: 'swap'; id: string; chair: number };

export type Pop =
  | { kind: 'short'; id: string }
  | { kind: 'swap'; id: string; chair: number }
  | { kind: 'addMenu' }
  | { kind: 'people' }
  | { kind: 'select'; field: 'Section' | 'Shape' | 'Rotation' };

export type Sheet =
  | { kind: 'table'; id: string }
  | { kind: 'move'; id: string; chair: number }
  | { kind: 'short'; id: string }
  | { kind: 'print' };

/** A colleague's choice of an item, or of one of its seats; `seat` counts chairs from 0 (sc-4719). */
export interface Choice {
  who: Person;
  seat?: number;
}

/** Each item's colleagues, in the order they chose it. */
export type Rings = Readonly<Record<string, readonly Choice[]>>;

/** The colleagues' choices on an item: never a viewer's, and none while your own connection is down (sc-4719, sc-60717). */
export function choicesOn(m: Seating, id: string): readonly Choice[] {
  if (m.presence === 'reconnecting') return [];
  return (m.rings[id] ?? []).filter((one) => !one.who.viewer);
}

/** Every item a colleague has chosen, with all who chose it in the order they did, as the Floor plan rings them (sc-140932). */
export function ringsOf(m: Seating): Record<string, readonly Choice[]> {
  const rings: Record<string, readonly Choice[]> = {};
  Object.keys(m.rings).forEach((id) => {
    const choices = choicesOn(m, id);
    if (choices.length > 0) rings[id] = choices;
  });
  return rings;
}

/** What a Tables card draws for its colleagues: a ring for each of the first four, in the order they chose it, and how many more the fourth ring's +n counts (sc-138508). */
export function cardMarks(choices: readonly Choice[]): { rings: readonly Choice[]; more: number } {
  return {
    rings: choices.slice(0, CARD_RINGS),
    more: Math.max(0, choices.length - CARD_RINGS),
  };
}

/** Who the panel's note names: each colleague who chose the whole table or row, once, in the order they chose it; a seat's choosers stay ringed but unnamed, as on the desk (sc-140932). */
export function namedOn(choices: readonly Choice[]): readonly string[] {
  return [...new Set(choices.filter((one) => one.seat == null).map((one) => one.who.name))];
}

/** Every colleague on one chair, uncapped, as the List's chair line shows and names them; only a card's drawing caps them (sc-139836). */
export function onChair(choices: readonly Choice[], seat: number): readonly Choice[] {
  return choices.filter((one) => one.seat === seat);
}

/** What a chair on a Tables card's drawing marks: up to three colleagues ringed; from the fourth, the first two ringed and how many more the +n in the third pill's place counts (sc-139836). */
export function chairMarks(
  choices: readonly Choice[],
  seat: number,
): { rings: readonly Choice[]; more: number } {
  const on = onChair(choices, seat);
  const ringed = on.length > CHAIR_MARKS ? CHAIR_MARKS - 1 : on.length;
  return { rings: on.slice(0, ringed), more: on.length - ringed };
}

/** ", chosen by Priya Shah and Ana Souza, seat 2 chosen by Julien Moreau", what a marked card, row or room item adds to its name. */
export function chosenWords(choices: readonly Choice[]): string {
  const whole = choices.filter((one) => one.seat == null).map((one) => one.who.name);
  const seats = [...new Set(choices.flatMap((one) => (one.seat == null ? [] : [one.seat])))].map(
    (seat) =>
      say.seatChosenBy(seat + 1, say.names(onChair(choices, seat).map((one) => one.who.name))),
  );
  return (whole.length === 0 ? '' : say.chosenBy(say.names(whole))) + seats.join('');
}

/** What a chair adds to its name when colleagues chose it. */
export function chairChosenWords(choices: readonly Choice[], seat: number): string {
  const names = onChair(choices, seat).map((one) => one.who.name);
  return names.length === 0 ? '' : say.chosenBy(say.names(names));
}

export interface Fields {
  drafts: Record<string, string>;
  errors: Record<string, string>;
  warn: string | null;
  note: string | null;
  added: string | null;
  changedBy: string | null;
  focus: string | null;
}

export interface Snapshot {
  items: Item[];
  tray: Party[];
  notYet: Party[];
}

/** A colleague seats a party at a table. */
export interface Seat {
  party: string;
  at: string;
}

export interface Seating {
  layout: Layout;
  load: Load;
  day: boolean;
  readOnly: boolean;
  offline: boolean;
  /** Offline, and the connection comes back on its own a moment after the state opens (sc-5034). */
  comingBack: boolean;
  /** Online, and the connection drops on its own a moment after the state opens, with whatever is open left open (sc-5034, #154413). */
  goingOff: boolean;
  /** A colleague's seat on its way, which lands live a moment after the state opens (sc-5034). */
  incoming: Seat | null;
  /** The organisation's country code, as its settings hold it: Print's paper and its line follow it (sc-127585). */
  country: string;
  units: 'metric' | 'us';
  room: Room;
  items: Item[];
  sections: Section[];
  tray: Party[];
  /** sc-202198: each person's Access, Other as they entered it, by the name the room shows; empty without Guests: Manage. */
  requests: Readonly<Record<string, string>>;
  /** Not sure yet or No reply and without a seat: shown, and pickable, while Also show is on (sc-5033, 12 Dec). */
  notYet: Party[];
  view: ViewName;
  tab: Tab;
  arrange: ArrangeShows;
  sectionKey: string | null;
  chosen: string | null;
  chair: number | null;
  picked: string | null;
  lit: string[];
  bar: Bar | null;
  undo: Snapshot | null;
  undoRefuses: boolean;
  save: SaveLine;
  people: Person[];
  presence: 'chips' | 'reconnecting';
  rings: Rings;
  ask: Ask | null;
  pop: Pop | null;
  sheet: Sheet | null;
  fields: Fields;
  start: { name: string; width: string; length: string; errors: Record<string, string> };
  /** Start from a layout on the tablet: the organisation's layouts and the one chosen (sc-158852). */
  layouts: LayoutPick;
  roomDraft: { name: string; width: string; length: string; error: string | null };
  outside: string[];
  wallAt: number | null;
  sectionForm: { name: string; colour: ColourName; error: string | null; keysUp?: boolean };
  zoom: Zoom | null;
  shown: View | null;
  size: { w: number; h: number; pad: Pad } | null;
  ghost: Item | null;
  tip: { words: string; at: Point } | null;
  placing: Kind | null;
  placeAnother: boolean;
  snap: boolean;
  listTab: ListTab;
  listOpen: string | null;
  /** Where a screen reader goes once the open row leaves its tab: the next row, the one before, or the tab's empty line (sc-138425). */
  listFocus: { to: string; n: number } | null;
  tableFilter: string | null;
  trayOpen: boolean;
  search: string;
  group: string | null;
  showNotYet: boolean;
  paper: 'A4' | 'Letter';
  preparing: Doc | null;
  printAs: FileKind;
  printFailed: Doc | null;
  refreshing: boolean;
  spoken: string | null;
  guest: 'seat' | 'noSeat' | null;
  held: boolean;
  /** The next id for anything made in the demo (an item, a section, a guest sent back), so no two share one. */
  serial: number;
}

export const NO_FIELDS: Fields = {
  drafts: {},
  errors: {},
  warn: null,
  note: null,
  added: null,
  changedBy: null,
  focus: null,
};

export function hexOf(colour: ColourName): string {
  return COLOURS.find(([name]) => name === colour)?.[1] ?? NO_SECTION_EDGE;
}

export function sectionOf(m: Seating, key: string | null): Section | null {
  return m.sections.find((section) => section.key === key) ?? null;
}

export function sectionName(m: Seating, it: Item): string {
  return sectionOf(m, it.sec)?.name ?? W.noSection;
}

export function itemOf(m: Seating, id: string | null): Item | null {
  return m.items.find((it) => it.id === id) ?? null;
}

export const seatedId = (item: string, chair: number): string => `seat:${item}:${chair}`;

/** Where a guest sits, by name: the item and the chair's index, or none (sc-4027, sc-145124). */
export function seatOf(m: Seating, who: string): { item: string; chair: number } | null {
  for (const it of m.items) {
    const chair = it.chairs.findIndex((c) => c.state === 'taken' && c.who === who);
    if (chair >= 0) return { item: it.id, chair };
  }
  return null;
}

export function seatOfPick(id: string | null): { item: string; chair: number } | null {
  const [kind, item, chair] = (id ?? '').split(':');
  return kind === 'seat' && item != null && chair != null ? { item, chair: Number(chair) } : null;
}

export const isPickedChair = (m: Seating, id: string, chair: number): boolean => {
  const seat = seatOfPick(m.picked);
  return seat?.item === id && seat.chair === chair;
};

export function cardChairTargets(m: Seating, it: Item): { chair: number; mine: boolean }[] {
  if (detailOf(cardScale(it)) === 'out') return [];
  const own = seatOfPick(m.picked);
  const held = own?.item === it.id ? [{ chair: own.chair, mine: true }] : [];
  const taken =
    m.picked == null
      ? []
      : it.chairs.flatMap((chair, i) =>
          chair.state === 'taken' && !isPickedChair(m, it.id, i) ? [{ chair: i, mine: false }] : [],
        );
  return [...held, ...taken];
}

export function swapLine(m: Seating, id: string, chair: number): string {
  const who = itemOf(m, id)?.chairs[chair]?.who ?? '';
  const seat = seatOfPick(m.picked);
  const from = seat == null ? null : itemOf(m, seat.item);
  return seat == null || from == null
    ? say.swapLine(who)
    : say.swapTo(who, from.name, seat.chair + 1);
}

export function partyOf(m: Seating, id: string | null): Party | null {
  const inTray = unseated(m).find((p) => p.id === id);
  const seat = seatOfPick(id);
  if (inTray != null || seat == null || id == null) return inTray ?? null;
  const chair = itemOf(m, seat.item)?.chairs[seat.chair];
  const who = chair?.who;
  return who == null
    ? null
    : { id, lead: who, plus: 0, group: '', reply: chair?.reply ?? null, companions: [] };
}

export const isTable = (it: Item): boolean => it.kind !== 'row' && it.kind !== 'single';
export const partySize = (p: Party): number => 1 + p.plus;

/** While a guest is picked the room lights every table, row and seat their party fits at whole, on the phone and the tablet alike (sc-4027, sc-145124); otherwise what the last act lit. */
export function litNow(m: Seating): readonly string[] {
  const party = partyOf(m, m.picked);
  return party == null
    ? m.lit
    : m.items.filter((it) => free(it) >= partySize(party)).map((it) => it.id);
}
export const partyWho = (p: Party): string => p.lead;

/** A person's own Access, Other, or null: Can view never gets it, and nor does anyone without Guests: Manage (sc-202198). */
export function requestOf(m: Seating, who: string): string | null {
  const request = m.readOnly ? '' : (m.requests[who] ?? '').trim();
  return request === '' ? null : request;
}

const SHAPE: Record<Kind, string> = {
  round: 'Round table',
  rect: 'Rectangular table',
  head: 'Head table',
  cocktail: 'Cocktail table',
  row: 'Row',
  single: 'Single seat',
};

export function shapeWord(it: Item): string {
  return it.kind === 'row' ? `Row of ${it.chairs.length} seats` : SHAPE[it.kind];
}

export const SHAPE_CHOICES = ['Round', 'Rectangular', 'Head', 'Cocktail'] as const;
export const SHAPE_KIND: Record<(typeof SHAPE_CHOICES)[number], Kind> = {
  Round: 'round',
  Rectangular: 'rect',
  Head: 'head',
  Cocktail: 'cocktail',
};

export function shapeChoice(it: Item): string {
  return SHAPE[it.kind].replace(' table', '');
}

export function ofWords(it: Item): string {
  return say.of(filled(it), usable(it));
}

export function titleLine(m: Seating, it: Item): string {
  return say.titleLine(shapeWord(it), sectionName(m, it), ofWords(it));
}

/** sc-4007's name for an item: "Table 4, round, 8 of 10 seats taken, Stage side". */
export function accName(m: Seating, it: Item): string {
  const kind = {
    round: 'round',
    rect: 'rectangular',
    head: 'head table',
    cocktail: 'cocktail',
    row: `row of ${it.chairs.length}`,
    single: 'single seat',
  }[it.kind];
  const by = chosenWords(choicesOn(m, it.id));
  return say.accName(it.name, kind, filled(it), usable(it), sectionOf(m, it.sec)?.name ?? null, by);
}

export function length(m: Seating, cm: number): string {
  return m.units === 'us' ? feetInches(cm) : metres(cm);
}

export function roomLine(m: Seating): string {
  return say.roomLine(m.room.name, `${length(m, m.room.w)} × ${length(m, m.room.l)}`);
}

/** Coming guests only: a seated guest who is Not sure yet or has not replied counts in neither number (sc-4016). */
export const seatedCount = (items: readonly Item[]): number =>
  items.reduce(
    (n, it) => n + it.chairs.filter((c) => c.state === 'taken' && c.reply == null).length,
    0,
  );
/** Delete the plan's seated guests: a held chair is a person with a place too (pm and ux, 8 Nov 2026). */
export const placedCount = (items: readonly Item[]): number =>
  items.reduce((n, it) => n + filled(it), 0);
/** Nobody coming is waiting or placed: a seated undecided guest does not count (sc-5033). */
export const nobodyComing = (m: Seating): boolean =>
  m.tray.length === 0 &&
  m.items.every((it) =>
    it.chairs.every((c) => c.state !== 'held' && (c.state !== 'taken' || c.reply != null)),
  );
export const freeCount = (items: readonly Item[]): number =>
  items.reduce((n, it) => n + free(it), 0);
export const tableCount = (items: readonly Item[]): number => items.filter(isTable).length;
export const trayCount = (tray: readonly Party[]): number =>
  tray.reduce((n, p) => n + partySize(p), 0);

export function summaryLine(m: Seating, coming: number, words = say.summary): string {
  return words(tableCount(m.items), seatedCount(m.items), coming, freeCount(m.items));
}

export const withSpace = (items: readonly Item[]): Item[] => items.filter((it) => free(it) > 0);
export const fullOnes = (items: readonly Item[]): Item[] => items.filter((it) => free(it) <= 0);

/** The List, in the room's reading order rather than by section (sc-4016, 28 Nov). */
export function listed(items: readonly Item[], tab: ListTab): Item[] {
  const ordered = inReadingOrder(items);
  if (tab === 'With space') return withSpace(ordered);
  return tab === 'Full' ? fullOnes(ordered) : ordered;
}

/** Each section's row: its colour's name, its tables and its seats (sc-3998). */
export function sectionRowLine(m: Seating, key: string): string {
  const its = m.items.filter((it) => it.sec === key);
  const colour = sectionOf(m, key)?.colour ?? 'Blue';
  return say.sectionLine(
    colour,
    its.filter(isTable).length,
    its.reduce((n, it) => n + it.chairs.length, 0),
  );
}

export function noSectionLine(m: Seating): string {
  const its = m.items.filter((it) => sectionOf(m, it.sec) == null);
  const count = (n: number, one: string, many: string) =>
    n === 0 ? [] : [`${n} ${n === 1 ? one : many}`];
  return [
    ...count(its.filter(isTable).length, 'table', 'tables'),
    ...count(its.filter((it) => it.kind === 'row').length, 'row', 'rows'),
    ...count(its.filter((it) => it.kind === 'single').length, 'single seat', 'single seats'),
    ...count(
      its.reduce((n, it) => n + it.chairs.length, 0),
      'seat',
      'seats',
    ),
  ].join(' · ');
}

export function sectionDeleteLine(m: Seating, key: string): string {
  const its = m.items.filter((it) => it.sec === key);
  return say.sectionDeleteBody(
    its.filter(isTable).length,
    its.filter((it) => it.kind === 'row').length,
    its.filter((it) => it.kind === 'single').length,
  );
}

/** The least-used colour, the first in order on a tie (sc-3998). */
export function leastUsed(sections: readonly Section[]): ColourName {
  const uses = (name: ColourName) => sections.filter((s) => s.colour === name).length;
  return COLOURS.reduce<ColourName>(
    (best, [name]) => (uses(name) < uses(best) ? name : best),
    COLOURS[0][0],
  );
}

/** Case and accents ignored, as sc-3998 compares names. */
export function sameName(a: string, b: string): boolean {
  const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase();
  return plain(a) === plain(b);
}

/** "3 sections, 13 tables, 1 row and 2 single seats", what Delete the plan deletes (pm, 8 Nov 2026); "" when there is nothing. */
export function whatGoes(m: Seating): string {
  const count = (n: number, one: string, many: string) =>
    n === 0 ? [] : [`${n} ${n === 1 ? one : many}`];
  const parts = [
    ...count(m.sections.length, 'section', 'sections'),
    ...count(tableCount(m.items), 'table', 'tables'),
    ...count(m.items.filter((it) => it.kind === 'row').length, 'row', 'rows'),
    ...count(m.items.filter((it) => it.kind === 'single').length, 'single seat', 'single seats'),
  ];
  const last = parts.pop() ?? '';
  return parts.length === 0 ? last : `${parts.join(', ')} and ${last}`;
}

/** Everyone the tray lists: those coming, then the undecided while Also show is on. */
export function unseated(m: Seating): Party[] {
  return m.showNotYet ? [...m.tray, ...m.notYet] : m.tray;
}

export function withoutCount(m: Seating): number {
  return trayCount(unseated(m));
}

export function trayShown(m: Seating): Party[] {
  const q = m.search.trim();
  return unseated(m).filter(
    (p) =>
      (m.group == null || p.group === m.group) &&
      (q === '' || partyWho(p).toLocaleLowerCase().includes(q.toLocaleLowerCase())),
  );
}

export function groupCounts(m: Seating): { group: string; n: number }[] {
  const all = unseated(m);
  const groups = [...new Set(all.map((p) => p.group).filter((g) => g !== ''))];
  return groups.map((group) => ({
    group,
    n: trayCount(all.filter((p) => p.group === group)),
  }));
}

export function namesLine(it: Item, shown = 3): string | null {
  const names = it.chairs.flatMap((c) => (c.state === 'taken' && c.who != null ? [c.who] : []));
  if (names.length === 0) return null;
  const extra = filled(it) - shown;
  const first = names.slice(0, shown).join(', ');
  return extra > 0 ? say.more(first, extra) : first;
}

/** The List's Seated column: the first two names, "Nobody yet" when nobody is, and nothing when the sample names nobody. */
export function seatedWords(it: Item): string {
  return namesLine(it, 2) ?? (filled(it) === 0 ? W.nobodyYet : '');
}

export function chairWord(it: Item, index: number): string {
  const chair = it.chairs[index];
  if (chair == null) return W.empty;
  if (chair.state === 'taken') return chair.who ?? W.taken;
  if (chair.state === 'empty' && chair.proposed != null) return proposedWord(chair.proposed);
  return { held: W.held, empty: W.empty, unusable: W.unusable }[chair.state];
}

export function nextTableName(items: readonly Item[]): string {
  const numbers = items
    .map((it) => /^Table (\d+)$/u.exec(it.name)?.[1])
    .map(Number)
    .filter(Boolean);
  return `Table ${Math.max(0, ...numbers) + 1}`;
}

export function nextRowLabel(items: readonly Item[]): string {
  const used = new Set(items.filter((it) => it.kind === 'row').map((it) => it.label));
  return [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((letter) => !used.has(letter)) ?? 'Z';
}

export function nextSeatName(items: readonly Item[]): string {
  const used = new Set(items.map((it) => it.name));
  let n = 1;
  while (used.has(`Seat ${n}`)) n += 1;
  return `Seat ${n}`;
}

export function editable(m: Seating): boolean {
  return !m.readOnly && !m.offline && m.load === 'ready';
}

/** Seat here and Swap stay in place offline, as the kit's off pill (sc-5034). */
export function seatable(m: Seating): boolean {
  return !m.readOnly && m.load === 'ready';
}

export function arrangeable(m: Seating): boolean {
  return editable(m) && m.view === 'Floor plan' && m.picked == null;
}

export function addBarShown(m: Seating): boolean {
  return !m.readOnly && m.picked == null;
}

/** The guest picked or the table being placed: what the room waits on a tap for. */
export function askingFor(m: Seating): string | null {
  return m.picked ?? m.placing;
}

export function handlesLive(m: Seating): boolean {
  return arrangeable(m) && m.tab === 'Arrange';
}
