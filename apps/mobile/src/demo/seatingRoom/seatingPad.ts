import {
  SEATING_LIMITS,
  type SeatingChair,
  type SeatingPlan,
  type SectionColour,
  type TableShape,
} from '@soirely/api-client';
import { chairStateOf, floorItems, peopleInParty } from '@soirely/domain';

import { toggledUnusable } from '../../kit/seatingActs.ts';
import { EVERYWHERE, type PlaceFilter, placesShown } from './seatingRoomFilter.ts';
import type { Spot } from './seatingRoomFloor.ts';
import { type Act, type Floor, acted, pickedIn } from './seatingRoomFlow.ts';
import type { Change } from './seatingRoomLayout.ts';
import {
  type Refusal,
  type RoomDraft,
  type RoomRead,
  placeAt,
  readRoom,
  usableChairs,
} from './seatingRoomRules.ts';
import { rowOf } from './seatingRoomRows.ts';
import { type Hit, type Sight, WHOLE } from './seatingRoomSight.ts';

export type View = 'room' | 'tables' | 'list';
export type Mode = 'arrange' | 'seat';
export type ItemPage = 'actions' | 'rename' | 'shape' | 'section' | 'rotate';

export type Problem =
  Refusal | { kind: 'blank' } | { kind: 'long'; most: number } | { kind: 'notSaved' };

export type Open =
  | { kind: 'add' | 'filter' | 'key' }
  | { kind: 'item'; page: ItemPage; problem: Problem | null }
  | { kind: 'chair'; chair: SeatingChair };

export interface SectionForm {
  id: string | null;
  name: string;
  colour: SectionColour;
  problem: Problem | null;
}

export interface Settings {
  draft: RoomDraft;
  snap: boolean;
  checked: boolean;
  refused: { count: number; widthCm: number; lengthCm: number } | null;
  section: SectionForm | null;
  /** What did not get through. Sent again as it was, it keeps its key: the first may have been saved. */
  failed: { key: string; save: PadSave } | null;
}

export type Asked = { kind: 'delete' | 'deleteSection'; id: string } | { kind: 'deletePlan' };

export type PadSave = Change | { kind: 'deletePlan' };

export interface Pad {
  floor: Floor;
  view: View;
  mode: Mode;
  shows: PlaceFilter;
  /** Shown whole past the filter, because somebody asked for a seat there. */
  past: string | null;
  chosen: string | null;
  open: Open | null;
  placing: TableShape | null;
  openRows: readonly string[];
  snap: boolean;
  sight: Sight;
  settings: Settings | null;
  ask: Asked | null;
  saving: { key: string; save: PadSave } | null;
  /** The seat was chosen before the guest, so what is said of it stands at the foot. */
  chairFirst: boolean;
  dropped: boolean;
}

export type PadAct =
  | { pad: 'view'; view: View }
  | { pad: 'mode'; mode: Mode }
  | { pad: 'toggle'; what: 'add' | 'filter' | 'key' }
  | { pad: 'shut' }
  | { pad: 'shows'; shows: Partial<PlaceFilter> }
  | { pad: 'sight'; sight: Sight }
  | { pad: 'tapPlace'; placeId: string }
  | { pad: 'tapChair'; chair: SeatingChair }
  | { pad: 'tapFloor' }
  | { pad: 'seatAGuest'; chair: SeatingChair }
  | { pad: 'mark'; chair: SeatingChair }
  | { pad: 'space'; chair: SeatingChair }
  | { pad: 'page'; page: ItemPage }
  | { pad: 'add'; what: TableShape | 'row' | 'seat' }
  | { pad: 'putAt'; at: Spot | null }
  | { pad: 'stopPlacing' }
  | { pad: 'save'; change: Change }
  | { pad: 'rename'; name: string }
  | { pad: 'seatGuests' }
  | { pad: 'openRow'; placeId: string }
  | { pad: 'drop'; guestId: string; on: Hit; here?: boolean }
  | { pad: 'ask'; ask: Asked | null }
  | { pad: 'delete' }
  | { pad: 'settings'; draft: RoomDraft | null }
  | { pad: 'draft'; draft: Partial<RoomDraft> }
  | { pad: 'draftSnap'; snap: boolean }
  | { pad: 'saveRoom'; locale: string }
  | { pad: 'section'; form: Omit<SectionForm, 'problem'> | null }
  | { pad: 'draftSection'; form: Partial<Pick<SectionForm, 'name' | 'colour'>> }
  | { pad: 'saveSection' };

export type Step = Act | PadAct;

export function padOf(floor: Floor, more: Partial<Pad> = {}): Pad {
  return {
    floor,
    view: 'room',
    mode: floor.tray ? 'seat' : 'arrange',
    shows: EVERYWHERE,
    past: null,
    chosen: null,
    open: null,
    placing: null,
    openRows: [],
    snap: true,
    sight: WHOLE,
    settings: null,
    ask: null,
    saving: null,
    chairFirst: false,
    dropped: false,
    ...more,
  };
}

export function busy({ floor, saving }: Pad): boolean {
  return floor.sending != null || saving != null;
}

export function canChange(pad: Pad): boolean {
  return pad.floor.may.manageSeating && pad.floor.online && !busy(pad);
}

export function chairState(plan: SeatingPlan, { id, seat }: SeatingChair) {
  const item = placeAt(plan, id);

  return chairStateOf(plan, id, seat, item != null && !usableChairs(item).includes(seat));
}

export function litPlaces({ shows, past }: Pad, plan: SeatingPlan): ReadonlySet<string> {
  const lit = new Set(placesShown(plan, shows).map((row) => row.id));
  if (past != null) lit.add(past);

  return lit;
}

/** What is on its way cannot be called back: its question, its prompt and its form stay until the answer. */
function callsBack(step: Step): boolean {
  if ('act' in step) return ['cancel', 'keep', 'notJust', 'close'].includes(step.act);
  if (step.pad === 'ask') return step.ask == null;
  if (step.pad === 'settings') return step.draft == null;
  if (step.pad === 'section') return step.form == null;

  return step.pad === 'stopPlacing';
}

const SENDS = new Set<Act['act']>([
  'start',
  'add',
  'seatHere',
  'seatAt',
  'seatJust',
  'unseat',
  'swap',
  'undo',
  'retry',
]);

/** The chair the bar names: where the guest on their way, not saved or short of seats was to go, or the one chosen first. */
function intendedChair({ plan, sending, failed, short, chair }: Floor): SeatingChair | null {
  const sent = [sending?.save, failed?.save].find((save) => save?.kind === 'seat');
  const placement = sent?.placement ?? short?.placement;
  if (placement == null) return chair;
  const item = plan == null ? null : placeAt(plan, placement.placeId);

  return item == null || placement.chair == null
    ? null
    : { kind: item.kind, id: placement.placeId, seat: placement.chair };
}

export function ringedChairs({ floor }: Pad): readonly SeatingChair[] {
  const chair = intendedChair(floor);
  if (chair == null) return floor.marks;

  return [chair, ...floor.marks.filter(({ id, seat }) => id !== chair.id || seat !== chair.seat)];
}

export function near(...ids: readonly string[]): Sight {
  return { kind: 'places', ids };
}

/** The phone opens a table's seats in a sheet. Here they are in the room already: it moves to them, or only the chair is ringed. */
function inTheRoom(pad: Pad, was: Floor, act: Act): Pad {
  const { floor } = pad;
  const { sheet, said } = floor;
  if (sheet?.kind !== 'seats') return pad;
  const lost = said?.kind === 'seatGone' && was.said !== said;
  const next = {
    ...pad,
    floor: { ...floor, sheet: was.sheet?.kind === 'current' ? was.sheet : null },
  };
  if (act.act !== 'showSeat' && !lost) return next;

  return {
    ...next,
    view: 'room',
    open: null,
    chosen: null,
    past: sheet.placeId,
    sight: near(sheet.placeId),
    floor: { ...next.floor, marks: sheet.shown == null ? [] : [sheet.shown] },
  };
}

function onFloor(pad: Pad, act: Act): Pad {
  if (pad.saving != null && SENDS.has(act.act)) return pad;
  const floor = acted(pad.floor, act);
  if (floor === pad.floor) return pad;
  const next = inTheRoom({ ...pad, floor }, pad.floor, act);

  switch (act.act) {
    case 'tray':
      return act.open
        ? { ...next, view: 'room', mode: 'seat', open: null, chosen: null, placing: null }
        : next;
    case 'seatAGuest':
      return {
        ...next,
        view: 'room',
        mode: 'seat',
        open: null,
        chosen: null,
        chairFirst: true,
        sight: floor.chair == null ? next.sight : near(floor.chair.id),
      };
    case 'move':
      return { ...next, mode: 'seat', open: null, chosen: null, chairFirst: false };
    case 'pick':
      return {
        ...next,
        mode: act.here === true && act.guestId != null ? 'seat' : next.mode,
        open: null,
        chosen: null,
        chairFirst: pad.floor.chair != null,
      };
    case 'cancel':
      return { ...next, chairFirst: false };
    case 'seatHere':
    case 'seatAt':
      return { ...next, floor: { ...next.floor, marks: [] } };
    case 'askSwap':
      return { ...next, open: null, floor: { ...next.floor, marks: [] } };
    case 'unseat':
      return { ...next, open: null };
    default:
      return next;
  }
}

/** The phone chooses a guest for a chair of the sheet that is open, which the iPad has not got. */
function chairFirst(pad: Pad, { id, seat }: SeatingChair): Pad {
  if (!canChange(pad)) return pad;
  const sheet = { kind: 'seats', placeId: id, shown: null, chosen: null } as const;

  return onFloor({ ...pad, floor: { ...pad.floor, sheet } }, { act: 'seatAGuest', seat });
}

function marksChair(pad: Pad, { id, seat }: SeatingChair): Pad {
  const row = pad.floor.plan == null ? null : rowOf(pad.floor.plan, id);
  if (row == null) return pad;
  if (row.item.kind === 'seat')
    return saves(pad, { kind: 'seat', id, changes: { unusable: !row.item.one.unusable } });

  return saves(pad, {
    kind: row.item.kind,
    id,
    changes: { unusableSeats: toggledUnusable(row, seat) },
  });
}

function turnsSpace(pad: Pad, { id, seat }: SeatingChair): Pad {
  const table = pad.floor.plan?.tables.find((one) => one.id === id);
  if (table == null) return pad;
  const spaces = table.wheelchairSpaces;
  const wheelchairSpaces = spaces.includes(seat)
    ? spaces.filter((one) => one !== seat)
    : [...spaces, seat];

  return saves(pad, { kind: 'table', id, changes: { wheelchairSpaces } });
}

function saves(pad: Pad, save: PadSave): Pad {
  if (!canChange(pad)) return pad;
  const failed = pad.settings?.failed ?? null;
  const again = failed != null && JSON.stringify(failed.save) === JSON.stringify(save);
  const asked = pad.floor.asked + (again ? 0 : 1);

  return {
    ...pad,
    saving: { key: again ? failed.key : `save-${asked}`, save },
    settings: pad.settings == null ? null : { ...pad.settings, failed: null },
    floor: { ...pad.floor, asked, said: null },
  };
}

function tapPlace(pad: Pad, placeId: string): Pad {
  const { floor, chosen, open } = pad;
  if (floor.picked != null) return onFloor(pad, { act: 'seatHere', placeId });
  const shut = chosen === placeId && open?.kind === 'item';

  return {
    ...pad,
    chosen: shut ? null : placeId,
    open: shut ? null : { kind: 'item', page: 'actions', problem: null },
    floor: { ...floor, marks: [], said: null },
  };
}

function tapChair(pad: Pad, chair: SeatingChair): Pad {
  const { floor, open } = pad;
  const { plan, picked } = floor;
  if (plan == null) return pad;
  const { state, guest } = chairState(plan, chair);
  const guestId = guest?.id ?? null;
  if (picked != null && state === 'empty') return onFloor(pad, { act: 'seatAt', chair });
  if (picked != null && state === 'taken' && guestId != null && guestId !== picked)
    return onFloor(pad, { act: 'askSwap', otherId: guestId });
  const again =
    open?.kind === 'chair' && open.chair.id === chair.id && open.chair.seat === chair.seat;

  return {
    ...pad,
    chosen: null,
    open: again ? null : { kind: 'chair', chair },
    floor: { ...floor, marks: again ? [] : [chair], said: picked == null ? null : floor.said },
  };
}

function drop(pad: Pad, guestId: string, on: Hit, here: boolean): Pad {
  if (!canChange(pad)) return pad;
  const from = pad.floor.chair == null ? pad : onFloor(pad, { act: 'cancel' });
  const picked = onFloor(from, { act: 'pick', guestId, here });
  if (picked.floor.picked !== guestId || on.kind === 'floor') return picked;
  if (on.kind === 'place') return onFloor(picked, { act: 'seatHere', placeId: on.placeId });
  const { plan } = picked.floor;
  const item = plan == null ? null : placeAt(plan, on.placeId);

  return item == null
    ? picked
    : tapChair(picked, { kind: item.kind, id: on.placeId, seat: on.seat });
}

export function nameProblem(typed: string, most: number): Problem | null {
  const name = typed.trim();
  if (name === '') return { kind: 'blank' };

  return [...name].length > most ? { kind: 'long', most } : null;
}

function renames(pad: Pad, typed: string): Pad {
  const { chosen, open, floor } = pad;
  const item = floor.plan == null || chosen == null ? null : placeAt(floor.plan, chosen);
  if (item == null || open?.kind !== 'item') return pad;
  const { tableNameMaximum, rowLabelMaximum, seatNameMaximum } = SEATING_LIMITS;
  const problem = nameProblem(
    typed,
    { table: tableNameMaximum, row: rowLabelMaximum, seat: seatNameMaximum }[item.kind],
  );
  if (problem != null) return { ...pad, open: { ...open, problem } };
  const { id } = item.one;
  if (item.kind === 'row') return saves(pad, { kind: 'row', id, changes: { label: typed } });

  return saves(pad, { kind: item.kind, id, changes: { name: typed } });
}

function savesRoom(pad: Pad, locale: string): Pad {
  const { settings, floor } = pad;
  if (settings == null || floor.plan == null || !canChange(pad)) return pad;
  const { room }: RoomRead = readRoom(settings.draft, floor.system, locale);
  if (room == null)
    return { ...pad, settings: { ...settings, checked: true, refused: null, failed: null } };
  const { roomName, widthCm, lengthCm } = floor.plan;
  const same = room.roomName === roomName && room.widthCm === widthCm && room.lengthCm === lengthCm;
  if (same) return { ...pad, snap: settings.snap, settings: null };

  return saves({ ...pad, settings: { ...settings, refused: null } }, { kind: 'room', room });
}

function savesSection(pad: Pad): Pad {
  const form = pad.settings?.section;
  if (pad.settings == null || form == null) return pad;
  const problem = nameProblem(form.name, SEATING_LIMITS.sectionNameMaximum);
  if (problem != null)
    return { ...pad, settings: { ...pad.settings, section: { ...form, problem } } };
  const { id, name, colour } = form;

  return saves(
    pad,
    id == null ? { kind: 'addSection', name, colour } : { kind: 'section', id, name, colour },
  );
}

/** A place the filter takes out of Tables or List has no card for its actions to stand beside. */
function filtered(pad: Pad, shows: PlaceFilter): Pad {
  const { plan } = pad.floor;
  const next = { ...pad, shows, past: null };
  const kept =
    pad.view === 'room' || plan == null || pad.chosen == null
      ? true
      : litPlaces(next, plan).has(pad.chosen);

  return kept ? next : { ...next, chosen: null };
}

function onPad(pad: Pad, act: PadAct): Pad {
  const { floor, settings } = pad;

  switch (act.pad) {
    case 'view':
      return act.view === pad.view
        ? pad
        : {
            ...pad,
            view: act.view,
            open: null,
            chosen: null,
            placing: null,
            floor: { ...floor, tray: act.view === 'room' && floor.tray },
          };
    case 'mode':
      return act.mode === 'seat'
        ? onFloor({ ...pad, open: null }, { act: 'tray', open: true })
        : { ...pad, mode: 'arrange', open: null, floor: { ...floor, tray: false } };
    case 'toggle':
      return {
        ...pad,
        open: pad.open?.kind === act.what ? null : { kind: act.what },
        chosen: null,
        placing: null,
      };
    case 'shut':
      return { ...pad, open: null, chosen: pad.open?.kind === 'item' ? null : pad.chosen };
    case 'shows':
      return filtered(pad, { ...pad.shows, ...act.shows });
    case 'sight':
      return { ...pad, sight: act.sight };
    case 'tapPlace':
      return tapPlace(pad, act.placeId);
    case 'tapChair':
      return tapChair(pad, act.chair);
    case 'seatAGuest':
      return chairFirst(pad, act.chair);
    case 'mark':
      return marksChair(pad, act.chair);
    case 'space':
      return turnsSpace(pad, act.chair);
    case 'tapFloor':
      return {
        ...pad,
        open: null,
        chosen: null,
        floor: { ...floor, marks: [] },
      };
    case 'page':
      return pad.chosen == null
        ? pad
        : { ...pad, open: { kind: 'item', page: act.page, problem: null } };
    case 'add':
      if (!canChange(pad)) return pad;
      if (act.what === 'row' || act.what === 'seat' || pad.view !== 'room')
        return saves({ ...pad, open: null }, { kind: 'add', what: act.what, at: null });

      return {
        ...onFloor(pad, { act: 'cancel' }),
        open: null,
        chosen: null,
        placing: act.what,
      };
    case 'putAt':
      return pad.placing == null ? pad : saves(pad, { kind: 'add', what: pad.placing, at: act.at });
    case 'stopPlacing':
      return { ...pad, placing: null };
    case 'save':
      return saves(pad, act.change);
    case 'rename':
      return renames(pad, act.name);
    case 'seatGuests':
      return onFloor(pad, { act: 'tray', open: true });
    case 'openRow':
      return {
        ...pad,
        openRows: pad.openRows.includes(act.placeId)
          ? pad.openRows.filter((id) => id !== act.placeId)
          : [...pad.openRows, act.placeId],
      };
    case 'drop':
      return { ...drop(pad, act.guestId, act.on, act.here === true), dropped: true };
    case 'ask':
      return { ...pad, ask: act.ask, open: act.ask == null ? pad.open : null };
    case 'delete': {
      const { ask } = pad;
      if (ask == null) return pad;

      return saves(pad, ask);
    }
    case 'settings':
      return {
        ...pad,
        open: null,
        chosen: null,
        settings:
          act.draft == null
            ? null
            : {
                draft: act.draft,
                snap: pad.snap,
                checked: false,
                refused: null,
                section: null,
                failed: null,
              },
      };
    case 'draft':
      return settings == null
        ? pad
        : {
            ...pad,
            settings: {
              ...settings,
              draft: { ...settings.draft, ...act.draft },
              checked: false,
              refused: null,
            },
          };
    case 'draftSnap':
      return settings == null ? pad : { ...pad, settings: { ...settings, snap: act.snap } };
    case 'saveRoom':
      return savesRoom(pad, act.locale);
    case 'section':
      return settings == null
        ? pad
        : {
            ...pad,
            settings: {
              ...settings,
              failed: null,
              section: act.form == null ? null : { ...act.form, problem: null },
            },
          };
    case 'draftSection':
      return settings?.section == null
        ? pad
        : {
            ...pad,
            settings: { ...settings, section: { ...settings.section, ...act.form, problem: null } },
          };
    case 'saveSection':
      return savesSection(pad);
  }
}

const LETS_THE_CHAIR_GO = new Set(['tray', 'view', 'mode', 'toggle', 'shut']);

export function padActed(pad: Pad, step: Step): Pad {
  if (busy(pad) && callsBack(step)) return pad;
  const next = 'pad' in step ? onPad(pad, step) : onFloor(pad, step);
  const leaves = pad.open?.kind === 'chair' && next.open?.kind !== 'chair';
  if (!leaves || !LETS_THE_CHAIR_GO.has('pad' in step ? step.pad : step.act)) return next;

  return { ...next, floor: { ...next.floor, marks: [] } };
}

export function offering(pad: Pad): ReadonlySet<string> {
  const { plan } = pad.floor;
  const party = pickedIn(pad.floor);
  if (plan == null || party == null) return NONE;
  const people = peopleInParty(party);

  return new Set(
    floorItems(plan)
      .filter(
        (item) =>
          usableChairs(item).length -
            plan.guests.filter(({ seat }) => seat?.id === item.one.id).length >=
          people,
      )
      .map((item) => item.one.id),
  );
}

const NONE: ReadonlySet<string> = new Set();
