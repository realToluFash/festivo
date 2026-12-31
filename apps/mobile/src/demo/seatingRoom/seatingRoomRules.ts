import {
  type MeasurementSystem,
  type SeatedGuest,
  type SeatingChair,
  type SeatingGuest,
  type SeatingMove,
  type SeatingPlan,
  type SectionContents,
} from '@soirely/api-client';
import {
  type FloorItem,
  type RoomSideReading,
  type TrayFilter,
  type WaitingParty,
  chairStateOf,
  floorItems,
  guestOf,
  peopleInParties,
  peopleInParty,
  pickedParty,
  readRoomSide,
  sharedCounts,
  shownParties,
  waitingParties,
} from '@soirely/domain';

import { type ListRow, withoutSeat } from '../../kit/seatingList.ts';
import { listedGuests, mayBeSeated } from './hereNow.ts';

export interface Done {
  kind: 'done';
  plan: SeatingPlan;
  moves: readonly SeatingMove[];
  apart: boolean;
  tableId: string | null;
  atCentre: boolean;
}

export type Refusal =
  | { kind: 'full' }
  | { kind: 'short'; free: number; party: number }
  | { kind: 'taken'; nowAt: SeatingChair | null }
  | { kind: 'stale' }
  | { kind: 'gone' }
  | { kind: 'noFit' }
  | { kind: 'outside'; ids: readonly string[] }
  | { kind: 'inUse'; guestId: string }
  | { kind: 'seatedSince'; guestId: string }
  | { kind: 'notWaiting'; guestId: string }
  | { kind: 'belowSeated'; seated: number; keep: number }
  | { kind: 'pastEnd'; guestId: string; seat: number }
  | { kind: 'nameTaken' };

export type Answer = Done | Refusal;

export function done(plan: SeatingPlan, more: Partial<Omit<Done, 'kind' | 'plan'>> = {}): Done {
  return { kind: 'done', plan, moves: [], apart: false, tableId: null, atCentre: false, ...more };
}

export function placeAt(plan: SeatingPlan, id: string): FloorItem | null {
  return floorItems(plan).find((item) => item.one.id === id) ?? null;
}

function chairCount(item: FloorItem): number {
  return item.kind === 'seat' ? 1 : item.one.seats;
}

function chairNumbers(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

export function usableChairs(item: FloorItem): number[] {
  if (item.kind === 'seat') return item.one.unusable ? [] : [1];
  const { unusableSeats } = item.one;

  return chairNumbers(item.one.seats).filter((seat) => !unusableSeats.includes(seat));
}

/** Who sits where is kept on the guests; every other count on the plan is worked out from them here. */
export function settled(plan: SeatingPlan): SeatingPlan {
  const seated = new Map<string, SeatedGuest[]>();
  for (const guest of plan.guests) {
    if (guest.seat == null) continue;
    const here = seated.get(guest.seat.id) ?? [];
    here.push({ seat: guest.seat.seat, guestId: guest.id });
    seated.set(guest.seat.id, here);
  }
  const at = (id: string) => (seated.get(id) ?? []).sort((a, b) => a.seat - b.seat);
  const items = floorItems(plan);
  const contents = (sectionId: string | null): SectionContents => {
    const here = items.filter((item) => item.one.sectionId === sectionId);
    const many = (kind: FloorItem['kind']) => here.filter((item) => item.kind === kind).length;

    return {
      tables: many('table'),
      rows: many('row'),
      singleSeats: many('seat'),
      seats: here.reduce((sum, item) => sum + chairCount(item), 0),
    };
  };

  return {
    ...plan,
    tables: plan.tables.map((table) => ({ ...table, seated: at(table.id) })),
    rows: plan.rows.map((row) => ({ ...row, seated: at(row.id) })),
    singleSeats: plan.singleSeats.map((seat) => ({ ...seat, seated: at(seat.id) })),
    sections: plan.sections.map((section) => ({ ...section, ...contents(section.id) })),
    withoutSection: contents(null),
    counts: {
      sections: plan.sections.length,
      tables: plan.tables.length,
      rows: plan.rows.length,
      singleSeats: plan.singleSeats.length,
      seatedGuests: plan.guests.filter((guest) => guest.seat != null).length,
    },
  };
}

export interface PlanCounts {
  coming: number;
  seated: number;
  withoutSeat: number;
  undecided: number;
  chairs: number;
  taken: number;
  held: number;
  free: number;
  unusable: number;
}

export function countsOf(plan: SeatingPlan): PlanCounts {
  const states = floorItems(plan).flatMap((item) => {
    const usable = usableChairs(item);

    return chairNumbers(chairCount(item)).map(
      (seat) => chairStateOf(plan, item.one.id, seat, !usable.includes(seat)).state,
    );
  });
  const many = (state: (typeof states)[number]) => states.filter((one) => one === state).length;
  const people = sharedCounts(plan);
  const waiting = withoutSeat(listedGuests(plan));

  return {
    coming: people.seated + people.unseated,
    seated: people.seated,
    withoutSeat: waiting.coming,
    undecided: waiting.undecided,
    chairs: states.length,
    taken: many('taken'),
    held: many('held'),
    free: many('empty'),
    unusable: many('unusable'),
  };
}

export function seatsNeeded({ withoutSeat: waiting, free }: PlanCounts): number {
  return Math.max(0, waiting - free);
}

export interface GroupCount {
  group: string | null;
  people: number;
}

export function groupCounts(
  parties: readonly WaitingParty[],
  order: readonly string[],
): GroupCount[] {
  const people = new Map<string | null, number>();
  for (const party of parties) {
    const group = party.lead.groupName;
    people.set(group, (people.get(group) ?? 0) + peopleInParty(party));
  }
  if (people.size < 2) return [];
  const unlisted = [...people.keys()].filter((group) => group != null && !order.includes(group));

  return [...order, ...unlisted, null].flatMap((group) => {
    const count = people.get(group);

    return count == null ? [] : [{ group, people: count }];
  });
}

export interface Found {
  seated: SeatingGuest[];
  waiting: WaitingParty[];
  waitingPeople: number;
}

export function findGuests(plan: SeatingPlan, search: string, unsure: boolean): Found | null {
  if (search.trim() === '') return null;
  const named = plan.guests
    .filter((guest) => guest.seat != null && guest.fullName != null)
    .map((guest) => ({ lead: guest, companions: [] }));
  const waiting = shownParties(waitingParties(listedGuests(plan)), { unsure, search, groups: [] });

  return {
    seated: shownParties(named, { unsure: true, search, groups: [] }).map((one) => one.lead),
    waiting,
    waitingPeople: peopleInParties(waiting),
  };
}

export interface Tray {
  coming: number;
  /** The people behind `coming`, whatever is searched for or chosen. */
  waiting: WaitingParty[];
  undecided: number;
  /** Everyone the switch lets in, before a group is chosen. */
  listed: number;
  groups: GroupCount[];
  chosen: string[];
  parties: WaitingParty[];
}

/** A group with nobody left in it stops counting as chosen, or the tray would be empty and not say why. */
export function trayOf(plan: SeatingPlan, filter: TrayFilter, order: readonly string[]): Tray {
  const { parties, coming, undecided } = withoutSeat(listedGuests(plan));
  const listed = shownParties(parties, { ...filter, search: '', groups: [] });
  const groups = groupCounts(listed, order);
  const chosen = filter.groups.filter((key) => groups.some(({ group }) => (group ?? '') === key));

  return {
    coming,
    waiting: shownParties(parties, { unsure: false, search: '', groups: [] }),
    undecided,
    listed: peopleInParties(listed),
    groups,
    chosen,
    parties: shownParties(listed, { ...filter, search: '', groups: chosen }),
  };
}

export function isListed(
  plan: SeatingPlan,
  filter: TrayFilter,
  order: readonly string[],
  guestId: string,
): boolean {
  const found = findGuests(plan, filter.search, filter.unsure);
  const seated = guestOf(plan, guestId)?.seat != null;
  if (found == null)
    return seated || trayOf(plan, filter, order).parties.some(({ lead }) => lead.id === guestId);

  return seated
    ? found.seated.some(({ id }) => id === guestId)
    : found.waiting.some(({ lead }) => lead.id === guestId);
}

export function firstWithRoom(rows: readonly ListRow[], party: WaitingParty): ListRow | null {
  return (
    rows.find((row) => row.free >= peopleInParty(party)) ?? rows.find((row) => row.free > 0) ?? null
  );
}

export interface Band {
  top: number;
  bottom: number;
}

/** Where a pick scrolls the List, or null to stay put: the picked row whole, and its table too when both fit. `picked` takes in the access notes; `seen` ends at the prompt's soft edge or the keyboard. */
export function scrollForPick({
  offset,
  seen,
  picked,
  target,
}: {
  offset: number;
  seen: Band;
  picked: Band;
  target: Band | null;
}): number | null {
  const most = picked.top - seen.top;
  const kept = Math.min(most, Math.max(offset, picked.bottom - seen.bottom));
  const both = target == null ? kept : Math.max(kept, target.bottom - seen.bottom);
  const y = target != null && both > Math.min(most, target.top - seen.top) ? kept : both;

  return y === offset ? null : y;
}

/** A resting place moved so that no row's actions stand half under the List's soft lower edge: on, while what stays at the top still does, or else back. */
export function restsClear({
  y,
  most,
  clear,
  foot,
  actions,
}: {
  y: number;
  /** As far as it may go on. */
  most: number;
  /** How far down the List its soft edge starts, and how far down it ends. */
  clear: number;
  foot: number;
  actions: readonly Band[];
}): number {
  const cut = actions.find(({ top, bottom }) => bottom > y + clear && top < y + foot);
  if (cut == null) return y;
  const on = cut.bottom - clear;

  return on <= most ? on : Math.max(0, cut.top - foot);
}

export interface Placement {
  guestId: string;
  placeId: string;
  chair: number | null;
  alone: boolean;
  /** Who a pick in Here now takes, seated together or not at all. */
  people?: readonly string[];
}

/** Everyone a placement was to seat, for the line that says it was not saved. */
export function partyOf(plan: SeatingPlan, { guestId, people }: Placement): WaitingParty | null {
  if (people == null) return pickedParty(plan, guestId);
  const [lead, ...companions] = people.flatMap((id) => guestOf(plan, id) ?? []);

  return lead == null ? null : { lead, companions };
}

/** Who is to be seated, or why one of them no longer can be: a pick in Here now is of the people who stood in it. */
function seatingOf(
  plan: SeatingPlan,
  { guestId, alone, people }: Placement,
): WaitingParty | Refusal {
  if (people == null) return pickedParty(plan, guestId) ?? { kind: 'gone' };
  const party = (alone ? [guestId] : people).map((id) => guestOf(plan, id));
  const [lead, ...companions] = party.filter((guest) => guest != null);
  if (lead == null || companions.length + 1 < party.length) return { kind: 'gone' };
  const since = [lead, ...companions].find((guest) => guest.seat != null || !mayBeSeated(guest));
  if (since != null)
    return { kind: since.seat == null ? 'notWaiting' : 'seatedSince', guestId: since.id };

  return { lead, companions };
}

function freeChairs(plan: SeatingPlan, place: FloorItem, leaving: string | null): number[] {
  const taken = new Set(
    plan.guests.flatMap((guest) =>
      guest.seat?.id === place.one.id && guest.id !== leaving ? [guest.seat.seat] : [],
    ),
  );

  return usableChairs(place).filter((seat) => !taken.has(seat));
}

function chairsFor(
  plan: SeatingPlan,
  place: FloorItem,
  { leaving, chair, count }: { leaving: string | null; chair: number | null; count: number },
): { kind: 'chairs'; seats: number[] } | Refusal {
  let free = freeChairs(plan, place, leaving);

  if (chair != null) {
    if (!free.includes(chair)) return { kind: 'taken', nowAt: null };
    const before = place.kind === 'table' ? free.filter((seat) => seat < chair) : [];
    free = [...free.filter((seat) => seat >= chair), ...before];
  }
  if (free.length === 0) return { kind: 'full' };
  if (free.length < count) return { kind: 'short', free: free.length, party: count };
  if (chair != null) return { kind: 'chairs', seats: free.slice(0, count) };

  return { kind: 'chairs', seats: firstRun(place, free, count) };
}

export function firstRun(place: FloorItem, free: readonly number[], count: number): number[] {
  const all = chairCount(place);
  const next = (start: number, step: number) =>
    place.kind === 'table' ? ((start - 1 + step) % all) + 1 : start + step;
  const runs = chairNumbers(all).map((start) =>
    Array.from({ length: count }, (_, step) => next(start, step)),
  );

  return runs.find((run) => run.every((seat) => free.includes(seat))) ?? free.slice(0, count);
}

function sideBySide(place: FloorItem, seats: readonly number[]): boolean {
  const all = chairCount(place);

  return seats.slice(1).every((seat, index) => {
    const next = seats[index]! + 1;

    return seat === (place.kind === 'table' && next > all ? 1 : next);
  });
}

export function withMoves(plan: SeatingPlan, moves: readonly SeatingMove[]): SeatingPlan {
  const to = new Map(moves.map((move) => [move.guestId, move.to]));

  return settled({
    ...plan,
    guests: plan.guests.map((guest) =>
      to.has(guest.id) ? { ...guest, seat: to.get(guest.id) ?? null } : guest,
    ),
  });
}

/** As the API's GuestSeater::seat: a pick without a chair goes to the first run side by side, a chosen chair starts the order round the table. */
export function seatGuest(plan: SeatingPlan, placement: Placement): Answer {
  const { guestId, placeId, chair, alone } = placement;
  const party = seatingOf(plan, placement);
  const place = placeAt(plan, placeId);
  if ('kind' in party) return party;
  if (place == null) return { kind: 'gone' };
  const held = party.lead.seat;
  const here = held?.id === placeId;
  if (here && chair === held.seat) return { kind: 'taken', nowAt: held };
  if (here && place.kind === 'seat') return done(plan);

  const people = alone ? [party.lead] : [party.lead, ...party.companions];
  const chairs = chairsFor(plan, place, {
    leaving: here && chair == null ? null : guestId,
    chair,
    count: people.length,
  });
  if (chairs.kind === 'taken') return { kind: 'taken', nowAt: held };
  if (chairs.kind !== 'chairs') return chairs;
  const moves = people.map((one, index) => ({
    guestId: one.id,
    from: one.seat,
    to: { kind: place.kind, id: placeId, seat: chairs.seats[index]! },
  }));

  return done(withMoves(plan, moves), { moves, apart: !sideBySide(place, chairs.seats) });
}

export function lastFreeChair(plan: SeatingPlan, { id, seat }: SeatingChair): boolean {
  const place = placeAt(plan, id);
  const free = place == null ? [] : freeChairs(plan, place, null);

  return free.length === 1 && free[0] === seat;
}

export function placementStands(
  plan: SeatingPlan,
  placement: Placement,
  from: SeatingChair | null,
): boolean {
  const guest = guestOf(plan, placement.guestId);
  if (guest == null || !sameChair(guest.seat, from)) return false;
  const answer = seatGuest(plan, placement);

  return answer.kind === 'done' || answer.kind === 'short';
}

function sameChair(a: SeatingChair | null, b: SeatingChair | null): boolean {
  return a?.id === b?.id && a?.seat === b?.seat;
}

export function swapGuests(plan: SeatingPlan, guestId: string, otherId: string): Answer {
  const guest = guestOf(plan, guestId);
  const other = guestOf(plan, otherId);
  if (guest == null || other == null) return { kind: 'gone' };
  if (other.seat == null) return { kind: 'taken', nowAt: guest.seat };
  const moves = [
    { guestId, from: guest.seat, to: other.seat },
    { guestId: otherId, from: other.seat, to: guest.seat },
  ];

  return done(withMoves(plan, moves), { moves });
}

export function unseatGuest(plan: SeatingPlan, guestId: string): Done {
  const moves = plan.guests
    .filter((guest) => guest.seat != null && guest.id === guestId)
    .map((guest) => ({ guestId: guest.id, from: guest.seat, to: null }));

  return done(withMoves(plan, moves), { moves });
}

export function undoMoves(plan: SeatingPlan, moves: readonly SeatingMove[]): Answer {
  const moving = new Set(moves.map((move) => move.guestId));
  const open = ({ id, seat }: SeatingChair) => {
    const place = placeAt(plan, id);

    return (
      place != null &&
      usableChairs(place).includes(seat) &&
      plan.guests.every(
        (guest) => moving.has(guest.id) || guest.seat?.id !== id || guest.seat.seat !== seat,
      )
    );
  };
  const stands = moves.every(({ guestId, from, to }) => {
    const guest = guestOf(plan, guestId);

    return guest != null && sameChair(guest.seat, to) && (from == null || open(from));
  });
  if (!stands) return { kind: 'stale' };
  const back = moves.map(({ guestId, from, to }) => ({ guestId, from: to, to: from }));

  return done(withMoves(plan, back), { moves: back });
}

export interface Desk {
  plan: SeatingPlan;
  made: number;
  kept: Readonly<Record<string, Omit<Done, 'plan'>>>;
}

export function deskOf(plan: SeatingPlan): Desk {
  return { plan, made: 0, kept: {} };
}

/** A save sent again under the same key answers as the first did and changes nothing more. `made` never goes back: a deleted table's id is not given out again. */
export function received(
  desk: Desk,
  key: string,
  act: (plan: SeatingPlan, newId: string) => Answer,
): { desk: Desk; answer: Answer } {
  const before = desk.kept[key];
  if (before != null) return { desk, answer: { ...before, plan: desk.plan } };
  const made = desk.made + 1;
  const answer = act(desk.plan, `new-${made}`);
  if (answer.kind !== 'done') return { desk, answer };
  const { plan, ...kept } = answer;

  return { desk: { plan, made, kept: { ...desk.kept, [key]: kept } }, answer };
}

export type SavedNeed = 'near_exit' | 'wheelchair_space';
export type SavedNeeds = Readonly<Record<string, readonly SavedNeed[]>>;

export interface Rights {
  manageSeating: boolean;
  manageGuests: boolean;
}

export interface AccessCue {
  guest: SeatingGuest;
  needs: readonly SavedNeed[];
}

export function accessCues(party: WaitingParty, needs: SavedNeeds, may: Rights): AccessCue[] {
  if (!may.manageSeating || !may.manageGuests) return [];

  return [party.lead, ...party.companions].flatMap((guest) => {
    const theirs = needs[guest.id] ?? [];

    return theirs.length === 0 ? [] : [{ guest, needs: theirs }];
  });
}

export const PRESETS = [
  { key: 'privateDining', widthCm: 600, lengthCm: 800 },
  { key: 'restaurant', widthCm: 1000, lengthCm: 1500 },
  { key: 'banquetHall', widthCm: 1800, lengthCm: 2400 },
] as const;

export type Preset = (typeof PRESETS)[number];

export interface RoomDraft {
  name: string;
  width: string;
  length: string;
}

export function withPreset(
  draft: RoomDraft,
  preset: Preset,
  written: (cm: number) => string,
): RoomDraft {
  return { ...draft, width: written(preset.widthCm), length: written(preset.lengthCm) };
}

export interface RoomRead {
  width: RoomSideReading;
  length: RoomSideReading;
  room: Pick<SeatingPlan, 'roomName' | 'widthCm' | 'lengthCm'> | null;
}

export function readRoom(draft: RoomDraft, system: MeasurementSystem, locale: string): RoomRead {
  const width = readRoomSide(draft.width, system, locale);
  const length = readRoomSide(draft.length, system, locale);
  const name = draft.name.trim();

  return {
    width,
    length,
    room:
      width.kind === 'cm' && length.kind === 'cm'
        ? { roomName: name === '' ? null : name, widthCm: width.cm, lengthCm: length.cm }
        : null,
  };
}

export function startedPlan(
  id: string,
  room: NonNullable<RoomRead['room']>,
  guests: readonly SeatingGuest[],
): SeatingPlan {
  return settled({
    ...room,
    id,
    version: 1,
    changedBy: null,
    sharing: { sharedAt: null, shareBy: null },
    sections: [],
    tables: [],
    rows: [],
    singleSeats: [],
    features: [],
    withoutSection: { tables: 0, rows: 0, singleSeats: 0, seats: 0 },
    guests: guests.map((guest) => ({ ...guest, seat: null })),
    proposal: null,
    counts: { sections: 0, tables: 0, rows: 0, singleSeats: 0, seatedGuests: 0 },
  });
}
