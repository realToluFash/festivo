import type {
  MeasurementSystem,
  SeatingChair,
  SeatingGuest,
  SeatingMove,
  SeatingPlan,
  TableShape,
} from '@soirely/api-client';
import { type TrayFilter, type WaitingParty, guestOf, pickedParty } from '@soirely/domain';

import { type ListRow, type ListTab, openingTab } from '../../kit/seatingList.ts';
import { toggledUnusable } from '../../kit/seatingActs.ts';
import { hereNow, hereParty, inOrder, isHere, mayBeSeated } from './hereNow.ts';
import {
  type AccessCue,
  type Answer,
  type Desk,
  type Placement,
  type Preset,
  type Rights,
  type RoomDraft,
  type RoomRead,
  type SavedNeeds,
  accessCues,
  deskOf,
  done,
  isListed,
  placementStands,
  readRoom,
  received,
  seatGuest,
  settled,
  startedPlan,
  swapGuests,
  undoMoves,
  unseatGuest,
  withPreset,
} from './seatingRoomRules.ts';
import { GROUP_ORDER } from './seatingRoomSample.ts';
import { addTable, changeTable } from './seatingRoomTables.ts';
import { rowOf, rowsOf } from './seatingRoomRows.ts';

export type RoomSize = NonNullable<RoomRead['room']>;

export type Save =
  | { kind: 'start'; room: RoomSize }
  | { kind: 'table'; shape: TableShape }
  | { kind: 'seat'; placement: Placement; from: SeatingChair | null }
  | { kind: 'swap'; first: string; second: string; from: readonly (SeatingChair | null)[] }
  | { kind: 'unseat'; guestId: string }
  | { kind: 'mark'; chair: SeatingChair }
  | { kind: 'undo'; moves: readonly SeatingMove[]; people: readonly SeatingGuest[] };

export interface Sent {
  key: string;
  save: Save;
}

export type Said =
  | { kind: 'seated'; moves: readonly SeatingMove[]; apart: boolean }
  | { kind: 'swapped'; first: string; second: string; moves: readonly SeatingMove[] }
  | { kind: 'unseated'; guestId: string; moves: readonly SeatingMove[] }
  | { kind: 'added'; tableId: string }
  | { kind: 'startedFirst' }
  | { kind: 'race'; guestId: string }
  | { kind: 'full'; placeId: string }
  | { kind: 'inUse'; guestId: string }
  | { kind: 'seatedElsewhere'; guestId: string }
  | { kind: 'notWaiting'; guestId: string }
  | { kind: 'seatGone' }
  | { kind: 'guestGone'; guest: SeatingGuest }
  | { kind: 'undone' }
  | { kind: 'undoRefused'; people: readonly SeatingGuest[] }
  | { kind: 'notSaved' }
  | { kind: 'cleared'; moves: readonly SeatingMove[] }
  | { kind: 'deleted'; place: ListRow; guests: number }
  | { kind: 'outside'; placeId: string };

export type Side = 'width' | 'length';

export type Sheet =
  | {
      kind: 'start';
      draft: RoomDraft;
      checked: Readonly<Record<Side, boolean>>;
      failed: Sent | null;
    }
  | { kind: 'add'; failed: Sent | null; noFit: boolean }
  | { kind: 'seats'; placeId: string; shown: SeatingChair | null; chosen: number | null }
  | { kind: 'current'; people: readonly SeatingGuest[]; over: string | null }
  | { kind: 'needs' };

export interface Short {
  placement: Placement;
  free: number;
  party: number;
}

export type Mishap = 'fails' | 'lost';

export interface Floor {
  reading: 'loading' | 'failed' | 'ready';
  /** What this phone last loaded. The server's own copy moves on without it. */
  plan: SeatingPlan | null;
  server: Desk | null;
  guests: SeatingPlan['guests'];
  may: Rights;
  needs: SavedNeeds;
  system: MeasurementSystem;
  online: boolean;
  mishap: Mishap | null;
  asked: number;
  sending: Sent | null;
  tray: boolean;
  filter: TrayFilter;
  tab: ListTab;
  /** Who has come through the door, in the order Here now keeps while the page is open. Null outside check-in. */
  here: readonly string[] | null;
  picked: string | null;
  /** The pick was made in Here now, so it takes those of the party who are here. */
  fromHere: boolean;
  chair: SeatingChair | null;
  short: Short | null;
  swap: { first: string; second: string } | null;
  sheet: Sheet | null;
  failed: Sent | null;
  said: Said | null;
  marks: readonly SeatingChair[];
}

export const NO_FILTER: TrayFilter = { unsure: false, search: '', groups: [] };
export const BLANK_ROOM: RoomDraft = { name: '', width: '', length: '' };

export type Named = (n: number) => string;

export type Act =
  | { act: 'startPlan' }
  | { act: 'draft'; draft: Partial<RoomDraft> }
  | { act: 'preset'; preset: Preset; written: (cm: number) => string }
  | { act: 'start'; locale: string }
  | { act: 'openAdd' }
  | { act: 'add'; shape: TableShape }
  | { act: 'tray'; open: boolean }
  | { act: 'filter'; filter: Partial<TrayFilter> }
  | { act: 'tab'; tab: ListTab }
  | { act: 'pick'; guestId: string | null; here?: boolean }
  | { act: 'seatHere'; placeId: string }
  | { act: 'seatAt'; chair: SeatingChair }
  /** The guest without their party: at a place in the List, or in the chair that was chosen first. */
  | { act: 'seatJust'; placeId: string | null }
  | { act: 'seats'; placeId: string }
  | { act: 'showSeat'; guestId: string }
  | { act: 'chooseChair'; seat: number }
  | { act: 'seatAGuest'; seat: number }
  | { act: 'move'; guestId: string }
  | { act: 'unseat'; guestId: string }
  | { act: 'mark'; seat: number }
  | { act: 'askSwap'; otherId: string }
  | { act: 'swap' }
  | { act: 'keep' }
  | { act: 'notJust' }
  | { act: 'undo' }
  | { act: 'review' }
  | { act: 'needs' }
  | { act: 'retry' }
  | { act: 'cancel' }
  | { act: 'close' }
  | { act: 'heard' }
  | { act: 'online'; online: boolean }
  /** Another device's change: the server has it, and this one hears of it unless it is offline. */
  | { act: 'live'; change: (plan: SeatingPlan) => SeatingPlan }
  | { act: 'read' }
  | { act: 'loaded' };

const CLEAR = {
  picked: null,
  fromHere: false,
  chair: null,
  short: null,
  failed: null,
  said: null,
} as const;

/** Who stands in Here now for this member: only somebody who can seat them sees it. */
export function hereIn({ plan, here, may }: Floor): readonly SeatingGuest[] {
  return plan == null || !may.manageSeating ? [] : hereNow(plan, here);
}

export function pickedIn({ plan, picked, fromHere }: Floor): WaitingParty | null {
  if (plan == null || picked == null) return null;

  return fromHere ? hereParty(plan, picked) : pickedParty(plan, picked);
}

function changes(floor: Floor): boolean {
  return floor.may.manageSeating && floor.online && floor.sending == null;
}

function sends(floor: Floor, save: Save, again: Sent | null = null): Floor {
  if (!changes(floor)) return floor;
  const asked = again == null ? floor.asked + 1 : floor.asked;

  return { ...floor, asked, sending: again ?? { key: `save-${asked}`, save } };
}

function samePlace(a: SeatingChair | null, b: SeatingChair | null): boolean {
  return a?.id === b?.id && a?.seat === b?.seat;
}

function chairOn(plan: SeatingPlan | null, id: string, seat: number): SeatingChair | null {
  const row = plan == null ? null : rowOf(plan, id);

  return row == null ? null : { kind: row.item.kind, id, seat };
}

function seatsOpen(placeId: string, shown: SeatingChair | null = null): Sheet {
  return { kind: 'seats', placeId, shown, chosen: null };
}

function samePlacement(a: Placement, b: Placement): boolean {
  return (
    a.guestId === b.guestId && a.placeId === b.placeId && a.chair === b.chair && a.alone === b.alone
  );
}

/** Pressing again what was not saved sends that same save, or the server would make it twice. */
function seating(floor: Floor, placement: Placement): Floor {
  if (!changes(floor)) return floor;
  const { failed } = floor;
  if (failed?.save.kind === 'seat' && samePlacement(failed.save.placement, placement))
    return retries(floor);
  const from = guestOf(floor.plan ?? NOBODY, placement.guestId)?.seat ?? null;
  const party = floor.fromHere ? pickedIn(floor) : null;
  const people = party == null ? null : [party.lead, ...party.companions].map(({ id }) => id);

  return sends(
    { ...floor, short: null, failed: null, said: null },
    {
      kind: 'seat',
      placement: people == null ? placement : { ...placement, people },
      from,
    },
  );
}

const NOBODY = { guests: [] } as unknown as SeatingPlan;

function sameRoom(a: RoomSize, b: RoomSize): boolean {
  return a.roomName === b.roomName && a.widthCm === b.widthCm && a.lengthCm === b.lengthCm;
}

function startIn(floor: Floor, locale: string): Floor {
  const { sheet } = floor;
  if (sheet?.kind !== 'start') return floor;
  const { room } = readRoom(sheet.draft, floor.system, locale);
  if (room == null)
    return { ...floor, sheet: { ...sheet, checked: { width: true, length: true } } };

  const { failed } = sheet;
  const same = failed?.save.kind === 'start' && sameRoom(failed.save.room, room);

  return sends(floor, { kind: 'start', room }, same ? failed : null);
}

function adds(floor: Floor, sheet: Extract<Sheet, { kind: 'add' }>, shape: TableShape): Floor {
  if (!changes(floor)) return floor;
  if (sheet.failed?.save.kind === 'table' && sheet.failed.save.shape === shape)
    return retries(floor);

  return sends(
    { ...floor, sheet: { ...sheet, failed: null, noFit: false } },
    { kind: 'table', shape },
  );
}

function onSheet(floor: Floor, act: Act): Floor | null {
  const { sheet } = floor;
  if (sheet?.kind === 'start' && act.act === 'draft') {
    const { draft } = act;
    const checked = {
      width: sheet.checked.width && draft.width == null,
      length: sheet.checked.length && draft.length == null,
    };

    return { ...floor, sheet: { ...sheet, checked, draft: { ...sheet.draft, ...draft } } };
  }
  if (sheet?.kind === 'start' && act.act === 'preset') {
    const draft = withPreset(sheet.draft, act.preset, act.written);

    return { ...floor, sheet: { ...sheet, draft, checked: { width: false, length: false } } };
  }
  if (sheet?.kind === 'add' && act.act === 'add') return adds(floor, sheet, act.shape);
  if (sheet?.kind !== 'seats') return null;
  if (act.act === 'chooseChair')
    return { ...floor, sheet: { ...sheet, chosen: sheet.chosen === act.seat ? null : act.seat } };
  if (act.act === 'seatAGuest') {
    if (!changes(floor)) return floor;

    return {
      ...floor,
      ...CLEAR,
      sheet: null,
      tray: true,
      marks: [],
      chair: chairOn(floor.plan, sheet.placeId, act.seat),
    };
  }
  if (act.act === 'mark') {
    const chair = chairOn(floor.plan, sheet.placeId, act.seat);

    return chair == null ? floor : sends({ ...floor, said: null }, { kind: 'mark', chair });
  }

  return null;
}

/** A search or a group that leaves the picked guest out lets go of them: the prompt would name somebody the list no longer shows. */
function filtered(floor: Floor, filter: TrayFilter): Floor {
  const { plan, picked, fromHere, failed } = floor;
  const kept =
    plan == null ||
    picked == null ||
    fromHere ||
    failed != null ||
    isListed(plan, filter, GROUP_ORDER, picked);

  return kept ? { ...floor, filter } : { ...floor, filter, picked: null, short: null, said: null };
}

function picks(floor: Floor, guestId: string | null, fromHere: boolean): Floor {
  const { chair } = floor;
  if (guestId == null) return { ...floor, ...CLEAR, chair };
  const picked = { ...floor, ...CLEAR, marks: [], chair, picked: guestId, fromHere };

  return chair == null
    ? picked
    : seating(
        { ...picked, failed: floor.failed },
        { guestId, placeId: chair.id, chair: chair.seat, alone: false },
      );
}

function shows(floor: Floor, guestId: string): Floor {
  const now = guestOf(floor.server?.plan ?? floor.plan ?? NOBODY, guestId)?.seat ?? null;
  if (floor.online && now == null) return withTheirChairs(refreshed(floor));
  const chair = floor.online ? now : (guestOf(floor.plan ?? NOBODY, guestId)?.seat ?? null);

  return chair == null
    ? floor
    : { ...(floor.online ? refreshed(floor) : floor), sheet: seatsOpen(chair.id, chair) };
}

/** The chairs of everyone in **Current seats**, where the plan has them now. */
function withTheirChairs(floor: Floor): Floor {
  const { plan, sheet } = floor;

  return plan == null || sheet?.kind !== 'current'
    ? floor
    : { ...floor, marks: chairsNow(plan, sheet.people) };
}

function chairsNow(plan: SeatingPlan, people: readonly SeatingGuest[]): SeatingChair[] {
  return people.flatMap(({ id }) => guestOf(plan, id)?.seat ?? []);
}

function reviews(floor: Floor): Floor {
  const { said, sheet } = floor;
  if (said?.kind !== 'undoRefused') return floor;
  const over = sheet?.kind === 'seats' ? sheet.placeId : null;

  return withTheirChairs({
    ...(floor.online ? refreshed(floor) : floor),
    said: null,
    sheet: { kind: 'current', people: said.people, over },
  });
}

/** What the picked party needs, for somebody who may see it. */
export function pickedNeeds(floor: Floor): AccessCue[] {
  const { needs, may } = floor;
  const party = pickedIn(floor);

  return party == null ? [] : accessCues(party, needs, may);
}

function stillAsked(floor: Floor): Floor {
  const over = floor.sheet?.kind === 'needs' && pickedNeeds(floor).length === 0;

  return over ? { ...floor, sheet: null } : floor;
}

/** Back to the table whose seats it was opened over, while that table is still there. */
function closes(floor: Floor): Floor {
  const { plan, sheet } = floor;
  const over = sheet?.kind === 'current' ? sheet.over : null;
  const back = plan != null && over != null && rowOf(plan, over) != null;

  return { ...floor, swap: null, sheet: back ? seatsOpen(over) : null };
}

function retries(floor: Floor): Floor {
  if (floor.failed != null) return sends(floor, floor.failed.save, floor.failed);
  const { sheet } = floor;
  if (sheet?.kind === 'add' && sheet.failed != null)
    return sends(floor, sheet.failed.save, sheet.failed);

  return floor;
}

const TAKES_BACK: readonly Act['act'][] = ['cancel', 'keep', 'notJust'];

export function acted(floor: Floor, act: Act): Floor {
  if (floor.sending != null && TAKES_BACK.includes(act.act)) return floor;
  const inSheet = onSheet(floor, act);
  if (inSheet != null) return inSheet;

  switch (act.act) {
    case 'startPlan':
      return {
        ...floor,
        sheet: {
          kind: 'start',
          draft: BLANK_ROOM,
          checked: { width: false, length: false },
          failed: null,
        },
      };
    case 'start':
      return startIn(floor, act.locale);
    case 'openAdd':
      return changes(floor)
        ? { ...floor, ...CLEAR, sheet: { kind: 'add', failed: null, noFit: false } }
        : floor;
    case 'tray':
      return {
        ...floor,
        tray: act.open,
        sheet: floor.sheet?.kind === 'current' ? null : floor.sheet,
      };
    case 'filter':
      return filtered(floor, { ...floor.filter, ...act.filter });
    case 'tab':
      return { ...floor, tab: act.tab, short: null };
    case 'pick':
      return changes(floor) ? picks(floor, act.guestId, act.here === true) : floor;
    case 'seatHere':
      return floor.picked == null
        ? floor
        : seating(floor, {
            guestId: floor.picked,
            placeId: act.placeId,
            chair: null,
            alone: false,
          });
    case 'seatAt':
      return floor.picked == null
        ? floor
        : seating(floor, {
            guestId: floor.picked,
            placeId: act.chair.id,
            chair: act.chair.seat,
            alone: false,
          });
    case 'seatJust':
      if (act.placeId != null && floor.picked != null)
        return seating(floor, {
          guestId: floor.picked,
          placeId: act.placeId,
          chair: null,
          alone: true,
        });

      return floor.short == null
        ? floor
        : seating(floor, { ...floor.short.placement, alone: true });
    case 'seats':
      return { ...floor, sheet: seatsOpen(act.placeId) };
    case 'showSeat':
      return shows(floor, act.guestId);
    case 'move':
      return changes(floor)
        ? { ...floor, ...CLEAR, marks: [], sheet: null, picked: act.guestId }
        : floor;
    case 'unseat':
      return sends({ ...floor, said: null }, { kind: 'unseat', guestId: act.guestId });
    case 'askSwap':
      return floor.picked == null || !changes(floor)
        ? floor
        : { ...floor, said: null, swap: { first: act.otherId, second: floor.picked } };
    case 'swap': {
      const { swap, plan } = floor;
      if (swap == null || plan == null) return floor;

      return sends(floor, {
        kind: 'swap',
        ...swap,
        from: [swap.first, swap.second].map((id) => guestOf(plan, id)?.seat ?? null),
      });
    }
    case 'keep':
      return { ...floor, swap: null };
    case 'notJust':
      return { ...floor, short: null, picked: null };
    case 'undo': {
      const { said, plan } = floor;
      if (said == null || !('moves' in said)) return floor;
      const { moves } = said;

      return sends(floor, {
        kind: 'undo',
        moves,
        people: moves.flatMap(({ guestId }) => guestOf(plan ?? NOBODY, guestId) ?? []),
      });
    }
    case 'review':
      return reviews(floor);
    case 'needs':
      return pickedNeeds(floor).length === 0 ? floor : { ...floor, sheet: { kind: 'needs' } };
    case 'retry':
      return retries(floor);
    case 'cancel':
      return { ...floor, ...CLEAR, marks: [] };
    case 'close':
      return closes(floor);
    case 'heard':
      return { ...floor, said: null };
    case 'online':
      return act.online
        ? stillAsked(refreshed({ ...floor, online: true }))
        : { ...floor, online: false };
    case 'live': {
      const { server } = floor;
      if (server == null) return floor;
      const now = { ...floor, server: { ...server, plan: act.change(server.plan) } };

      return now.online ? refreshed(now) : now;
    }
    case 'read':
      return { ...floor, reading: 'loading' };
    case 'loaded':
      return { ...floor, reading: 'ready' };
    default:
      return floor;
  }
}

export function refreshed(floor: Floor): Floor {
  return joined(stillHere(heard(floor)));
}

/** Whoever has come since the group was opened goes to its end, so no row moves under a finger. */
function joined(floor: Floor): Floor {
  const { plan, here } = floor;

  return plan == null || here == null ? floor : { ...floor, here: inOrder(plan, here) };
}

/** A pick in Here now whose arrival was undone goes on as a pick of a guest who may have a seat, or is let go. */
function stillHere(floor: Floor): Floor {
  const { plan, picked, fromHere } = floor;
  const guest = fromHere && plan != null ? guestOf(plan, picked) : null;
  if (guest == null || isHere(guest)) return floor;

  return mayBeSeated(guest)
    ? { ...floor, fromHere: false }
    : { ...floor, ...CLEAR, said: { kind: 'notWaiting', guestId: guest.id } };
}

function heard(floor: Floor): Floor {
  const plan = floor.server?.plan ?? null;
  if (plan == null) return floor;
  const now = { ...floor, plan, said: stillTrueOf(plan, floor.said) };
  const gone = goneSince(floor.plan, plan, waitedOn(floor));
  if (gone != null) return withoutGuest(now, gone);
  if (floor.failed?.save.kind === 'seat') {
    const { placement, from } = floor.failed.save;
    const kept = floor.server?.kept[floor.failed.key];
    if (kept != null) return landed(now, floor.failed, { ...kept, plan });
    if (placementStands(plan, placement, from)) return now;

    return raced({ ...now, failed: null }, placement.guestId);
  }
  if (floor.chair != null) {
    const free = plan.guests.every((guest) => !samePlace(guest.seat, floor.chair));

    return free
      ? now
      : { ...now, ...CLEAR, said: { kind: 'seatGone' }, sheet: seatsOpen(floor.chair.id) };
  }
  if (floor.picked == null) return now;
  const was = guestOf(floor.plan ?? NOBODY, floor.picked)?.seat ?? null;
  const guest = guestOf(plan, floor.picked);
  if (guest?.seat == null || samePlace(guest.seat, was)) return now;

  return { ...now, ...CLEAR, said: { kind: 'seatedElsewhere', guestId: guest.id } };
}

/** A result about a guest the plan no longer has would be read out with no name. */
function stillTrueOf(plan: SeatingPlan, said: Said | null): Said | null {
  return said == null || namedIn(said).every((id) => guestOf(plan, id) != null) ? said : null;
}

function namedIn(said: Said): string[] {
  if ('moves' in said) return said.moves.map(({ guestId }) => guestId);

  return 'guestId' in said ? [said.guestId] : [];
}

function waitedOn({ failed, picked, swap }: Floor): string[] {
  const ids = [picked, swap?.first].filter((id) => id != null);

  return failed == null ? ids : [...guestsIn(failed.save), ...ids];
}

function guestsIn(save: Save): string[] {
  switch (save.kind) {
    case 'seat':
      return [save.placement.guestId];
    case 'swap':
      return [save.second, save.first];
    case 'unseat':
      return [save.guestId];
    default:
      return [];
  }
}

/** Taken from the plan before the refresh: the new one no longer has their name. */
function goneSince(
  before: SeatingPlan | null,
  now: SeatingPlan,
  ids: readonly string[],
): SeatingGuest | null {
  const gone = ids.find((id) => guestOf(now, id) == null);

  return gone == null ? null : guestOf(before ?? NOBODY, gone);
}

function withoutGuest(floor: Floor, guest: SeatingGuest): Floor {
  const picked = floor.picked === guest.id ? null : floor.picked;

  return { ...floor, ...CLEAR, picked, swap: null, marks: [], said: { kind: 'guestGone', guest } };
}

function raced(floor: Floor, guestId: string): Floor {
  return {
    ...floor,
    picked: guestId,
    chair: null,
    short: null,
    sheet: null,
    marks: [],
    said: { kind: 'race', guestId },
  };
}

function chairsOf(moves: readonly SeatingMove[]): SeatingChair[] {
  return moves.flatMap(({ to }) => (to == null ? [] : [to]));
}

function served(
  server: Desk | null,
  { key, save }: Sent,
  guests: SeatingPlan['guests'],
  named: Named,
): { server: Desk; answer: Answer; first: boolean } {
  if (server == null) {
    if (save.kind !== 'start')
      return { server: deskOf(NOBODY), answer: { kind: 'gone' }, first: false };
    const { desk, answer } = received(deskOf(NOBODY), key, () => ({
      ...DONE,
      plan: startedPlan('started', save.room, guests),
    }));

    return { server: desk, answer, first: true };
  }
  if (save.kind === 'start') {
    const first = server.kept[key] != null;

    return { server, answer: { ...DONE, plan: server.plan }, first };
  }
  const { desk, answer } = received(server, key, (plan, newId) => {
    switch (save.kind) {
      case 'table':
        return addTable(plan, save.shape, { id: newId, named, mustFit: true, on: 'phone' });
      case 'seat':
        return seatGuest(plan, save.placement);
      case 'swap': {
        const now = [save.first, save.second].map((id) => guestOf(plan, id)?.seat ?? null);

        return now.every((chair, index) => samePlace(chair, save.from[index] ?? null))
          ? swapGuests(plan, save.second, save.first)
          : { kind: 'taken', nowAt: now[1] ?? null };
      }
      case 'unseat':
        return unseatGuest(plan, save.guestId);
      case 'undo':
        return undoMoves(plan, save.moves);
      case 'mark':
        return marked(plan, save.chair);
    }
  });

  return { server: desk, answer, first: true };
}

const DONE = { kind: 'done', moves: [], apart: false, tableId: null, atCentre: false } as const;

function marked(plan: SeatingPlan, { id, seat }: SeatingChair): Answer {
  const row = rowOf(plan, id);

  if (row == null) return { kind: 'gone' };
  const unusableSeats = toggledUnusable(row, seat);
  if (row.item.kind === 'table') return changeTable(plan, id, { unusableSeats });
  const sitting = plan.guests.find(
    (guest) => guest.seat?.id === id && unusableSeats.includes(guest.seat.seat),
  );
  if (sitting != null) return { kind: 'inUse', guestId: sitting.id };

  return done(
    settled({
      ...plan,
      rows: plan.rows.map((one) => (one.id === id ? { ...one, unusableSeats } : one)),
      singleSeats: plan.singleSeats.map((one) =>
        one.id === id ? { ...one, unusable: unusableSeats.length > 0 } : one,
      ),
    }),
  );
}

/** The server's answer to what was sent, or none: a save that never reached it, or whose answer was lost on the way back. */
export function answered(floor: Floor, named: Named): Floor {
  const { sending, mishap } = floor;
  if (sending == null) return floor;
  const back = { ...floor, sending: null, mishap: null };
  if (mishap === 'fails' || !floor.online) return unsaved(back, sending);
  const { server, answer, first } = served(floor.server, sending, floor.guests, named);
  if (mishap === 'lost') return unsaved({ ...back, server }, sending);

  const now = { ...back, server, plan: server.plan };
  const gone = goneSince(floor.plan, server.plan, guestsIn(sending.save));

  return joined(gone == null ? landed(now, sending, answer, first) : withoutGuest(now, gone));
}

function unsaved(floor: Floor, sent: Sent): Floor {
  const { save } = sent;
  const { sheet } = floor;
  if (save.kind === 'start' && sheet?.kind === 'start')
    return { ...floor, sheet: { ...sheet, failed: sent } };
  if (save.kind === 'table' && sheet?.kind === 'add')
    return { ...floor, sheet: { ...sheet, failed: sent } };
  if (save.kind !== 'seat') return { ...floor, swap: null, said: { kind: 'notSaved' } };
  const { placeId, chair } = save.placement;
  const exact = chair == null ? null : chairOn(floor.plan, placeId, chair);

  return {
    ...floor,
    failed: sent,
    ...(exact == null ? {} : { marks: [exact], sheet: seatsOpen(placeId) }),
  };
}

function landed(floor: Floor, { save }: Sent, answer: Answer, first = true): Floor {
  if (answer.kind !== 'done') return refused(floor, save, answer);
  const { moves, apart, tableId } = answer;
  const rows = floor.plan == null ? [] : rowsOf(floor.plan);
  const settledIn = { ...floor, ...CLEAR, swap: null, marks: chairsOf(moves) };

  switch (save.kind) {
    case 'start':
      return {
        ...settledIn,
        sheet: null,
        tab: openingTab(rows),
        said: first ? null : { kind: 'startedFirst' },
      };
    case 'table':
      return {
        ...settledIn,
        sheet: null,
        tab: floor.tab === 'full' || rows.length === 1 ? 'space' : floor.tab,
        said: tableId == null ? null : { kind: 'added', tableId },
      };
    case 'seat':
      return {
        ...settledIn,
        sheet: save.placement.chair == null ? floor.sheet : seatsOpen(save.placement.placeId),
        said: moves.length === 0 ? null : { kind: 'seated', moves, apart },
      };
    case 'swap':
      return {
        ...settledIn,
        said: { kind: 'swapped', first: save.first, second: save.second, moves },
      };
    case 'unseat':
      return { ...settledIn, marks: [], said: { kind: 'unseated', guestId: save.guestId, moves } };
    case 'undo':
      return { ...settledIn, said: { kind: 'undone' } };
    case 'mark':
      return settledIn;
  }
}

function refused(floor: Floor, save: Save, answer: Exclude<Answer, { kind: 'done' }>): Floor {
  if (save.kind === 'table' && floor.sheet?.kind === 'add')
    return { ...floor, sheet: { ...floor.sheet, failed: null, noFit: answer.kind === 'noFit' } };
  if (save.kind === 'undo') {
    const { people } = save;
    const marks = floor.plan == null ? [] : chairsNow(floor.plan, people);

    return { ...floor, marks, said: { kind: 'undoRefused', people } };
  }
  if (answer.kind === 'inUse') return { ...floor, said: answer };
  if (save.kind === 'swap') return raced({ ...floor, swap: null }, save.second);
  if (save.kind !== 'seat') return { ...floor, said: { kind: 'notSaved' } };
  const { placement } = save;
  if (answer.kind === 'short') {
    const short = placement.chair == null ? null : { placement, ...answer };

    return { ...floor, failed: null, short };
  }
  if (answer.kind === 'taken') return raced({ ...floor, failed: null }, placement.guestId);
  if (answer.kind === 'seatedSince' || answer.kind === 'notWaiting') {
    const { guestId } = answer;
    const kind = answer.kind === 'notWaiting' ? answer.kind : 'seatedElsewhere';

    return { ...floor, ...CLEAR, said: { kind, guestId } };
  }
  if (answer.kind === 'full')
    return { ...floor, failed: null, said: { kind: 'full', placeId: placement.placeId } };

  return { ...floor, ...CLEAR };
}
