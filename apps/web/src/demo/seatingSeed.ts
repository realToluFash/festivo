import {
  type Chair,
  type Colour,
  type Item,
  type Kind,
  type Party,
  type Person,
  type Plan,
  type Point,
  type Presence,
  type Rings,
  type SeatingState,
  COLOURS,
  PRIYA,
  ROOM,
  SADE,
  SIX,
  SW,
  YOU,
  copyOf,
  firstFree,
  many,
  moreTables,
  newItem,
  peopleIn,
  reshaped,
  samplePlan,
  sampleTray,
  CHIEF_HOUSEHOLD,
  restOf,
  firstOf,
  splitFirst,
  say,
  tableSizeRefusal,
  seatAt,
  sideBySide,
  usable,
  filled,
  freedFrom,
  freedParty,
  usualPaper,
  AT_100,
  ORGANISATION_COUNTRY,
} from './seating.ts';
import { type History, type Step, NO_HISTORY } from './floorHistory.ts';
import { type UndoLang, isUndoState } from './floorUndo.ts';
import { undoSeedOf } from './floorUndoSeed.ts';
import {
  type AutoSeat,
  type AutoState,
  EARLIER_AT,
  NO_PROPOSAL,
  PROPOSED_AT,
  SAMPLE_NOTES,
  accepted,
  changedWords,
  isAutoState,
  propose,
  proposedGuests,
  proposedTables,
  readyWords,
  seatedWords as autoSeatedWords,
  stampOf,
} from './autoSeat.ts';
import {
  EMPTY_DRAFT,
  NO_NOTES,
  type NoteDraft,
  type NoteStateKey,
  type Notes,
  NW,
  isNoteState,
  sampleNotes,
  say as noteSay,
} from './seatingNotes.ts';
import {
  FW,
  type Feature,
  NO_ROOM_UI,
  type Needs,
  type RoomUi,
  SAMPLE_NEEDS,
  draftOf,
  featured,
  fsay,
  newFeature,
  theOf,
  withSpace,
} from './roomFeatures.ts';
import { CHIP_NAMES } from './featureChip.ts';
import {
  boxedPillar,
  cornerPillar,
  crowded,
  densePlan,
  edgePillar,
  hemmedPillar,
  longNames,
  printedRoom,
  spacePillar,
  spacedRoom,
  turnedOval,
  widePlan,
  withSpaces,
} from './printFeatures.ts';
import {
  crowdedHall,
  featuredHall,
  longHall,
  mixedHall,
  numberedHall,
  renamedHall,
  smallHall,
  denseHall,
  namedGrid,
  LONG_ROOM,
  SMALL_ROOM,
  addedTables,
  cutHall,
  gridHall,
  middlePillarHall,
  partedHall,
} from './printKeyPlans.ts';
import type { Here } from './hereNow.ts';
import { hereSeedOf } from './hereNowSeed.ts';
import { isHereState } from './hereNowStates.ts';
import { type FeatureState, isFeatureState } from './roomFeatureStates.ts';
import { type LayoutState, isLayoutState } from './seatingLayoutStates.ts';
import {
  type LayoutUi,
  LONG_ROOM_NAME,
  LW,
  NO_LAYOUTS,
  fiftyLayouts,
  freshLayouts,
  layoutOf,
  nameDefault,
  nameRefusal,
  planFrom,
  say as sayLayout,
  sampleLayouts,
} from './seatingLayouts.ts';
import type { Floor } from './floorPlan.ts';
import type { SeatAssist } from './seatAssist.ts';
import { NOT_SHARED, SHARE_STATES, type Share, isShareState, shareOf } from './shareTables.ts';
import {
  type Fold,
  type Rect,
  aligned,
  copiesOf,
  gridOf,
  outsider,
  seatedOf,
  thingsOf,
  tooBig,
  withMoved,
} from './selection.ts';
import type { GuestsBeyond, SeatMove } from './seatListPlan.ts';
import { listSeedOf } from './seatListSample.ts';
import { isListSeatingState } from './seatListStates.ts';

const NGOZI: Person = { name: 'Ngozi Eze', initials: 'NE', tone: 1, viewer: false };
/** Four colleagues on Table 3, beside the five on Table 4 at a desk, and four on Table 6, below it, so full cards meet side by side and row above row (sc-138508). */
const NEXT_FOUR: readonly Person[] = [
  { name: 'Diego Ruiz', initials: 'DR', tone: 5, viewer: false },
  { name: 'Bea Costa', initials: 'BC', tone: 3, viewer: false },
  { name: 'Marc Laurent', initials: 'ML', tone: 0, viewer: false },
  { name: 'Hana Ito', initials: 'HI', tone: 4, viewer: false },
];
const BELOW_FOUR: readonly Person[] = [
  { name: 'Lena Fischer', initials: 'LF', tone: 3, viewer: false },
  { name: 'Sofia Rossi', initials: 'SR', tone: 5, viewer: false },
  { name: 'Yuki Tanaka', initials: 'YT', tone: 2, viewer: false },
  { name: 'Amir Haddad', initials: 'AH', tone: 0, viewer: false },
];

/** sc-124567: the grid pitch at which tables set out over the whole hall print on 6 parts. */
const SIX_PITCH = 190;

export type View = 'plan' | 'tables' | 'list';
export type Tab = 'arrange' | 'seat';
export type SaveState = 'saved' | 'saving' | 'retrying' | 'notSaved';
export type Doc = 'lists' | 'cards' | 'floor' | 'floorPng' | 'who';
export type DocState = 'idle' | 'preparing' | 'done' | 'failed' | 'refused';
export type ListTab = 'space' | 'full' | 'all';
export type Paper =
  | 'floor'
  | 'floorLetter'
  | 'floorImage'
  | 'parts'
  | 'partsLetter'
  | 'partsImage'
  | 'lists'
  | 'listsEnd'
  | 'nobody'
  | 'card'
  | 'cardTop'
  | 'who'
  | 'whoLetter'
  | 'whoEnd'
  | 'whoEndLetter'
  | 'whoNobody'
  | 'whoNobodyLetter'
  | 'whoGuests'
  | 'whoGuestsLetter'
  | 'listsLongWord'
  | 'floorLongWord'
  | 'floorLongWordLetter'
  | 'whoLongWord'
  | 'whoLongWordLetter'
  | 'whoLongWordEnd'
  | 'whoLongWordEndLetter'
  | 'cardLongWord'
  | 'cardLongWordLetter'
  | 'cardLongWordName'
  | 'cardLongWordNameLetter'
  | 'cardTopLetter'
  | 'cardWords'
  | 'cardWordsLetter'
  | 'cardCjk'
  | 'cardCjkLetter'
  | 'cardHangul'
  | 'cardHangulLetter';

export interface Bar {
  kind: 'tint' | 'amber' | 'undo';
  words: string;
  does?: 'placing' | 'pick' | 'undo' | 'restore';
  at?: 'floor';
  /** sc-5029: this Undo is the room history's latest step, not a seating's own one-step Undo. */
  room?: true;
  /** sc-214481: the whole list's result or its Undo, focused as Seating opens; many names scroll inside it. */
  list?: true;
}

export interface FieldSeed {
  key: string;
  value: string;
  error?: string;
  warn?: string;
}

export type PanelMode =
  | { kind: 'start' }
  | { kind: 'room' }
  | { kind: 'sectionAdd' }
  | { kind: 'sectionEdit'; id: string }
  | { kind: 'layouts' }
  | { kind: 'fromLayout' };

export type Pop =
  | { kind: 'short'; table: string; party: string }
  | { kind: 'swap'; table: string; chair: number; party: string }
  | { kind: 'moveAll'; table: string; from?: 'list' };

export type Asking =
  | { kind: 'deletePlan' }
  | { kind: 'deleteItems'; ids: string[] }
  | { kind: 'deleteSection'; id: string }
  | { kind: 'deleteLayout'; id: string }
  | { kind: 'clearProposal' };

export interface Camera {
  s: number;
  cx: number;
  cy: number;
}

export interface Ui {
  load: 'ready' | 'loading' | 'failed';
  plan: Plan;
  tray: Party[];
  readOnly: boolean;
  zoomStep: boolean;
  rowStep: boolean;
  units: 'metric' | 'us';
  view: View;
  tab: Tab;
  chosen: string[];
  chair: { id: string; i: number } | null;
  panel: PanelMode | null;
  camera: Camera | null;
  snap: boolean;
  save: SaveState;
  people: Person[];
  presence: Presence;
  onPlanOpen: boolean;
  rings: Rings;
  bar: Bar | null;
  asking: Asking | null;
  seed: FieldSeed | null;
  notice: { tone: 'green' | 'amber'; words: string } | null;
  note: string | null;
  menu: boolean;
  placing: { kind: Kind; another: boolean } | null;
  ghost: Item | null;
  tip: { at: Point; words: string } | null;
  shrink: { width: number; outside: string[] } | null;
  sectionsRefused: boolean;
  print: {
    open: boolean;
    paper: 'A4' | 'Letter';
    /** sc-127585: the organisation's country, which picks the paper Print opens on. */
    country: string;
    docs: Record<Doc, DocState>;
    tooDense: boolean;
    /** sc-124567: the floor plan prints on several pages, so its Image (PNG) is a .zip and its refusal says so. */
    parts: boolean;
  };
  picked: string | null;
  moving: { table: string; chair: number } | null;
  hoverChair: number | null;
  unsure: boolean;
  search: string;
  groups: string[];
  hover: string | null;
  chairLabel: { id: string; i: number } | null;
  pop: Pop | null;
  undo: {
    plan: Plan;
    tray: Party[];
    chosen?: string[];
    stale?: boolean;
    auto?: AutoSeat;
    assist?: SeatAssist | null | undefined;
    /** sc-214481: everyone one list seated, so Undo puts back whoever it can. */
    list?: readonly SeatMove[] | undefined;
    /** sc-3996: the rows one Accept added, so Undo removes those alone and proposes them again. */
    floor?: readonly string[] | undefined;
  } | null;
  tablesSection: string | null;
  listTab: ListTab | null;
  listOpen: string | null;
  focus: string | null;
  spoken: string;
  colleague: { id: string; at: Point } | null;
  joining: Person | null;
  contest: { id: string; at: Point; by: string } | null;
  paper: Paper | null;
  start: {
    name: string;
    width: string;
    length: string;
    errors: { width?: string; length?: string };
  };
  adding: boolean;
  box: Rect | null;
  kindMenu: boolean;
  fold: Fold | null;
  grid: { columns: string; gap: string; errors: { columns?: string; gap?: string } };
  refused: string | null;
  renumber: { start: string; error: string | null };
  sectionPick: string;
  /** sc-4022: sharing the tables with guests, the card at the top of the panel. */
  share: Share;
  /** sc-4019: Auto-seat by group's one proposal for the event; its chairs are marked on the plan. */
  auto: AutoSeat;
  /** sc-3993: the assistant's seating proposal, the asker's own; its chairs are marked on the plan and stamped in `auto`. */
  assist?: SeatAssist | null | undefined;
  /** sc-214481: guests a pasted list can name whom neither the plan nor Without a seat shows. */
  beyond?: GuestsBeyond | undefined;
  /** sc-3996: the room proposed from a floor plan, the asker's own; dashed on the plan until accepted. */
  floor?: Floor | null | undefined;
  /** sc-1364: the host's notes on who sits together and who not at the same table. */
  notes: Notes;
  /** sc-4010: the guest list's access needs, checked against the room's features. */
  needs: Needs;
  /** sc-202198: each person's Access, Other as they entered it, by the name the room shows. The response leaves it out without Guests: Manage. */
  requests: Readonly<Record<string, string>>;
  rf: RoomUi;
  /** sc-4718: the organisation's layouts, saved from a plan's room and started from on an event with none. */
  lay: LayoutUi;
  /** sc-5029: Undo and Redo for where the room's items are and whether they exist, while the Seating page is open. */
  hist: History;
  /** sc-5029: steps not saved, kept in this browser; while set, the restore question holds the plan's items. */
  kept: { steps: readonly Step[] } | null;
  /** sc-221637: from the opening of check-in, who the door has let in. */
  here?: Here | undefined;
  /** sc-5029's fr and pt states: the history's words in that language. */
  undoLang: UndoLang;
}

const NO_DOCS: Record<Doc, DocState> = {
  lists: 'idle',
  cards: 'idle',
  floor: 'idle',
  floorPng: 'idle',
  who: 'idle',
};

export function freshUi(): Ui {
  return {
    load: 'ready',
    plan: samplePlan(),
    tray: sampleTray(),
    readOnly: false,
    zoomStep: false,
    rowStep: false,
    units: 'metric',
    view: 'plan',
    tab: 'arrange',
    chosen: [],
    chair: null,
    panel: null,
    camera: null,
    snap: true,
    save: 'saved',
    people: [PRIYA],
    presence: 'chips',
    onPlanOpen: false,
    rings: {},
    bar: null,
    asking: null,
    seed: null,
    notice: null,
    note: null,
    menu: false,
    placing: null,
    ghost: null,
    tip: null,
    shrink: null,
    sectionsRefused: false,
    print: {
      open: false,
      paper: usualPaper(ORGANISATION_COUNTRY),
      country: ORGANISATION_COUNTRY,
      docs: { ...NO_DOCS },
      tooDense: false,
      parts: false,
    },
    picked: null,
    moving: null,
    hoverChair: null,
    unsure: false,
    search: '',
    groups: [],
    hover: null,
    chairLabel: null,
    pop: null,
    undo: null,
    hist: NO_HISTORY,
    kept: null,
    undoLang: 'en',
    tablesSection: null,
    listTab: null,
    listOpen: null,
    requests: {},
    focus: null,
    spoken: '',
    colleague: null,
    joining: null,
    contest: null,
    paper: null,
    start: { name: 'Main hall', width: '24', length: '', errors: {} },
    adding: false,
    box: null,
    kindMenu: false,
    fold: null,
    grid: { columns: '3', gap: '1', errors: {} },
    refused: null,
    renumber: { start: '1', error: null },
    sectionPick: '',
    share: NOT_SHARED,
    auto: NO_PROPOSAL,
    notes: NO_NOTES,
    needs: {},
    rf: NO_ROOM_UI,
    lay: freshLayouts(),
  };
}

function viewOf(state: SeatingState, table = 't4'): Partial<Ui> {
  if (state.startsWith('tables')) return { view: 'tables', chosen: [table] };
  if (state.startsWith('list')) return { view: 'list', listTab: 'all', listOpen: table };
  return { chosen: [table] };
}

function moveAllPop(state: SeatingState, table: string): Pop {
  return state.startsWith('list')
    ? { kind: 'moveAll', table, from: 'list' }
    : { kind: 'moveAll', table };
}

function byId(plan: Plan, id: string): Item {
  const item = plan.items.find((one) => one.id === id);

  if (item == null) throw new Error(`No ${id} on the sample`);
  return item;
}

function moved(plan: Plan, id: string, change: Partial<Item>): Plan {
  return {
    ...plan,
    items: plan.items.map((item) => (item.id === id ? { ...item, ...change } : item)),
  };
}

function added(plan: Plan, item: Item): Plan {
  return { ...plan, items: [...plan.items, item] };
}

function newAt(plan: Plan, kind: Kind, at: Point, id: string): Item {
  return { ...newItem(kind, plan.items, at), id };
}

/** Seats a party at a table as sc-4013 does: side by side if they fit, else the first free chairs. */
export function seated(
  plan: Plan,
  tray: Party[],
  partyId: string,
  tableId: string,
): { plan: Plan; tray: Party[]; apart: boolean } {
  const party = tray.find((one) => one.id === partyId);
  const item = byId(plan, tableId);

  if (party == null) return { plan, tray, apart: false };
  const n = peopleIn(party);
  const run = sideBySide(item, n);
  const chairs = run ?? firstFree(item, n);

  return {
    plan: {
      ...plan,
      items: plan.items.map((one) => (one.id === tableId ? seatAt(one, party, chairs) : one)),
    },
    tray: tray.filter((one) => one.id !== partyId),
    apart: run == null && n > 1,
  };
}

/** `picked` while the guest picked is already seated (sc-4013): their chair is `moving`. */
export const MOVING = 'seated-guest';

type At = { table: string; chair: number };

/** Moves one seated guest, and only them, to a chosen empty chair or the table's first free one; null when there is none. */
export function movedSeat(
  plan: Plan,
  from: At,
  tableId: string,
  chair?: number,
): { plan: Plan; name: string } | null {
  const was = byId(plan, from.table).chairs[from.chair];
  const target = byId(plan, tableId);
  const to = chair ?? firstFree(target, 1)[0];

  if (was?.state !== 'taken' || to == null || target.chairs[to]?.state !== 'empty') return null;
  return {
    plan: withChairs(plan, [
      [from, { state: 'empty' }],
      [{ table: tableId, chair: to }, was],
    ]),
    name: was.who ?? '',
  };
}

/** Two seated guests change chairs (sc-4013). */
export function swappedSeats(plan: Plan, a: At, b: At): Plan {
  const one = byId(plan, a.table).chairs[a.chair];
  const two = byId(plan, b.table).chairs[b.chair];

  if (one == null || two == null) return plan;
  return withChairs(plan, [
    [a, two],
    [b, one],
  ]);
}

function withChairs(plan: Plan, changes: readonly (readonly [At, Chair])[]): Plan {
  return {
    ...plan,
    items: plan.items.map((item) =>
      changes.some(([at]) => at.table === item.id)
        ? {
            ...item,
            chairs: item.chairs.map(
              (chair, index) =>
                changes.find(([at]) => at.table === item.id && at.chair === index)?.[1] ?? chair,
            ),
          }
        : item,
    ),
  };
}

export function seatedWords(party: Party, table: string, apart: boolean): string {
  const others = peopleIn(party) - 1;

  const name = firstOf(party);

  if (others === 0) return say(SW.seatedOne, { name, table });
  return many(apart ? 'seatedApart' : 'seatedParty', others, { name, table });
}

export function pickWords(party: Party): string {
  const others = peopleIn(party) - 1;

  return others === 0
    ? say(SW.pickOne, { name: firstOf(party) })
    : many('pickParty', others, { name: firstOf(party) });
}

const NEW_SPOT: Point = [1200, 1440];

function shapeWords(kind: Kind): string {
  return {
    round: 'round table',
    rect: 'rectangular table',
    head: 'head table',
    cocktail: 'cocktail table',
    row: 'row',
    single: 'seat',
  }[kind];
}

/** The placing bar's line: the grid is named only while Snap to grid is on (sc-215443). */
export function placingWords(kind: Kind, snap: boolean): string {
  return say(snap ? SW.placing : SW.placingFree, { shape: shapeWords(kind) });
}

export function addedWords(item: Item): string {
  return item.kind === 'row'
    ? say(SW.rowAdded, { label: item.label ?? '', n: item.chairs.length })
    : say(SW.added, { name: item.name });
}

/** Snap to grid turned over: a placing bar that is showing changes its line with it, and placing carries on. */
export function snapTurned(ui: Ui): Ui {
  const snap = !ui.snap;
  const bar =
    ui.placing != null && ui.bar?.does === 'placing'
      ? { ...ui.bar, words: placingWords(ui.placing.kind, snap) }
      : ui.bar;

  return { ...ui, snap, bar };
}

/** Each `?state=` as the boards draw it (seating-a-spec.md §6). */
export function seedOf(state: SeatingState | null): Ui {
  const ui = freshUi();
  const plan = ui.plan;
  const at = (s: number, cx: number, cy: number) => ({ s, cx, cy });

  if (isAutoState(state)) return autoSeedOf(ui, state);
  if (isListSeatingState(state)) return listSeedOf(state);
  if (isHereState(state)) return hereSeedOf(ui, state);
  if (isNoteState(state)) return notesSeedOf(ui, state);
  if (isFeatureState(state)) return featureSeedOf(ui, state);
  if (isLayoutState(state)) return layoutSeedOf(ui, state);
  if (isUndoState(state)) return undoSeedOf(ui, state);
  if (isShareState(state)) {
    const start = SHARE_STATES[state];

    return {
      ...ui,
      share: shareOf(state),
      readOnly: 'readOnly' in start,
      tray: 'allSeated' in start ? ui.tray.filter((party) => party.reply !== 'coming') : ui.tray,
    };
  }

  switch (state) {
    case null:
    case 'plan':
    case 'longName':
    case 'longNameFr':
    case 'crumbWidths':
    case 'crumbFocus':
      return ui;
    case 'planWide':
    case 'planTall':
    case 'planNarrow':
    case 'planLongRoom': {
      const room = {
        planWide: { ...ROOM, w: 4000 },
        planTall: { ...ROOM, w: 1800, l: 2400 },
        planNarrow: { ...ROOM, w: 1000, l: 3000 },
        planLongRoom: { ...ROOM, name: 'The Grand Ballroom, North Wing' },
      }[state];
      const items = plan.items.filter((item) => item.x + 150 <= room.w && item.y + 150 <= room.l);
      const ids = new Set(items.map((item) => item.sec));

      return {
        ...ui,
        plan: { ...plan, room, items, sections: plan.sections.filter((one) => ids.has(one.id)) },
      };
    }
    case 'presenceOne':
      return { ...ui, people: [], joining: PRIYA };
    case 'noPlan':
      return { ...ui, plan: { room: null, items: [], sections: [] }, people: [] };
    case 'startBlank':
      return {
        ...ui,
        plan: { room: null, items: [], sections: [] },
        people: [],
        panel: { kind: 'start' },
        start: { ...ui.start, errors: { length: SW.enterLength } },
        focus: 'startLength',
      };
    case 'startRange':
      return {
        ...ui,
        plan: { room: null, items: [], sections: [] },
        people: [],
        panel: { kind: 'start' },
        start: { ...ui.start, length: '1.5', errors: { length: SW.roomRange } },
        focus: 'startLength',
      };
    case 'newPlan':
      return {
        ...ui,
        plan: { ...plan, items: [], sections: [] },
        people: [],
        bar: { kind: 'tint', words: SW.firstItem, at: 'floor' },
      };
    case 'featuresNoTable':
    case 'featuresNoTableWide':
    case 'featuresNoTableTall':
    case 'featuresNoTableNarrow':
    case 'featuresNoTableLong':
    case 'featuresNoTableLongWide': {
      const room = {
        featuresNoTable: plan.room,
        featuresNoTableWide: { ...ROOM, w: 4000 },
        featuresNoTableTall: { ...ROOM, w: 1800, l: 2400 },
        featuresNoTableNarrow: { ...ROOM, w: 1000, l: 3000 },
        featuresNoTableLong: { ...ROOM, name: 'The Grand Ballroom, North Wing' },
        featuresNoTableLongWide: { name: 'The Grand Ballroom, North Wing', w: 4000, l: 1800 },
      }[state];
      const bare: Plan = { room, items: [], sections: [], features: [] };
      const stage = newFeature('stage', '', bare).feature;
      const features =
        state === 'featuresNoTable'
          ? [stage, newFeature('bar', '', { ...bare, features: [stage] }).feature]
          : [stage];

      return {
        ...ui,
        plan: { ...bare, features },
        people: [],
        bar: { kind: 'tint', words: SW.firstItem, at: 'floor' },
      };
    }
    case 'loading':
      return { ...ui, load: 'loading', people: [] };
    case 'failed':
      return { ...ui, load: 'failed', people: [] };
    case 'readOnly':
      return { ...ui, readOnly: true, people: [YOU, PRIYA] };
    case 'readOnlyTable':
      return {
        ...ui,
        readOnly: true,
        people: [YOU, PRIYA],
        plan: moved(plan, 't9', { rot: 15 }),
        chosen: ['t9'],
      };
    case 'readOnlyTableUs':
      return {
        ...ui,
        readOnly: true,
        units: 'us',
        people: [YOU, PRIYA],
        plan: moved(plan, 't9', { w: undefined, l: undefined }),
        chosen: ['t9'],
      };
    case 'zoomOut':
      return { ...ui, camera: at(0.2, 1200, 1100) };
    case 'corner':
      return { ...ui, camera: at(1, 1785, 620), chair: { id: 't4', i: 8 } };
    case 'sparse':
      return {
        ...ui,
        plan: {
          ...plan,
          items: [byId(plan, 't1')],
          sections: plan.sections.filter((one) => one.id === 'stage'),
        },
      };
    case 'roomSettings':
      return { ...ui, panel: { kind: 'room' } };
    case 'shrinkRefused':
      return {
        ...ui,
        panel: { kind: 'room' },
        shrink: { width: 2000, outside: ['t5', 't10', 'bar2'] },
        seed: {
          key: 'roomWidth',
          value: '20',
          error: many('shrinkRefused', 3, { width: '20 m', length: '18 m' }),
        },
        focus: 'roomWidth',
      };
    case 'deletePlan':
      return { ...ui, panel: { kind: 'room' }, asking: { kind: 'deletePlan' } };
    case 'roomChanged':
      return {
        ...ui,
        panel: { kind: 'room' },
        people: [PRIYA, SADE],
        seed: { key: 'roomWidth', value: '24', warn: say(SW.changedFirst, { name: PRIYA.name }) },
      };
    case 'usCustomary':
      return {
        ...ui,
        units: 'us',
        chosen: ['t4'],
        seed: { key: 'across', value: '85′ 6″', error: say(SW.outside, { name: 'Table 4' }) },
        focus: 'across',
      };
    case 'sectionAdd':
      return {
        ...ui,
        panel: { kind: 'sectionAdd' },
        seed: { key: 'sectionName', value: 'Window side' },
        focus: 'sectionName',
      };
    case 'sectionTaken':
      return {
        ...ui,
        panel: { kind: 'sectionAdd' },
        seed: {
          key: 'sectionName',
          value: 'Stage side',
          error: say(SW.sectionTaken, { name: 'Stage side' }),
        },
        focus: 'sectionName',
      };
    case 'sectionBlank':
      return {
        ...ui,
        panel: { kind: 'sectionAdd' },
        seed: { key: 'sectionName', value: '', error: SW.sectionBlank },
        focus: 'sectionName',
      };
    case 'sectionLimit': {
      const more = Array.from({ length: 27 }, (_, index) => ({
        id: `s${index + 4}`,
        name: `Section ${index + 4}`,
        colour: COLOURS[(index + 4) % COLOURS.length] as Colour,
      }));

      return {
        ...ui,
        plan: { ...plan, sections: [...plan.sections, ...more] },
        sectionsRefused: true,
      };
    }
    case 'sectionEdit':
      return {
        ...ui,
        plan: {
          ...plan,
          sections: plan.sections.map((one) =>
            one.id === 'stage' ? { ...one, colour: 'Wine' } : one,
          ),
        },
        panel: { kind: 'sectionEdit', id: 'stage' },
      };
    case 'sectionDelete':
      return {
        ...ui,
        panel: { kind: 'sectionEdit', id: 'stage' },
        asking: { kind: 'deleteSection', id: 'stage' },
      };
    case 'sectionDeleteRows':
      return {
        ...ui,
        plan: {
          ...plan,
          sections: [...plan.sections, { id: 'quiet', name: 'Quiet corner', colour: 'Blue' }],
          items: plan.items.map((item) =>
            item.id === 'rowA' || item.id === 'door' ? { ...item, sec: 'quiet' } : item,
          ),
        },
        panel: { kind: 'sectionEdit', id: 'quiet' },
        asking: { kind: 'deleteSection', id: 'quiet' },
      };
    case 'sectionDeleteEmpty':
      return {
        ...ui,
        plan: {
          ...plan,
          sections: [...plan.sections, { id: 'quiet', name: 'Quiet corner', colour: 'Blue' }],
        },
        panel: { kind: 'sectionEdit', id: 'quiet' },
        asking: { kind: 'deleteSection', id: 'quiet' },
      };
    case 'addMenu':
      return { ...ui, menu: true };
    case 'placing':
      return {
        ...ui,
        placing: { kind: 'round', another: true },
        ghost: newAt(plan, 'round', NEW_SPOT, 'placing'),
        bar: { kind: 'tint', words: placingWords('round', ui.snap), does: 'placing' },
      };
    case 'placingFree':
      return snapTurned(seedOf('placing'));
    case 'placed': {
      const item = newAt(plan, 'round', NEW_SPOT, 't11');

      return {
        ...ui,
        plan: added(plan, item),
        chosen: ['t11'],
        notice: { tone: 'green', words: say(SW.added, { name: item.name }) },
      };
    }
    case 'tapChooses':
      return { ...ui, chosen: ['t4'] };
    case 'zoomAbove':
      return { ...ui, zoomStep: true, chosen: ['t4'] };
    case 'zoomAboveMap':
      return { ...ui, zoomStep: true, chosen: ['t4'], camera: at(1, 1785, 620) };
    case 'rowStepped':
      return { ...seedOf('placing'), rowStep: true };
    case 'rect':
      return { ...ui, chosen: ['t9'] };
    case 'head':
      return { ...ui, chosen: ['top'] };
    case 'cocktail':
      return { ...ui, chosen: ['bar1'] };
    case 'shapeChanged': {
      const { item, note } = reshaped(byId(plan, 't10'), 'rect');

      return { ...ui, plan: moved(plan, 't10', item), chosen: ['t10'], note };
    }
    case 'squeeze':
      return { ...ui, plan: moved(plan, 't10', { d: 150 }), chosen: ['t10'], focus: 'diameter' };
    case 'nameTaken':
      return {
        ...ui,
        chosen: ['t10'],
        seed: { key: 'name', value: 'Table 2', error: say(SW.tableTaken, { name: 'Table 2' }) },
        focus: 'name',
      };
    case 'belowSeated':
      return {
        ...ui,
        chosen: ['t4'],
        seed: { key: 'seats', value: '6', error: say(SW.belowSeated, { n: 8, m: 8 }) },
        focus: 'seats',
      };
    case 'fieldBlank':
      return {
        ...ui,
        chosen: ['t10'],
        seed: { key: 'name', value: '', error: SW.tableBlank },
        focus: 'name',
      };
    case 'seatsRange':
      return {
        ...ui,
        chosen: ['t10'],
        seed: { key: 'seats', value: '40', error: SW.seatsRange },
        focus: 'seats',
      };
    case 'sizeRange':
      return {
        ...ui,
        chosen: ['t10'],
        seed: { key: 'diameter', value: '1200', error: tableSizeRefusal('metric') },
        focus: 'diameter',
      };
    case 'notNumber':
      return {
        ...ui,
        chosen: ['t9'],
        seed: { key: 'width', value: 'two metres', error: tableSizeRefusal('metric') },
        focus: 'width',
      };
    case 'endsRange':
      return {
        ...ui,
        chosen: ['t9'],
        seed: { key: 'ends', value: '10', error: say(SW.endsRange, { max: 8 }) },
        focus: 'ends',
      };
    case 'chair':
      return { ...ui, camera: at(0.75, 1590, 620), chair: { id: 't4', i: 8 } };
    case 'unusable': {
      const t4 = byId(plan, 't4');

      return {
        ...ui,
        plan: moved(plan, 't4', {
          chairs: t4.chairs.map((chair, index) => (index === 8 ? { state: 'unusable' } : chair)),
        }),
        camera: at(0.75, 1590, 620),
        chair: { id: 't4', i: 8 },
      };
    }
    case 'unusableRefused':
      return {
        ...ui,
        camera: at(0.75, 1590, 620),
        chair: { id: 't4', i: 1 },
        notice: { tone: 'amber', words: say(SW.chairTaken, { name: 'Chidi Obi' }) },
      };
    case 'duplicated':
    case 'duplicateKey': {
      const copy = {
        ...copyOf(byId(plan, 't4'), plan.items, plan.room!),
        id: 't11',
        x: NEW_SPOT[0],
        y: NEW_SPOT[1],
      };
      const words = say(SW.duplicated, { name: copy.name, of: 'Table 4' });

      return {
        ...ui,
        plan: added(plan, copy),
        chosen: ['t11'],
        notice: { tone: 'green', words },
        focus: state === 'duplicateKey' ? 'item:t11' : null,
        spoken: state === 'duplicateKey' ? words : '',
      };
    }
    case 'deleteTable':
      return { ...ui, chosen: ['t4'], asking: { kind: 'deleteItems', ids: ['t4'] } };
    case 'deleteEmpty':
      return { ...ui, chosen: ['t10'], asking: { kind: 'deleteItems', ids: ['t10'] } };
    case 'tableChanged':
      return {
        ...ui,
        chosen: ['t7'],
        rings: { t7: [{ who: PRIYA }] },
        people: [PRIYA, SADE],
        notice: { tone: 'amber', words: say(SW.tableChanged, { name: PRIYA.name }) },
      };
    case 'rowChanged':
    case 'seatChanged': {
      const id = state === 'rowChanged' ? 'rowA' : 'door';
      const words = state === 'rowChanged' ? SW.rowChanged : SW.seatChanged;

      return {
        ...ui,
        chosen: [id],
        rings: { [id]: [{ who: PRIYA }] },
        people: [PRIYA, SADE],
        notice: { tone: 'amber', words: say(words, { name: PRIYA.name }) },
      };
    }
    case 'rowAdded':
    case 'rowLabelTaken': {
      const row = newAt(plan, 'row', [1590, 1440], 'rowB');

      return {
        ...ui,
        plan: added(plan, row),
        chosen: ['rowB'],
        ...(state === 'rowAdded'
          ? { notice: { tone: 'green' as const, words: say(SW.rowAdded, { label: 'B', n: 10 }) } }
          : {
              seed: { key: 'label', value: 'A', error: say(SW.rowTaken, { label: 'A' }) },
              focus: 'label',
            }),
      };
    }
    case 'rowTurned':
      return {
        ...ui,
        plan: moved(plan, 'rowA', { rot: 15 }),
        camera: at(1, 560, 1400),
        chosen: ['rowA'],
        chair: { id: 'rowA', i: 3 },
      };
    case 'rowBelowSeated':
      return {
        ...ui,
        chosen: ['rowA'],
        seed: {
          key: 'seats',
          value: '3',
          error: say(SW.rowBelowSeated, { name: 'Lars Johansson', n: 4, m: 4 }),
        },
        focus: 'seats',
      };
    case 'deleteRow':
      return { ...ui, chosen: ['rowA'], asking: { kind: 'deleteItems', ids: ['rowA'] } };
    case 'seatAdded':
    case 'seatNameTaken': {
      const seat = newAt(plan, 'single', NEW_SPOT, 'seat1');

      return {
        ...ui,
        plan: added(plan, seat),
        chosen: ['seat1'],
        ...(state === 'seatAdded'
          ? { notice: { tone: 'green' as const, words: say(SW.added, { name: 'Seat 1' }) } }
          : {
              seed: {
                key: 'name',
                value: 'By the door',
                error: say(SW.seatTaken, { name: 'By the door' }),
              },
              focus: 'name',
            }),
      };
    }
    case 'drag':
    case 'saving':
    case 'retrying':
    case 'notSaved': {
      const t10 = byId(plan, 't10');
      const base = { ...ui, plan: moved(plan, 't10', { y: 1380 }), chosen: ['t10'] };

      if (state === 'drag')
        return {
          ...base,
          camera: at(0.5, 1800, 1200),
          ghost: { ...t10, id: 'ghost' },
          save: 'saving',
          tip: { at: [1980, 1380], words: say(SW.tip, { across: '19.80 m', down: '13.80 m' }) },
        };
      return {
        ...base,
        save: state,
        presence: state === 'saving' ? 'chips' : 'reconnecting',
        people: state === 'saving' ? [PRIYA] : [],
      };
    }
    case 'resize':
      return {
        ...ui,
        plan: moved(plan, 't9', { w: 300 }),
        chosen: ['t9'],
        camera: at(0.5, 1590, 1020),
        save: 'saving',
        tip: { at: [1740, 1020], words: say(SW.tipWidth, { n: 300 }) },
        focus: 'width',
      };
    case 'turn':
      return {
        ...ui,
        plan: moved(plan, 't9', { rot: 15 }),
        chosen: ['t9'],
        camera: at(0.5, 1590, 1020),
        focus: 'item:t9',
      };
    case 'several': {
      let next = plan;

      for (const id of ['t6', 't7', 't8']) next = moved(next, id, { y: 1080 });
      return {
        ...ui,
        plan: next,
        chosen: ['t6', 't7', 't8'],
        save: 'saving',
        tip: { at: [810, 1080], words: say(SW.tip, { across: '8.10 m', down: '10.80 m' }) },
      };
    }
    case 'overlap':
      return {
        ...ui,
        plan: moved(plan, 't9', { x: 1440, rot: 15 }),
        chosen: ['t9'],
        ghost: { ...byId(plan, 't9'), id: 'ghost' },
        camera: at(0.5, 1420, 1000),
      };
    case 'wall':
      return {
        ...ui,
        plan: moved(plan, 't5', { x: 2260 }),
        chosen: ['t5'],
        camera: at(0.5, 2050, 620),
        save: 'saving',
        tip: { at: [2400, 620], words: say(SW.tip, { across: '22.60 m', down: '6.20 m' }) },
      };
    case 'acrossRefused':
      return {
        ...ui,
        chosen: ['t5'],
        seed: { key: 'across', value: '23.5', error: say(SW.outside, { name: 'Table 5' }) },
        focus: 'across',
      };
    case 'stepRefused': {
      let next = plan;

      for (const id of ['t6', 't7', 't8']) next = moved(next, id, { y: 980 });
      return {
        ...ui,
        plan: next,
        chosen: ['t6', 't7', 't8'],
        rings: { t7: [{ who: PRIYA }] },
        people: [PRIYA, SADE],
        bar: { kind: 'amber', words: say(SW.moved, { name: PRIYA.name, table: 'Table 7' }) },
      };
    }
    case 'tabOrder':
      return { ...ui, chosen: ['t4'], focus: 'item:t4' };
    case 'arrows':
      return {
        ...ui,
        plan: moved(plan, 't4', { x: 1690 }),
        chosen: ['t4'],
        focus: 'item:t4',
        spoken: `${say(SW.movedTo, { name: 'Table 4', across: '16.90 m', down: '6.20 m' })} ${SW.saved}.`,
      };
    case 'screenReader':
      return { ...ui, focus: 'item:top' };
    case 'presenceChose':
      return { ...ui, rings: { t7: [{ who: PRIYA }] } };
    case 'presenceBoth':
      return {
        ...ui,
        chosen: ['t7'],
        rings: { t7: [{ who: PRIYA }] },
        people: [PRIYA, SADE],
        contest: { id: 't7', at: [810, 1120], by: PRIYA.name },
      };
    case 'presenceSix':
      return {
        ...ui,
        people: [...SIX],
        presence: 'overflow',
        onPlanOpen: true,
        rings: {
          t7: [{ who: PRIYA }, { who: SIX[2]! }],
          t2: [{ who: SIX[5]! }],
          t9: [{ who: SIX[3]!, seat: 1 }],
        },
      };
    case 'presenceStackWall':
      return {
        ...ui,
        plan: moved(plan, 't2', { y: 130 }),
        people: [...SIX, NGOZI],
        presence: 'overflow',
        rings: {
          t2: [PRIYA, SIX[2]!, SIX[3]!, SIX[5]!, NGOZI].map((who) => ({ who })),
        },
      };
    case 'presenceSeatTables':
    case 'presenceSeatList':
      return {
        ...ui,
        people: [PRIYA, SIX[3]!],
        rings: { t9: [{ who: SIX[3]!, seat: 1 }] },
        ...(state === 'presenceSeatTables'
          ? { view: 'tables' as const }
          : { view: 'list' as const, listTab: 'all' as const, listOpen: 't9' }),
      };
    case 'presenceTwoTables':
    case 'presenceTwoList':
      return {
        ...ui,
        people: [...SIX],
        presence: 'overflow',
        rings: {
          t7: [{ who: PRIYA }, { who: SIX[2]! }],
          t4: [{ who: SIX[3]! }, { who: SIX[5]! }, { who: PRIYA }],
          t2: [{ who: SADE }],
        },
        ...(state === 'presenceTwoTables'
          ? { view: 'tables' as const }
          : { view: 'list' as const, listTab: 'all' as const }),
      };
    case 'presenceFiveTables':
      return {
        ...ui,
        view: 'tables',
        people: [...SIX, NGOZI, ...NEXT_FOUR, ...BELOW_FOUR],
        presence: 'overflow',
        rings: {
          t4: [
            { who: PRIYA },
            { who: SIX[2]! },
            { who: SIX[3]! },
            { who: SIX[5]! },
            { who: NGOZI },
          ],
          t3: NEXT_FOUR.map((who) => ({ who })),
          t6: BELOW_FOUR.map((who) => ({ who })),
        },
      };
    case 'presenceChairFive':
      return {
        ...ui,
        view: 'tables',
        people: [...SIX, NGOZI, ...NEXT_FOUR.slice(0, 2)],
        presence: 'overflow',
        rings: {
          t6: [PRIYA, SIX[2]!, SIX[3]!, SIX[5]!, NGOZI].map((who) => ({ who, seat: 0 })),
          t4: NEXT_FOUR.slice(0, 2).map((who) => ({ who })),
        },
      };
    case 'presenceBothTables':
      return {
        ...ui,
        view: 'tables',
        chosen: ['t7'],
        rings: { t7: [{ who: PRIYA }] },
        people: [PRIYA, SADE],
      };
    case 'presenceViewer':
      return { ...ui, people: [PRIYA, SADE] };
    case 'reconnecting':
      return { ...ui, people: [], presence: 'reconnecting', rings: { t7: [{ who: PRIYA }] } };
    case 'left':
      return { ...ui, people: [SADE], spoken: say(SW.left, { name: PRIYA.name }) };
    case 'arriving':
      return { ...ui, chosen: ['t4'], colleague: { id: 't9', at: [1700, 1180] } };
    case 'seat':
      return { ...ui, tab: 'seat' };
    case 'householdWithout':
      return { ...ui, tab: 'seat', tray: [CHIEF_HOUSEHOLD, ...ui.tray] };
    case 'householdPlaceLeft': {
      const { unnamed: _unnamed, ...named } = CHIEF_HOUSEHOLD;
      const both: Party = { ...named, companions: named.companions.slice(0, 1) };
      const next = seated(plan, [both, ...ui.tray], both.id, 't9');

      return {
        ...ui,
        tab: 'seat',
        plan: next.plan,
        tray: [restOf(restOf(CHIEF_HOUSEHOLD)), ...next.tray],
      };
    }
    case 'companionsLeft': {
      const amaka = ui.tray.find((one) => one.id === 'amaka');
      if (amaka == null) return { ...ui, tab: 'seat' };
      const { first, rest } = splitFirst({ ...amaka, behind: false });
      const next = seated(plan, [first, ...ui.tray.filter((one) => one !== amaka)], first.id, 't9');

      return {
        ...ui,
        tab: 'seat',
        plan: next.plan,
        tray: [...(rest == null ? [] : [rest]), ...next.tray],
      };
    }
    case 'picked':
      return {
        ...ui,
        tab: 'seat',
        picked: 'kwame',
        hover: 't8',
        bar: { kind: 'tint', words: pickWords(ui.tray[0]!), does: 'pick' },
      };
    case 'pickedOut':
      return {
        ...ui,
        tab: 'seat',
        picked: 'kwame',
        hover: 't8',
        camera: at(0.2, 1200, 1100),
        bar: { kind: 'tint', words: pickWords(ui.tray[0]!), does: 'pick' },
      };
    case 'pickedTight': {
      const closer = (id: string, y: number) => (now: Plan) => moved(now, id, { y });
      const tight = [
        ...['t6', 't7', 't8', 't9', 't10'].map((id) => closer(id, 900)),
        closer('rowA', 1090),
      ].reduce((now, step) => step(now), plan);

      return {
        ...ui,
        plan: tight,
        tab: 'seat',
        picked: 'kwame',
        hover: 't8',
        bar: { kind: 'tint', words: pickWords(ui.tray[0]!), does: 'pick' },
      };
    }
    case 'chairLabel':
      return {
        ...ui,
        tab: 'seat',
        picked: 'kwame',
        hover: 't9',
        camera: at(0.75, 1590, 1020),
        chairLabel: { id: 't9', i: 0 },
        bar: { kind: 'tint', words: pickWords(ui.tray[0]!), does: 'pick' },
      };
    case 'seated':
    case 'apart':
    case 'undoRefused': {
      const first = seated(plan, ui.tray, 'kwame', 't8');
      const kwame = ui.tray[0]!;

      if (state === 'seated')
        return {
          ...ui,
          tab: 'seat',
          plan: first.plan,
          tray: first.tray,
          chosen: [],
          hover: 't8',
          undo: { plan, tray: ui.tray },
          bar: { kind: 'undo', words: seatedWords(kwame, 'Table 8', false), does: 'undo' },
        };
      if (state === 'undoRefused')
        return {
          ...ui,
          tab: 'seat',
          plan: first.plan,
          tray: first.tray,
          people: [PRIYA, SADE],
          bar: { kind: 'amber', words: SW.undoRefused },
        };
      const t9 = byId(first.plan, 't9');
      const gapped: Item = {
        ...t9,
        chairs: t9.chairs.map((chair, index) =>
          index === 2
            ? { state: 'empty' }
            : index === 6
              ? { state: 'taken', who: 'Yaa Mensah' }
              : chair,
        ),
      };
      const before = moved(first.plan, 't9', gapped);
      const second = seated(before, first.tray, 'ines', 't9');
      const ines = ui.tray[1]!;

      return {
        ...ui,
        tab: 'seat',
        plan: second.plan,
        tray: second.tray,
        hover: 't9',
        undo: { plan: before, tray: first.tray },
        bar: { kind: 'undo', words: seatedWords(ines, 'Table 9', second.apart), does: 'undo' },
      };
    }
    case 'full':
      return {
        ...ui,
        tab: 'seat',
        picked: 'lucia',
        bar: { kind: 'amber', words: say(SW.full, { table: 'Table 1' }) },
      };
    case 'short':
      return {
        ...ui,
        tab: 'seat',
        picked: 'amaka',
        hover: 't4',
        pop: { kind: 'short', table: 't4', party: 'amaka' },
        bar: { kind: 'tint', words: pickWords(ui.tray[4]!), does: 'pick' },
      };
    case 'swap':
      return {
        ...ui,
        tab: 'seat',
        picked: 'lucia',
        camera: at(0.75, 1590, 620),
        pop: { kind: 'swap', table: 't4', chair: 2, party: 'lucia' },
        bar: { kind: 'tint', words: pickWords(ui.tray[2]!), does: 'pick' },
      };
    case 'race':
      return {
        ...ui,
        tab: 'seat',
        picked: 'lucia',
        people: [PRIYA, SADE],
        bar: { kind: 'amber', words: say(SW.race, { name: 'Lucía Ortega' }) },
      };
    case 'raceSeated': {
      const room = moved(plan, 't2', {
        chairs: byId(plan, 't2').chairs.map((chair, index) =>
          index === 9 ? { state: 'empty' } : chair,
        ),
      });
      const next = seated(room, ui.tray, 'lucia', 't2');
      const t2 = byId(next.plan, 't2');
      const chair = t2.chairs.findIndex((one) => one.who === 'Lucía Ortega');

      return {
        ...ui,
        tab: 'seat',
        plan: next.plan,
        tray: next.tray,
        picked: MOVING,
        moving: { table: 't2', chair },
        hover: 't2',
        people: [PRIYA, SADE],
        bar: {
          kind: 'amber',
          words: say(SW.raceSeated, { name: 'Lucía Ortega', place: t2.name }),
        },
      };
    }
    case 'tableGuests':
      return { ...ui, tab: 'seat', chosen: ['t4'] };
    case 'moveAll':
    case 'tablesMoveAll':
    case 'listMoveAll':
      return {
        ...ui,
        tab: 'seat',
        ...viewOf(state),
        hover: 't10',
        pop: moveAllPop(state, 't4'),
      };
    case 'moveAllThree':
    case 'tablesMoveAllThree':
    case 'listMoveAllThree': {
      const emptied = ['t2', 't8'].reduce(
        (next, id) =>
          moved(next, id, {
            chairs: byId(next, id).chairs.map((chair) =>
              chair.state === 'unusable' ? chair : { state: 'empty' },
            ),
          }),
        plan,
      );

      return {
        ...ui,
        tab: 'seat',
        plan: emptied,
        ...viewOf(state),
        pop: moveAllPop(state, 't4'),
      };
    }
    case 'moveAllMany':
    case 'tablesMoveAllMany':
    case 'listMoveAllMany': {
      const emptied = ['t1', 't2', 't3', 't5', 't6', 't7', 't8', 't9'].reduce(
        (next, id) =>
          moved(next, id, {
            chairs: byId(next, id).chairs.map((chair) =>
              chair.state === 'unusable' ? chair : { state: 'empty' },
            ),
          }),
        plan,
      );

      return {
        ...ui,
        tab: 'seat',
        plan: {
          ...emptied,
          room: { ...ROOM, l: 2200 },
          items: [...emptied.items, ...moreTables()],
        },
        ...viewOf(state),
        pop: moveAllPop(state, 't4'),
      };
    }
    case 'undone':
    case 'tablesUndone':
    case 'listUndone':
      return {
        ...ui,
        tab: 'seat',
        ...viewOf(state),
        bar: { kind: 'undo', words: SW.undone },
      };
    case 'moveAllNone':
    case 'tablesMoveAllNone':
    case 'listMoveAllNone': {
      const t10 = byId(plan, 't10');
      const six = [
        'Ada Obi',
        'Tomás Silva',
        'Chloé Martin',
        'Femi Bello',
        'Rui Costa',
        'Lea Klein',
      ];

      return {
        ...ui,
        tab: 'seat',
        plan: moved(plan, 't10', {
          chairs: t10.chairs.map((chair, index) =>
            index < six.length ? { state: 'taken', who: six[index]! } : chair,
          ),
        }),
        ...viewOf(state, 't1'),
        hover: 't1',
        pop: moveAllPop(state, 't1'),
      };
    }
    case 'emptyTable':
      return { ...ui, tab: 'seat', chosen: ['t10'] };
    case 'everyoneSeated': {
      let next = { plan, tray: ui.tray };

      for (const party of ui.tray.filter((one) => one.reply === 'coming')) {
        const table = next.plan.items.find(
          (item) => item.kind !== 'single' && usable(item) - filled(item) >= peopleIn(party),
        );

        if (table != null) next = seated(next.plan, next.tray, party.id, table.id);
      }
      return { ...ui, tab: 'seat', plan: next.plan, tray: next.tray };
    }
    case 'nobodyComing':
      return {
        ...ui,
        tab: 'seat',
        plan: {
          ...plan,
          items: plan.items.map((item) => ({
            ...item,
            chairs: item.chairs.map((chair) =>
              chair.state === 'taken' || chair.state === 'held'
                ? { state: 'empty' as const }
                : chair,
            ),
          })),
        },
        tray: ui.tray.filter((party) => party.reply !== 'coming'),
      };
    case 'noMatch':
      return { ...ui, tab: 'seat', search: 'Olu' };
    case 'notSureYet':
      return { ...ui, tab: 'seat', unsure: true };
    case 'tables':
      return { ...ui, tab: 'seat', view: 'tables' };
    case 'tablesPicked':
      return {
        ...ui,
        tab: 'seat',
        view: 'tables',
        picked: 'kwame',
        hover: 't8',
        bar: { kind: 'tint', words: pickWords(ui.tray[0]!), does: 'pick' },
      };
    case 'tablesChair':
      return {
        ...ui,
        tab: 'seat',
        view: 'tables',
        picked: 'kwame',
        hover: 't8',
        hoverChair: 7,
        bar: { kind: 'tint', words: pickWords(ui.tray[0]!), does: 'pick' },
      };
    case 'tablesSwap':
      return {
        ...ui,
        tab: 'seat',
        view: 'tables',
        picked: 'lucia',
        hover: 't4',
        hoverChair: 2,
        pop: { kind: 'swap', table: 't4', chair: 2, party: 'lucia' },
        bar: { kind: 'tint', words: pickWords(ui.tray[2]!), does: 'pick' },
      };
    case 'tablesMoving': {
      const name = byId(plan, 't4').chairs[2]?.who ?? '';

      return {
        ...ui,
        tab: 'seat',
        view: 'tables',
        picked: MOVING,
        moving: { table: 't4', chair: 2 },
        bar: { kind: 'tint', words: say(SW.pickOne, { name }), does: 'pick' },
      };
    }
    case 'tablesMoved': {
      const next = movedSeat(plan, { table: 't4', chair: 2 }, 't8');

      return {
        ...ui,
        tab: 'seat',
        view: 'tables',
        plan: next?.plan ?? plan,
        hover: 't8',
        undo: { plan, tray: ui.tray },
        bar: {
          kind: 'undo',
          words: say(SW.seatedOne, { name: next?.name ?? '', table: byId(plan, 't8').name }),
          does: 'undo',
        },
      };
    }
    case 'accessPicked':
      return accessPicked(ui, ACCESS_REQUESTS);
    case 'accessLong':
      return accessPicked(ui, LONG_REQUESTS);
    case 'accessPickedOne':
      return accessPicked(ui, { [COMPANION]: ACCESS_REQUESTS[COMPANION] ?? '' });
    case 'accessPickedNone':
    case 'accessNoGuests':
      return accessPicked(ui, {});
    case 'accessNone':
      return { ...picking(ui, 'lucia'), requests: ACCESS_REQUESTS };
    case 'accessCompanion': {
      const kwame = ui.tray.find((one) => one.id === 'kwame');
      if (kwame == null) return { ...ui, tab: 'seat' };
      const { first, rest } = splitFirst(kwame);
      const next = seated(
        plan,
        [first, ...ui.tray.filter((one) => one !== kwame)],
        first.id,
        't10',
      );
      const left = {
        ...ui,
        plan: next.plan,
        tray: [...(rest == null ? [] : [rest]), ...next.tray],
      };

      return { ...picking(left, 'kwame'), requests: ACCESS_REQUESTS };
    }
    case 'accessTable':
      return accessSeated(ui, ACCESS_REQUESTS, ['t10', 1], ['t10', 2]);
    case 'accessRow':
      return accessSeated(ui, ACCESS_REQUESTS, ['rowA', 5], ['rowA', 6]);
    case 'accessSeat':
      return accessSeated(ui, ACCESS_REQUESTS, ['t10', 1], ['door', 1]);
    case 'accessFloor':
      return {
        ...accessSeated(ui, ACCESS_REQUESTS, ['t10', 1], ['t10', 2]),
        view: 'plan',
        listTab: null,
        listOpen: null,
        chosen: ['t10'],
      };
    case 'accessLongSeated':
      return accessSeated(ui, LONG_REQUESTS, ['t10', 1], ['t10', 2]);
    case 'accessReadOnly':
      return {
        ...accessSeated(ui, ACCESS_REQUESTS, ['t10', 1], ['t10', 2]),
        readOnly: true,
        people: [YOU, PRIYA],
      };
    case 'list':
      return { ...ui, tab: 'seat', view: 'list' };
    case 'listOpen':
      return {
        ...ui,
        tab: 'seat',
        view: 'list',
        picked: 'kwame',
        listOpen: 't8',
        bar: { kind: 'tint', words: pickWords(ui.tray[0]!), does: 'pick' },
      };
    case 'listSeated':
      return { ...ui, tab: 'seat', view: 'list', listTab: 'all', listOpen: 't7' };
    case 'listMoving': {
      const name = byId(plan, 't7').chairs[0]?.who ?? '';

      return {
        ...ui,
        tab: 'seat',
        view: 'list',
        listTab: 'all',
        listOpen: 't7',
        picked: MOVING,
        moving: { table: 't7', chair: 0 },
        bar: { kind: 'tint', words: say(SW.pickOne, { name }), does: 'pick' },
      };
    }
    case 'listSwap':
      return {
        ...ui,
        tab: 'seat',
        view: 'list',
        listTab: 'all',
        listOpen: 't7',
        picked: 'lucia',
        bar: { kind: 'tint', words: pickWords(ui.tray[2]!), does: 'pick' },
      };
    case 'listUnseated':
    case 'listUndoRefused': {
      const t7 = byId(plan, 't7');
      const name = t7.chairs[1]?.who ?? '';
      const after: Plan = {
        ...plan,
        items: plan.items.map((one) =>
          one.id === 't7'
            ? {
                ...one,
                chairs: one.chairs.map((chair, index) =>
                  index === 1 ? { state: 'empty' } : chair,
                ),
              }
            : one,
        ),
      };

      return {
        ...ui,
        tab: 'seat',
        view: 'list',
        listTab: 'all',
        listOpen: 't7',
        plan: after,
        tray: [...ui.tray, freedParty(name)],
        undo: { plan, tray: ui.tray, stale: state === 'listUndoRefused' },
        bar: { kind: 'undo', words: say(SW.unseatedOne, { name }), does: 'undo' },
      };
    }
    case 'listReadOnly':
      return {
        ...ui,
        readOnly: true,
        people: [YOU, PRIYA],
        tab: 'seat',
        view: 'list',
        listTab: 'all',
        listOpen: 't7',
      };
    case 'print':
      return { ...ui, print: { ...ui.print, open: true } };
    case 'printA4':
    case 'printLetter': {
      const country = state === 'printA4' ? 'GB' : 'US';

      return { ...ui, print: { ...ui.print, open: true, paper: usualPaper(country), country } };
    }
    case 'printPreparing':
      return {
        ...ui,
        print: { ...ui.print, open: true, docs: { ...NO_DOCS, floor: 'preparing' } },
      };
    case 'printDone':
      return { ...ui, print: { ...ui.print, open: true, docs: { ...NO_DOCS, lists: 'done' } } };
    case 'printFloorDone':
      return {
        ...ui,
        print: { ...ui.print, open: true, docs: { ...NO_DOCS, floorPng: 'done' } },
      };
    case 'printWhoPreparing':
      return {
        ...ui,
        print: { ...ui.print, open: true, docs: { ...NO_DOCS, who: 'preparing' } },
      };
    case 'printWhoDone':
      return { ...ui, print: { ...ui.print, open: true, docs: { ...NO_DOCS, who: 'done' } } };
    case 'printFailed':
      return { ...ui, print: { ...ui.print, open: true, docs: { ...NO_DOCS, cards: 'failed' } } };
    case 'printReadOnly':
      return { ...ui, readOnly: true, people: [YOU], print: { ...ui.print, open: true } };
    case 'paperFloor':
      return { ...ui, plan: spacedRoom(plan), paper: 'floor' };
    case 'paperFloorLetter':
      return { ...ui, plan: spacedRoom(plan), paper: 'floorLetter' };
    case 'paperFloorImage':
      return { ...ui, plan: spacedRoom(plan), paper: 'floorImage' };
    case 'paperFeatures':
      return { ...ui, plan: printedRoom(plan), paper: 'floor' };
    case 'paperFeaturesLetter':
      return { ...ui, plan: printedRoom(plan), paper: 'floorLetter' };
    case 'paperFeaturesImage':
      return { ...ui, plan: printedRoom(plan), paper: 'floorImage' };
    case 'paperFeaturesTurned':
      return { ...ui, plan: turnedOval(plan), paper: 'floor' };
    case 'paperFeaturesSpaces':
      return { ...ui, plan: withSpaces(plan), paper: 'floor' };
    case 'paperFeaturesLong':
      return { ...ui, plan: longNames(plan), paper: 'floor' };
    case 'paperFeaturesCrowded':
      return { ...ui, plan: crowded(plan), paper: 'floor' };
    case 'paperFeaturesHemmed':
      return { ...ui, plan: hemmedPillar(plan), paper: 'floor' };
    case 'paperFeaturesEdge':
      return { ...ui, plan: edgePillar(plan), paper: 'floor' };
    case 'paperFeaturesSpacePillar':
      return { ...ui, plan: spacePillar(plan), paper: 'floor' };
    case 'paperFeaturesSpaceTaken':
      return { ...ui, plan: spacePillar(plan, true), paper: 'floor' };
    case 'paperFeaturesSpaceLetter':
      return { ...ui, plan: spacePillar(plan, true), paper: 'floorLetter' };
    case 'paperFeaturesSpaceBoxed':
      return { ...ui, plan: boxedPillar(plan), paper: 'floor' };
    case 'paperFeaturesCorner':
      return { ...ui, plan: cornerPillar(plan), paper: 'floor' };
    case 'paperFeaturesDense':
      return { ...ui, plan: densePlan(), paper: 'floor' };
    case 'paperFeaturesWide':
      return { ...ui, plan: widePlan(), paper: 'floor' };
    case 'crowdedA4':
      return { ...ui, plan: crowdedHall(), paper: 'floor' };
    case 'crowdedLetter':
      return { ...ui, plan: crowdedHall(), paper: 'floorLetter' };
    case 'crowdedImage':
      return { ...ui, plan: crowdedHall(), paper: 'floorImage' };
    case 'crowdedNumbers':
      return { ...ui, plan: numberedHall(), paper: 'floor' };
    case 'crowdedRenamed':
      return { ...ui, plan: renamedHall(), paper: 'floor' };
    case 'crowdedLong':
      return { ...ui, plan: longHall(), paper: 'floor' };
    case 'crowdedLongLetter':
      return { ...ui, plan: longHall(), paper: 'floorLetter' };
    case 'crowdedFeatures':
      return { ...ui, plan: featuredHall(), paper: 'floor' };
    case 'crowdedMixed':
      return { ...ui, plan: mixedHall(), paper: 'floor' };
    case 'crowdedFeaturesLetter':
      return { ...ui, plan: featuredHall(), paper: 'floorLetter' };
    case 'crowdedSmall':
      return { ...ui, plan: smallHall(), paper: 'floor' };
    case 'crowdedRefused':
      return {
        ...ui,
        plan: denseHall(),
        print: { ...ui.print, open: true, tooDense: true, docs: { ...NO_DOCS, floor: 'refused' } },
      };
    case 'crowdedNamesRefused':
      return {
        ...ui,
        plan: namedGrid(),
        print: {
          ...ui.print,
          open: true,
          paper: 'Letter',
          country: 'US',
          tooDense: true,
          docs: { ...NO_DOCS, floor: 'refused' },
        },
      };
    case 'partsA4':
      return { ...ui, plan: denseHall(), paper: 'parts' };
    case 'partsSmallRoom':
      return { ...ui, plan: addedTables(SMALL_ROOM, 200), paper: 'parts' };
    case 'partsLetter':
      return { ...ui, plan: denseHall(), paper: 'partsLetter' };
    case 'partsSpace':
      return { ...ui, plan: withSpace(denseHall(), 'q8', 0), paper: 'parts' };
    case 'partsTwo':
      return { ...ui, plan: addedTables(LONG_ROOM, 120), paper: 'parts' };
    case 'partsSix':
      return { ...ui, plan: gridHall(SIX_PITCH), paper: 'parts' };
    case 'partsNine':
      return { ...ui, plan: gridHall(180), paper: 'parts' };
    case 'partsImage':
      return { ...ui, plan: denseHall(), paper: 'partsImage' };
    case 'partsFeatures':
      return { ...ui, plan: partedHall(), paper: 'parts' };
    case 'partsMiddleFeature':
      return { ...ui, plan: middlePillarHall(), paper: 'parts' };
    case 'partsOnCut':
      return { ...ui, plan: cutHall(), paper: 'parts' };
    case 'partsRefused':
      return {
        ...ui,
        plan: gridHall(160),
        print: {
          ...ui.print,
          open: true,
          tooDense: true,
          parts: true,
          docs: { ...NO_DOCS, floor: 'refused' },
        },
      };
    case 'partsPreparing':
      return {
        ...ui,
        plan: denseHall(),
        print: { ...ui.print, open: true, parts: true, docs: { ...NO_DOCS, floor: 'preparing' } },
      };
    case 'paperLists':
      return { ...ui, paper: 'lists' };
    case 'paperListsEnd':
      return { ...ui, paper: 'listsEnd' };
    case 'paperNobody':
      return { ...ui, paper: 'nobody' };
    case 'paperCard':
      return { ...ui, paper: 'card' };
    case 'paperCardTop':
      return { ...ui, paper: 'cardTop' };
    case 'paperWho':
      return { ...ui, paper: 'who' };
    case 'paperWhoLetter':
      return { ...ui, paper: 'whoLetter' };
    case 'paperWhoEnd':
      return { ...ui, paper: 'whoEnd' };
    case 'paperWhoEndLetter':
      return { ...ui, paper: 'whoEndLetter' };
    case 'paperWhoNobody':
    case 'paperWhoNobodyLetter':
      return {
        ...ui,
        ...nobodySeated(ui),
        paper: state === 'paperWhoNobody' ? 'whoNobody' : 'whoNobodyLetter',
      };
    case 'paperWhoGuests':
    case 'paperWhoGuestsLetter':
      return {
        ...ui,
        ...companionsSeated(ui),
        paper: state === 'paperWhoGuests' ? 'whoGuests' : 'whoGuestsLetter',
      };
    case 'paperListsLongWord':
      return { ...ui, paper: 'listsLongWord' };
    case 'paperFloorLongWord':
      return { ...ui, plan: spacedRoom(plan), paper: 'floorLongWord' };
    case 'paperFloorLongWordLetter':
      return { ...ui, plan: spacedRoom(plan), paper: 'floorLongWordLetter' };
    case 'paperWhoLongWord':
      return { ...ui, paper: 'whoLongWord' };
    case 'paperWhoLongWordLetter':
      return { ...ui, paper: 'whoLongWordLetter' };
    case 'paperWhoLongWordEnd':
      return { ...ui, paper: 'whoLongWordEnd' };
    case 'paperWhoLongWordEndLetter':
      return { ...ui, paper: 'whoLongWordEndLetter' };
    case 'paperCardLongWord':
      return { ...ui, paper: 'cardLongWord' };
    case 'paperCardLongWordLetter':
      return { ...ui, paper: 'cardLongWordLetter' };
    case 'paperCardLongWordName':
      return { ...ui, paper: 'cardLongWordName' };
    case 'paperCardLongWordNameLetter':
      return { ...ui, paper: 'cardLongWordNameLetter' };
    case 'paperCardTopLetter':
      return { ...ui, paper: 'cardTopLetter' };
    case 'paperCardWords':
      return { ...ui, paper: 'cardWords' };
    case 'paperCardWordsLetter':
      return { ...ui, paper: 'cardWordsLetter' };
    case 'paperCardCjk':
      return { ...ui, paper: 'cardCjk' };
    case 'paperCardCjkLetter':
      return { ...ui, paper: 'cardCjkLetter' };
    case 'paperCardHangul':
      return { ...ui, paper: 'cardHangul' };
    case 'paperCardHangulLetter':
      return { ...ui, paper: 'cardHangulLetter' };
    default:
      return choosingSeed(state, ui);
  }
}

/** sc-5031: every chair emptied and its guest back in the tray, so the head still counts everyone coming. */
function nobodySeated(ui: Ui): Pick<Ui, 'plan' | 'tray'> {
  const freed = freedFrom(ui.plan.items).map((party) =>
    party.name === 'Sofia Rossi' ? { ...party, reply: 'notSure' as const } : party,
  );

  return {
    plan: {
      ...ui.plan,
      items: ui.plan.items.map((item) => ({
        ...item,
        chairs: item.chairs.map((chair) =>
          chair.state === 'taken' || chair.state === 'held' ? { state: 'empty' as const } : chair,
        ),
      })),
    },
    tray: [...ui.tray, ...freed],
  };
}

const COMPANION = say(SW.guestOf, { name: 'Kwame Mensah' });
const ACCESS_REQUESTS = {
  'Kwame Mensah': 'A chair with arms, and room beside it for crutches',
  [COMPANION]: 'Lip-reads, so a seat facing the speeches',
};
/** 100 characters, the most Access, Other takes. */
const LONG_REQUESTS = {
  ...ACCESS_REQUESTS,
  'Kwame Mensah':
    'Walks with a frame: a clear path from the door and a firm chair with arms that does not fold, please',
};

function picking(ui: Ui, id: string): Ui {
  const party = ui.tray.find((one) => one.id === id);

  return party == null
    ? ui
    : {
        ...ui,
        tab: 'seat',
        picked: id,
        bar: { kind: 'tint', words: pickWords(party), does: 'pick' },
      };
}

const accessPicked = (ui: Ui, requests: Ui['requests']): Ui => ({
  ...picking(ui, 'kwame'),
  requests,
});

/** sc-202198: Kwame Mensah and his unnamed companion seated, the List on All with the companion's own table, row or seat open. */
function accessSeated(
  ui: Ui,
  requests: Ui['requests'],
  lead: readonly [string, number],
  companion: readonly [string, number],
): Ui {
  const takes = (item: Item, [id, at]: readonly [string, number], who: Chair): Item =>
    item.id !== id
      ? item
      : { ...item, chairs: item.chairs.map((chair, index) => (index === at - 1 ? who : chair)) };
  const items = ui.plan.items.map((item) =>
    takes(takes(item, lead, { state: 'taken', who: 'Kwame Mensah', party: 'kwame' }), companion, {
      state: 'taken',
      who: COMPANION,
      party: 'kwame',
      unnamed: true,
    }),
  );

  return {
    ...ui,
    tab: 'seat',
    view: 'list',
    listTab: 'all',
    listOpen: companion[0],
    plan: { ...ui.plan, items },
    tray: ui.tray.filter((party) => party.id !== 'kwame'),
    requests,
  };
}

/** sc-5031: Kwame Mensah beside his unnamed companion at Table 10, and Amaka Eze's two unnamed companions seated without her, in Row A and at Table 8. */
function companionsSeated(ui: Ui): Pick<Ui, 'plan' | 'tray'> {
  const seat = (id: string, at: number, who: Chair) => (item: Item) =>
    item.id !== id
      ? item
      : {
          ...item,
          chairs: item.chairs.map((chair, index) => (index === at - 1 ? who : chair)),
        };
  const guestOf = (name: string, party: string): Chair => ({
    state: 'taken',
    who: say(SW.guestOf, { name }),
    party,
    unnamed: true,
  });
  const items = [
    seat('t10', 1, { state: 'taken', who: 'Kwame Mensah', party: 'kwame' }),
    seat('t10', 2, guestOf('Kwame Mensah', 'kwame')),
    seat('t8', 6, guestOf('Amaka Eze', 'amaka')),
    seat('rowA', 5, guestOf('Amaka Eze', 'amaka')),
  ].reduce((now, step) => now.map(step), ui.plan.items);

  return {
    plan: { ...ui.plan, items },
    tray: ui.tray
      .filter((party) => party.id !== 'kwame')
      .map((party) => (party.id === 'amaka' ? { ...party, companions: [] } : party)),
  };
}

const SIX_TABLES = ['t1', 't2', 't3', 't4', 't5', 't6'];
const SCATTERED = ['t1', 't5', 't6', 't10'];
const MIXED = [...SCATTERED, 'rowA', 'door'];
const GARDEN = ['t6', 't7', 't8', 't9', 't10'];

/** The Selection panel's states (sc-4717): the box, Add to choice, Select all, and each tool. */
function choosingSeed(state: SeatingState, ui: Ui): Ui {
  const plan = ui.plan;
  const of = (ids: readonly string[]) => ids.map((id) => byId(plan, id));

  switch (state) {
    case 'boxDrawing':
      return {
        ...ui,
        chosen: ['t1', 't2', 't6', 't7'],
        box: { x0: 250, y0: 450, x1: 960, y1: 1100 },
      };
    case 'addOff':
      return { ...ui, chosen: ['t1'] };
    case 'addOn':
      return { ...ui, chosen: ['t1'], adding: true };
    case 'addBox':
      return {
        ...ui,
        chosen: MIXED,
        adding: true,
        box: { x0: 120, y0: 1400, x1: 900, y1: 1740 },
      };
    case 'addMixed':
      return { ...ui, chosen: MIXED, adding: true };
    case 'selectAll':
      return { ...ui, chosen: plan.items.map((item) => item.id) };
    case 'kindMenu':
      return { ...ui, kindMenu: true };
    case 'selection':
      return { ...ui, chosen: SIX_TABLES };
    case 'spaceTwo':
      return { ...ui, chosen: ['t6', 't7'] };
    case 'aligned': {
      const before = withMoved(plan, [
        { ...byId(plan, 't6'), y: 990 },
        { ...byId(plan, 't7'), y: 1060 },
        { ...byId(plan, 't8'), y: 1010 },
      ]);
      const chosen = ['t6', 't7', 't8'].map((id) => byId(before, id));
      const words = say(SW.doneTop, { things: thingsOf(chosen) });

      return {
        ...ui,
        plan: withMoved(before, aligned(chosen, 'top')),
        chosen: ['t6', 't7', 't8'],
        undo: { plan: before, tray: ui.tray },
        bar: { kind: 'undo', words, does: 'undo' },
        spoken: words,
      };
    }
    case 'gridOpen':
      return { ...ui, chosen: SIX_TABLES, fold: 'grid', grid: { ...ui.grid, gap: '1.5' } };
    case 'gridWall':
    case 'gridEdge': {
      const chosen = ['t3', 't4', 't5', 't9', 't10'];
      const out = outsider(plan, gridOf(of(chosen), 5, 100).moved);

      return {
        ...ui,
        chosen,
        fold: 'grid',
        grid: { columns: '5', gap: '1', errors: {} },
        refused:
          state === 'gridEdge' && out != null ? say(SW.edgeRefused, { name: out.name }) : null,
      };
    }
    case 'gridWide': {
      const chosen = plan.items.filter((item) => /^t\d+$/u.test(item.id)).map((item) => item.id);
      const { w, l } = gridOf(of(chosen), 10, 100);

      return {
        ...ui,
        chosen,
        fold: 'grid',
        grid: { columns: '10', gap: '1', errors: {} },
        refused: tooBig(plan, w, l, ui.units),
      };
    }
    case 'gridFields':
      return {
        ...ui,
        chosen: SIX_TABLES,
        fold: 'grid',
        grid: { columns: '0', gap: '12', errors: { columns: SW.columnsRange, gap: SW.gapRange } },
        focus: 'gridColumns',
      };
    case 'gridFeet':
      return {
        ...ui,
        units: 'us',
        chosen: SIX_TABLES,
        fold: 'grid',
        grid: { columns: '3', gap: '40', errors: { gap: SW.gapRangeFeet } },
        focus: 'gridGap',
      };
    case 'renumberOpen':
      return {
        ...ui,
        chosen: [...GARDEN, 'rowA'],
        fold: 'renumber',
        renumber: { start: '11', error: null },
      };
    case 'renumberClash':
      return {
        ...ui,
        chosen: ['t1', 't2', 't3', 't4', 't5'],
        fold: 'renumber',
        renumber: { start: '7', error: say(SW.renumberClash, { name: 'Table 7' }) },
        focus: 'renumberStart',
      };
    case 'renumberBlank':
      return {
        ...ui,
        chosen: ['t1', 't2', 't3', 't4', 't5'],
        fold: 'renumber',
        renumber: { start: '', error: SW.startRange },
        focus: 'renumberStart',
      };
    case 'sectionOpen':
      return { ...ui, chosen: GARDEN, fold: 'section', sectionPick: 'stage' };
    case 'duplicatedMany': {
      const made = copiesOf(plan, of(['t6', 't7', 't8']));

      if (!('copies' in made)) return ui;
      const words = many('duplicatedMany', made.copies.length);

      return {
        ...ui,
        plan: { ...plan, items: [...plan.items, ...made.copies] },
        chosen: made.copies.map((item) => item.id),
        undo: { plan, tray: ui.tray },
        bar: { kind: 'undo', words, does: 'undo' },
        spoken: words,
      };
    }
    case 'deleteMany':
      return { ...ui, chosen: SIX_TABLES, asking: { kind: 'deleteItems', ids: SIX_TABLES } };
    case 'deleteManyEmpty': {
      const ids = ['t10', 'bar1', 'bar2'];

      return { ...ui, chosen: ids, asking: { kind: 'deleteItems', ids } };
    }
    case 'deleteMixed': {
      const ids = ['t8', 'rowA', 'door'];

      return { ...ui, chosen: ids, asking: { kind: 'deleteItems', ids } };
    }
    case 'deleteManyChanged': {
      const doomed = plan.items.filter((item) => SIX_TABLES.includes(item.id));
      const freed = freedFrom(doomed);
      const after = { ...plan, items: plan.items.filter((item) => !SIX_TABLES.includes(item.id)) };
      const since = seated(after, [...ui.tray, ...freed], freed[0]!.id, 't8');

      return {
        ...ui,
        plan: since.plan,
        tray: since.tray,
        chosen: [],
        rings: { t8: [{ who: PRIYA }] },
        people: [PRIYA, SADE],
        undo: { plan, tray: ui.tray, chosen: SIX_TABLES, stale: true },
        bar: {
          kind: 'undo',
          words: many('deletedMany', seatedOf(doomed), { things: thingsOf(doomed) }),
          does: 'undo',
        },
      };
    }
    case 'toolChanged': {
      const chosen = ['t1', 't2', 't3', 't4', 't5'];

      return {
        ...ui,
        plan: moved(plan, 't5', { y: 660 }),
        chosen,
        rings: { t5: [{ who: PRIYA }] },
        people: [PRIYA, SADE],
        bar: {
          kind: 'amber',
          words: say(SW.stepChanged, { name: PRIYA.name, table: 'Table 5' }),
        },
      };
    }
    case 'readOnlyMany':
      return { ...ui, readOnly: true, people: [YOU, PRIYA] };
    default:
      return ui;
  }
}

/** Runs Auto-seat on the Ui as `by` would at `at`: the plan carries the proposal, the tray keeps everyone until they are accepted. */
export function proposedUi(ui: Ui, by: Person, at: string): Ui {
  const run = propose(ui.plan, ui.tray, SAMPLE_NOTES);
  const tables = proposedTables(run.plan);

  return {
    ...ui,
    plan: run.plan,
    auto: {
      asking: false,
      by: by.name,
      at,
      stamps: Object.fromEntries(tables.map((item) => [item.id, stampOf(item)])),
      left: run.left,
    },
    spoken: readyWords(
      proposedGuests(run.plan),
      tables.length,
      run.left.reduce(
        (sum, one) => sum + peopleIn(ui.tray.find((party) => party.id === one.party)!),
        0,
      ),
    ),
  };
}

const FILLERS = [
  'Ada Okafor',
  'Ben Lima',
  'Carla Ruiz',
  'Dele Ajayi',
  'Eva Novak',
  'Femi Ojo',
  'Gina Russo',
  'Hassan Ali',
  'Iris Weber',
  'Jide Cole',
  'Kofi Boateng',
  'Lena Vogel',
  'Mina Park',
  'Noah Reed',
];

/** A fuller room for the reasons: Tables 7, 9 and 10 and the bars full, so a party of two finds no two seats together. */
function fuller(plan: Plan): Plan {
  const names = [...FILLERS];
  let k = 0;

  return {
    ...plan,
    items: plan.items.map((item) =>
      ['t7', 't9', 't10', 'bar1', 'bar2'].includes(item.id)
        ? {
            ...item,
            chairs: item.chairs.map((chair): Chair => {
              if (chair.state !== 'empty') return chair;
              k += 1;
              return { state: 'taken', who: names[k % names.length] };
            }),
          }
        : item,
    ),
  };
}

function autoSeedOf(start: Ui, state: AutoState): Ui {
  const ui: Ui = { ...start, tab: 'seat' };

  switch (state) {
    case 'autoBefore':
      return ui;
    case 'autoAsk':
      return { ...ui, auto: { ...NO_PROPOSAL, asking: true } };
    case 'autoNobody':
      return { ...seedOf('everyoneSeated'), tab: 'seat' };
    case 'autoProposed':
      return proposedUi(ui, YOU, PROPOSED_AT);
    case 'autoLeftOver':
      return proposedUi({ ...ui, plan: fuller(ui.plan) }, YOU, PROPOSED_AT);
    case 'autoAccepted': {
      const was = proposedUi(ui, YOU, PROPOSED_AT);
      const done = accepted(was.plan, was.tray, ['t8']);
      const words = autoSeatedWords(done.guests, 1);

      return {
        ...was,
        plan: done.plan,
        tray: done.tray,
        auto: {
          ...was.auto,
          stamps: Object.fromEntries(Object.entries(was.auto.stamps).filter(([id]) => id !== 't8')),
        },
        undo: { plan: was.plan, tray: was.tray, auto: was.auto },
        bar: { kind: 'undo', words, does: 'undo' },
        spoken: words,
      };
    }
    case 'autoChanged':
    case 'autoAllChanged': {
      const was = proposedUi(ui, YOU, PROPOSED_AT);
      const plan = {
        ...was.plan,
        items: was.plan.items.map((item) =>
          item.id === 't8'
            ? {
                ...item,
                chairs: item.chairs.map((chair, index): Chair =>
                  index === 9
                    ? { state: 'taken', who: 'Hugo Lambert', party: 'hugo', reply: 'notSure' }
                    : chair,
                ),
              }
            : item,
        ),
      };
      const changed = was.plan.items.filter((item) => item.id === 't8');
      const tray = was.tray.filter((party) => party.id !== 'hugo');

      if (state === 'autoChanged')
        return {
          ...was,
          plan,
          tray,
          bar: { kind: 'amber', words: changedWords(changed) },
          spoken: changedWords(changed),
        };
      const done = accepted(plan, tray, ['t10']);
      const words = `${autoSeatedWords(done.guests, 1)} ${changedWords(changed)}`;

      return {
        ...was,
        plan: done.plan,
        tray: done.tray,
        auto: { ...was.auto, stamps: { t8: was.auto.stamps.t8 ?? '' } },
        undo: { plan, tray, auto: was.auto },
        bar: { kind: 'undo', words, does: 'undo' },
        spoken: words,
      };
    }
    case 'autoReplace': {
      const was = proposedUi(ui, PRIYA, EARLIER_AT);

      return { ...was, spoken: '', auto: { ...was.auto, asking: true } };
    }
    case 'autoTables':
      return { ...proposedUi(ui, YOU, PROPOSED_AT), view: 'tables', spoken: '' };
    case 'autoList':
      return { ...proposedUi(ui, YOU, PROPOSED_AT), view: 'list', listOpen: 't8', spoken: '' };
    case 'autoReadOnly':
      return { ...proposedUi(ui, PRIYA, EARLIER_AT), readOnly: true, people: [YOU], spoken: '' };
  }
}

/** sc-1364: each state opens on the sample's four notes, two of them broken at Table 6 and one of those reaching Table 8. */
function notesSeedOf(start: Ui, state: NoteStateKey): Ui {
  const notes: Notes = { ...NO_NOTES, list: sampleNotes() };
  const ui: Ui = { ...start, tab: 'seat', notes };
  const lina = (draft: Partial<NoteDraft>): Ui => ({
    ...ui,
    notes: { ...notes, guest: 'Lina Haddad', draft: { ...EMPTY_DRAFT, ...draft } },
  });

  switch (state) {
    case 'notesSeat':
      return ui;
    case 'notesList':
      return { ...ui, notes: { ...notes, shown: 'notes' } };
    case 'notesNone':
      return {
        ...ui,
        notes: { ...notes, shown: 'notes', list: notes.list.filter((one) => one.id > 'n2') },
      };
    case 'notesEmpty':
      return { ...ui, notes: { ...NO_NOTES, shown: 'notes' } };
    case 'notesShown':
      return { ...ui, chosen: ['t6'], notes: { ...notes, shown: 'notes', entry: 'n1' } };
    case 'notesTables':
      return { ...ui, view: 'tables', notes: { ...notes, shown: 'notes' } };
    case 'notesGuest':
      return { ...ui, notes: { ...notes, guest: 'Inês Duarte' } };
    case 'notesChair':
      return { ...ui, tab: 'arrange', chair: { id: 't6', i: 4 } };
    case 'notesTableGuests':
      return { ...ui, view: 'tables', chosen: ['t6'] };
    case 'notesFromList':
      return { ...ui, view: 'list', listTab: 'all', listOpen: 't6' };
    case 'notesAdd':
      return lina({ kind: 'together', search: 'Ross' });
    case 'notesBlank':
      return lina({ errors: { kind: NW.chooseKind, guest: NW.chooseGuest } });
    case 'notesSame':
      return lina({
        kind: 'apart',
        search: 'Imran',
        guest: 'Imran Khan',
        errors: { guest: noteSay(NW.same, { name: 'Lina Haddad', other: 'Imran Khan' }) },
      });
    case 'notesReplace': {
      const old = notes.list[0]!;

      return lina({ kind: 'together', search: 'Imran', guest: 'Imran Khan', asking: old });
    }
    case 'notesNoMatch':
      return lina({ kind: 'together', search: 'Femi Adebayo' });
    case 'notesLive':
      return { ...ui, notes: { ...notes, shown: 'notes', live: true }, people: [PRIYA] };
    case 'notesReadOnly':
      return { ...ui, readOnly: true, people: [YOU, PRIYA] };
  }
}

/** sc-4010: each state opens on the sample room with its seven features and the guest list's access needs, sc-1364's notes beside them. */
function featureSeedOf(start: Ui, state: FeatureState): Ui {
  const plan = featured(start.plan);
  const ui: Ui = {
    ...start,
    plan,
    needs: SAMPLE_NEEDS,
    notes: { ...NO_NOTES, list: sampleNotes() },
  };
  const choose = (id: string, change: Partial<RoomUi> = {}): Ui => {
    const feature = plan.features?.find((one) => one.id === id);

    return {
      ...ui,
      rf: {
        ...NO_ROOM_UI,
        chosen: id,
        draft: feature == null ? null : draftOf(feature),
        ...change,
      },
    };
  };
  const bar = choose('f3').rf;

  switch (state) {
    case 'rfPlan':
      return ui;
    case 'rfAddMenu':
      return { ...ui, rf: { ...NO_ROOM_UI, menu: true } };
    case 'rfAreaName':
      return { ...ui, rf: { ...NO_ROOM_UI, naming: { name: '' } } };
    case 'rfAreaBlank':
      return { ...ui, rf: { ...NO_ROOM_UI, naming: { name: '', error: FW.enterAreaName } } };
    case 'rfAreaLong':
      return {
        ...ui,
        rf: {
          ...NO_ROOM_UI,
          naming: {
            name: 'Photo wall and the guest book by the garden doors',
            error: FW.areaTooLong,
          },
        },
      };
    case 'rfAddedCentre': {
      const empty = { ...plan, items: [], features: [] };
      const { feature } = newFeature('stage', '', empty);

      return {
        ...ui,
        plan: { ...empty, features: [feature] },
        tray: [],
        notes: NO_NOTES,
        undo: { plan: empty, tray: [] },
        bar: { kind: 'undo', words: fsay(FW.addedCentre, { name: FW.stage }), does: 'undo' },
        rf: { ...NO_ROOM_UI, chosen: feature.id, draft: draftOf(feature) },
      };
    }
    case 'rfAddedNearest': {
      const { feature } = newFeature('bar', '', plan);
      const next = { ...plan, features: [...(plan.features ?? []), feature] };

      return {
        ...ui,
        plan: next,
        undo: { plan, tray: ui.tray },
        bar: { kind: 'undo', words: fsay(FW.addedNearest, { name: FW.bar }), does: 'undo' },
        rf: { ...NO_ROOM_UI, chosen: feature.id, draft: draftOf(feature) },
      };
    }
    case 'rfBar':
      return choose('f3');
    case 'rfArea':
      return choose('f7');
    case 'rfExit':
      return choose('f5');
    case 'rfTooWide':
      return choose('f3', {
        draft: bar.draft == null ? null : { ...bar.draft, w: '2600' },
        errors: { w: fsay(FW.widthRange, { max: '2,400' }) },
      });
    case 'rfOutside':
      return choose('f3', {
        draft: bar.draft == null ? null : { ...bar.draft, w: '1200' },
        errors: { rot: fsay(FW.outside, { the: 'The Bar' }) },
      });
    case 'rfTurnRefused': {
      const exit = plan.features?.find((one) => one.id === 'f4');

      return {
        ...choose('f4'),
        bar: {
          kind: 'amber',
          words: exit == null ? '' : fsay(FW.outside, { the: theOf(exit, true) }),
        },
      };
    }
    case 'rfDeleteAsk':
      return choose('f3', { deleting: true });
    case 'rfAreaDeleteAsk':
      return choose('f7', { deleting: true });
    case 'rfExitDeleteAsk':
      return choose('f5', { deleting: true });
    case 'rfExitDeleted':
      return {
        ...ui,
        tab: 'seat',
        notes: { ...ui.notes, shown: 'notes' },
        plan: { ...plan, features: (plan.features ?? []).filter((one) => one.id !== 'f5') },
        bar: { kind: 'undo', words: FW.exitDeleted },
      };
    case 'rfNotASeat':
      return {
        ...ui,
        tab: 'seat',
        picked: 'marta',
        bar: { kind: 'amber', words: fsay(FW.notASeat, { name: FW.bar }) },
      };
    case 'rfChair':
      return { ...ui, chair: { id: 't10', i: 0 } };
    case 'rfSpace':
      return { ...ui, chair: { id: 't5', i: 9 } };
    case 'rfSpaceRefused':
      return {
        ...ui,
        chair: { id: 't6', i: 0 },
        notice: { tone: 'amber', words: fsay(FW.someoneThere, { name: 'Elena Rossi' }) },
      };
    case 'rfNotes':
      return { ...ui, tab: 'seat', notes: { ...ui.notes, shown: 'notes' } };
    case 'rfTag':
      return { ...ui, chosen: ['t9'] };
    case 'rfNoExits':
      return {
        ...ui,
        tab: 'seat',
        notes: { ...ui.notes, shown: 'notes' },
        plan: { ...plan, features: (plan.features ?? []).filter((one) => one.kind !== 'exit') },
      };
    case 'rfGuest':
      return { ...ui, tab: 'seat', notes: { ...ui.notes, guest: 'Elena Rossi' } };
    case 'rfLive':
      return { ...ui, tab: 'seat', notes: { ...ui.notes, shown: 'notes', live: true } };
    case 'rfTables':
      return { ...ui, view: 'tables', notes: { ...ui.notes, shown: 'notes' } };
    case 'rfReadOnly':
      return { ...choose('f3'), readOnly: true };
    case 'rfChipNames':
      return longChips(ui);
    case 'rfChipZoomOut':
      return { ...longChips(ui), camera: { s: 0.25 * AT_100, cx: 1200, cy: 900 } };
    case 'rfChipNarrowRoom':
      return smallRoom(ui, 1000, 600);
    case 'rfChipTinyRoom':
      return smallRoom(ui, 200, 200);
    case 'rfChipSaved': {
      const named = choose('f7');
      const features = (plan.features ?? []).map((one) =>
        one.id === 'f7' ? { ...one, name: CHIP_NAMES.saved } : one,
      );
      const f7 = features.find((one) => one.id === 'f7');

      return {
        ...named,
        plan: { ...plan, features },
        rf: { ...named.rf, draft: f7 == null ? null : draftOf(f7) },
      };
    }
  }
}

/** sc-112629's five names, AC bullet 1, on the room cleared of its tables so every chip shows. */
function longChips(ui: Ui): Ui {
  const keep = (ui.plan.features ?? []).filter((one) => one.kind !== 'area');
  const area = (id: string, name: string, x: number, y: number): Feature => ({
    id,
    kind: 'area',
    name,
    shape: 'rect',
    w: 300,
    l: 200,
    x,
    y,
    rot: 0,
  });

  return {
    ...ui,
    tray: [],
    plan: {
      ...ui.plan,
      items: [],
      sections: [],
      features: [
        ...keep,
        area('f7', 'Cake table', 2200, 260),
        area('c1', CHIP_NAMES.wide, 1300, 330),
        area('c2', CHIP_NAMES.marks, 450, 1300),
        area('c3', CHIP_NAMES.spaced, 1900, 900),
      ],
    },
  };
}

/** A room as wide on screen at 25% as sc-112629's narrow cases: 10 m is 125 px, 2 m is 25 px. */
function smallRoom(ui: Ui, w: number, l: number): Ui {
  const side = Math.min(w, l) / 2;

  return {
    ...ui,
    tray: [],
    camera: { s: 0.25 * AT_100, cx: w / 2, cy: l / 2 },
    plan: {
      room: { name: 'Garden room', w, l },
      items: [],
      sections: [],
      features: [
        {
          id: 'c1',
          kind: 'area',
          name: CHIP_NAMES.wide,
          shape: 'rect',
          w: side,
          l: side,
          x: w / 2,
          y: l / 2,
          rot: 0,
        },
      ],
    },
  };
}

/** sc-4718: each state opens on the sample event, its organisation holding three layouts unless it says otherwise. */
function layoutSeedOf(start: Ui, state: LayoutState): Ui {
  const noPlan: Ui = {
    ...start,
    plan: { room: null, items: [], sections: [] },
    people: [],
  };
  const from = (lay: Partial<LayoutUi> = {}): Ui => ({
    ...noPlan,
    panel: { kind: 'fromLayout' },
    lay: { ...start.lay, ...lay },
  });
  const list = (lay: Partial<LayoutUi> = {}, more: Partial<Ui> = {}): Ui => ({
    ...start,
    panel: { kind: 'layouts' },
    lay: { ...start.lay, ...lay },
    ...more,
  });
  const saving = (room: string, venue: string | null, more: Partial<LayoutUi> = {}): Ui => {
    const ui = list({ venue, ...more });
    const plan = {
      ...ui.plan,
      room: ui.plan.room == null ? null : { ...ui.plan.room, name: room },
    };

    return {
      ...ui,
      plan,
      lay: {
        ...ui.lay,
        saving: { name: nameDefault(room, venue), error: null, limit: false },
        ...more,
      },
    };
  };
  const hall = start.plan.room?.name ?? 'Main hall';

  switch (state) {
    case 'layCard':
      return noPlan;
    case 'layCardNone':
      return { ...noPlan, lay: NO_LAYOUTS };
    case 'layCardReadOnly':
      return { ...noPlan, readOnly: true };
    case 'layFrom':
      return from();
    case 'layFromChosen':
      return from({ chosen: 'lay-garden' });
    case 'layFromNothing':
      return { ...from({ chooseError: true }), focus: 'layoutChoice' };
    case 'layFromNone':
      return { ...from(), lay: { ...NO_LAYOUTS } };
    case 'layFromFeet':
      return { ...from({ chosen: 'lay-garden' }), units: 'us' };
    case 'layFromUsed': {
      const garden = sampleLayouts()[0]!;

      return {
        ...noPlan,
        plan: planFrom(garden),
        notice: { tone: 'green', words: sayLayout(LW.used, { name: garden.name }) },
      };
    }
    case 'layConflict':
      return from({ chosen: 'lay-garden', planMeanwhile: true, conflict: true });
    case 'layList':
      return list();
    case 'layListEmpty':
      return list({ saved: [] });
    case 'laySave':
      return saving(hall, start.lay.venue);
    case 'laySaveVenueOnly':
      return saving('', start.lay.venue);
    case 'laySaveRoomOnly':
      return saving(hall, null);
    case 'laySaveRoomLong':
      return saving(LONG_ROOM_NAME, start.lay.venue);
    case 'laySaveNeither':
      return saving('', null);
    case 'laySaveBlank': {
      const ui = saving('', null);

      return {
        ...ui,
        lay: { ...ui.lay, saving: { name: '', error: LW.nameBlank, limit: false } },
        focus: 'layoutName',
      };
    }
    case 'laySaveTaken': {
      const ui = saving(hall, start.lay.venue);
      const name = nameDefault(hall, start.lay.venue);

      return {
        ...ui,
        lay: {
          ...ui.lay,
          saving: { name, error: nameRefusal(name, ui.lay.saved), limit: false },
        },
        focus: 'layoutName',
      };
    }
    case 'laySaveLimit': {
      const ui = saving('Long gallery', start.lay.venue, { saved: fiftyLayouts() });

      return {
        ...ui,
        lay: {
          ...ui.lay,
          saving: { name: 'Long gallery, The Landmark', error: null, limit: true },
        },
      };
    }
    case 'laySaved': {
      const plan = { ...start.plan, room: { name: 'Long gallery', w: 2400, l: 1800 } };
      const fresh = layoutOf(plan, 'lay-gallery', 'Long gallery, The Landmark');

      return list({ saved: [...start.lay.saved, fresh] }, { plan });
    }
    case 'layRename':
      return {
        ...list({ renaming: { id: 'lay-lawn', name: 'Ceremony lawn, Ashby Manor', error: null } }),
        focus: 'layoutRename',
      };
    case 'layRenameTaken':
      return {
        ...list({
          renaming: {
            id: 'lay-lawn',
            name: 'garden room,  hotel lumiere',
            error: sayLayout(LW.nameTaken, { name: 'Garden room, Hotel Lumière' }),
          },
        }),
        focus: 'layoutRename',
      };
    case 'layDeleteAsk':
      return list({}, { asking: { kind: 'deleteLayout', id: 'lay-lawn' } });
    case 'layReadOnly':
      return { ...start, readOnly: true, people: [YOU, PRIYA] };
    case 'layHeadEs':
      return { ...start, lay: { ...start.lay, head: 'es' } };
    case 'layHeadFr':
      return { ...start, lay: { ...start.lay, head: 'fr' } };
  }
}
