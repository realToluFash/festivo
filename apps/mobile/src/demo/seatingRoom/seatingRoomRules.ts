import {
  type MeasurementSystem,
  type RoomFeature,
  type SeatedGuest,
  type SeatingChair,
  type SeatingGuest,
  type SeatingMove,
  type SeatingPlan,
  type SeatingTable,
  type SeatingTableChanges,
  type SectionContents,
  TABLE_DEFAULTS,
  type TableShape,
} from '@soirely/api-client';
import {
  type FloorBox,
  type FloorItem,
  type RoomSideReading,
  type WaitingParty,
  boxOf,
  chairStateOf,
  floorItems,
  guestOf,
  isRoundShape,
  nameKey,
  peopleInParties,
  peopleInParty,
  pickedParty,
  readRoomSide,
  sharedCounts,
  shownParties,
  waitingParties,
} from '@soirely/domain';

import { type ListRow, withoutSeat } from '../../kit/seatingList.ts';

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
  | { kind: 'belowSeated'; seated: number; keep: number }
  | { kind: 'nameTaken' };

export type Answer = Done | Refusal;

function done(plan: SeatingPlan, more: Partial<Omit<Done, 'kind' | 'plan'>> = {}): Done {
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

function usableChairs(item: FloorItem): number[] {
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
  const waiting = withoutSeat(plan.guests);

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
  const waiting = shownParties(waitingParties(plan.guests), { unsure, search, groups: [] });

  return {
    seated: shownParties(named, { unsure: true, search, groups: [] }).map((one) => one.lead),
    waiting,
    waitingPeople: peopleInParties(waiting),
  };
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

/** Where a pick scrolls the List, or null to stay put. `picked` takes in the access notes; `seen` ends at the prompt's soft edge or the keyboard. */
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
  if (target == null) return null;
  const to = target.bottom - seen.bottom;
  if (to <= offset) return null;

  return Math.min(picked.top, target.top) >= to + seen.top ? to : null;
}

export interface Placement {
  guestId: string;
  placeId: string;
  chair: number | null;
  alone: boolean;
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

function firstRun(place: FloorItem, free: readonly number[], count: number): number[] {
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

function withMoves(plan: SeatingPlan, moves: readonly SeatingMove[]): SeatingPlan {
  const to = new Map(moves.map((move) => [move.guestId, move.to]));

  return settled({
    ...plan,
    guests: plan.guests.map((guest) =>
      to.has(guest.id) ? { ...guest, seat: to.get(guest.id) ?? null } : guest,
    ),
  });
}

/** As the API's GuestSeater::seat: a pick without a chair goes to the first run side by side, a chosen chair starts the order round the table. */
export function seatGuest(
  plan: SeatingPlan,
  { guestId, placeId, chair, alone }: Placement,
): Answer {
  const party = pickedParty(plan, guestId);
  const place = placeAt(plan, placeId);
  if (party == null || place == null) return { kind: 'gone' };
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

function unseated(plan: SeatingPlan, leaves: (guest: SeatingGuest) => boolean): Done {
  const moves = plan.guests
    .filter((guest) => guest.seat != null && leaves(guest))
    .map((guest) => ({ guestId: guest.id, from: guest.seat, to: null }));

  return done(withMoves(plan, moves), { moves });
}

export function unseatGuest(plan: SeatingPlan, guestId: string): Done {
  return unseated(plan, (guest) => guest.id === guestId);
}

export function clearSeats(plan: SeatingPlan, placeId: string): Done {
  return unseated(plan, (guest) => guest.seat?.id === placeId);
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

const STEP_CM = 10;
const ITEM_CLEAR_CM = 46;
const FEATURE_CLEAR_CM = 30;
const SEAT_NAME_CM = 160;
const CLEAR_REACH_RINGS = 21;
const COPY_OFFSET_CM = [60, 420] as const;
type Spot = readonly [number, number];

export function featureBox(feature: RoomFeature): FloorBox {
  const angle = (feature.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [a, b] = [feature.widthCm / 2, feature.lengthCm / 2];
  const oval = feature.shape === 'oval';
  const x = oval ? Math.hypot(a * cos, b * sin) : Math.abs(a * cos) + Math.abs(b * sin);
  const y = oval ? Math.hypot(a * sin, b * cos) : Math.abs(a * sin) + Math.abs(b * cos);

  return {
    x0: feature.xCm - x,
    y0: feature.yCm - y,
    x1: feature.xCm + x,
    y1: feature.yCm + y,
  };
}

function withNameRoom(item: FloorItem, box: FloorBox): FloorBox {
  return item.kind === 'seat' ? { ...box, x1: box.x1 + SEAT_NAME_CM } : box;
}

function placedAt(item: FloorItem, [xCm, yCm]: Spot): FloorItem {
  return { ...item, one: { ...item.one, xCm, yCm } } as FloorItem;
}

function near(box: FloorBox, other: FloorBox, clear: number): boolean {
  return (
    box.x0 < other.x1 + clear &&
    other.x0 < box.x1 + clear &&
    box.y0 < other.y1 + clear &&
    other.y0 < box.y1 + clear
  );
}

function shifted(box: FloorBox, x: number, y: number): FloorBox {
  return { x0: box.x0 + x, y0: box.y0 + y, x1: box.x1 + x, y1: box.y1 + y };
}

/** One ring of steps, nearest first; as near, below, then above, right and left. */
function ringOf(ring: number): Spot[] {
  const across = Array.from({ length: 2 * ring + 1 }, (_, index) => index - ring);
  const spots = across.flatMap((dx): Spot[] =>
    Math.abs(dx) === ring
      ? across.map((dy) => [dx, dy])
      : [
          [dx, -ring],
          [dx, ring],
        ],
  );
  const side = ([dx, dy]: Spot) => {
    if (Math.abs(dy) > Math.abs(dx)) return dy > 0 ? 0 : 1;

    return dx > 0 ? 2 : 3;
  };
  const rank = (spot: Spot) => (spot[0] ** 2 + spot[1] ** 2) * 4 + side(spot);

  return spots.sort((a, b) => rank(a) - rank(b));
}

/** The API's FloorGeometry::nearestFree: the nearest spot clear of everything, or one that only overlaps nothing when no clear one is close behind it; null when the room has neither. */
export function nearestFree(plan: SeatingPlan, item: FloorItem, from: Spot): Spot | null {
  const start = from.map((cm) => Math.round(cm / STEP_CM) * STEP_CM) as [number, number];
  const body = boxOf(placedAt(item, start));
  const placing = withNameRoom(item, body);
  const others = floorItems(plan).filter((other) => other.one.id !== item.one.id);
  const bodies = others.map(boxOf);
  const placings = others.map((other, index) => withNameRoom(other, bodies[index]!));
  const features = plan.features.map(featureBox);
  const last = Math.max(plan.widthCm, plan.lengthCm) / STEP_CM;
  let free: { spot: Spot; ring: number } | null = null;

  for (let ring = 0; ring <= last; ring += 1) {
    if (free != null && ring - free.ring > CLEAR_REACH_RINGS) return free.spot;
    for (const [i, j] of ringOf(ring)) {
      const [x, y] = [i * STEP_CM, j * STEP_CM];
      const box = shifted(body, x, y);
      if (!inRoom(box, plan)) continue;
      const wanted = shifted(placing, x, y);
      const spot: Spot = [start[0] + x, start[1] + y];
      const clear =
        !placings.some((other) => near(wanted, other, ITEM_CLEAR_CM)) &&
        !features.some((other) => near(wanted, other, FEATURE_CLEAR_CM));
      if (clear) return spot;
      if (free == null && ![...bodies, ...features].some((other) => near(box, other, 0)))
        free = { spot, ring };
    }
  }

  return free?.spot ?? null;
}

type Room = Pick<SeatingPlan, 'widthCm' | 'lengthCm'>;

function inRoom(box: FloorBox, { widthCm, lengthCm }: Room): boolean {
  return box.x0 >= -0.5 && box.y0 >= -0.5 && box.x1 <= widthCm + 0.5 && box.y1 <= lengthCm + 0.5;
}

function pulledIn(plan: SeatingPlan, item: FloorItem, [x, y]: Spot): Spot {
  const box = boxOf(placedAt(item, [x, y]));
  const [halfX, halfY] = [(box.x1 - box.x0) / 2, (box.y1 - box.y0) / 2];

  return [
    Math.round(Math.min(Math.max(x, halfX), plan.widthCm - halfX)),
    Math.round(Math.min(Math.max(y, halfY), plan.lengthCm - halfY)),
  ];
}

export interface Adding {
  id: string;
  named: (n: number) => string;
  mustFit: boolean;
}

function laid(
  plan: SeatingPlan,
  { id, named, mustFit }: Adding,
  like: Omit<SeatingTable, 'id' | 'name' | 'version' | 'changedBy' | 'seated'>,
): Answer {
  const names = new Set(plan.tables.map((table) => nameKey(table.name)));
  let n = 1;
  while (names.has(nameKey(named(n)))) n += 1;
  const table = { ...like, id, name: named(n), version: 1, changedBy: null, seated: [] };
  const item: FloorItem = { kind: 'table', one: table };
  const from: Spot = [like.xCm, like.yCm];
  const free = nearestFree(plan, item, from);
  if (free == null && mustFit) return { kind: 'noFit' };
  const [xCm, yCm] = free ?? pulledIn(plan, item, from);

  return done(settled({ ...plan, tables: [...plan.tables, { ...table, xCm, yCm }] }), {
    tableId: id,
    atCentre: xCm === from[0] && yCm === from[1],
  });
}

export function addTable(plan: SeatingPlan, shape: TableShape, adding: Adding): Answer {
  return laid(plan, adding, {
    ...TABLE_DEFAULTS[shape],
    shape,
    sectionId: null,
    endSeats: 0,
    rotation: 0,
    xCm: Math.floor(plan.widthCm / 2),
    yCm: Math.floor(plan.lengthCm / 2),
    unusableSeats: [],
    wheelchairSpaces: [],
  });
}

export function duplicateTable(plan: SeatingPlan, tableId: string, adding: Adding): Answer {
  const table = plan.tables.find((one) => one.id === tableId);
  if (table == null) return { kind: 'gone' };
  const { name: _name, seated: _seated, version: _version, changedBy: _by, ...like } = table;

  return laid(plan, adding, {
    ...like,
    xCm: table.xCm + COPY_OFFSET_CM[0],
    yCm: table.yCm + COPY_OFFSET_CM[1],
  });
}

export function deleteTable(plan: SeatingPlan, tableId: string): Answer {
  if (!plan.tables.some((table) => table.id === tableId)) return { kind: 'gone' };
  const cleared = clearSeats(plan, tableId);

  return done(
    settled({ ...cleared.plan, tables: plan.tables.filter((table) => table.id !== tableId) }),
    { moves: cleared.moves, tableId },
  );
}

/** As the API's changeTable: a new shape starts from its own size, ends and turn, and fewer seats move whoever sat past the last one. */
export function changeTable(
  plan: SeatingPlan,
  tableId: string,
  changes: SeatingTableChanges,
): Answer {
  const table = plan.tables.find((one) => one.id === tableId);
  if (table == null) return { kind: 'gone' };
  const { name } = changes;
  if (
    name != null &&
    plan.tables.some((one) => one.id !== tableId && nameKey(one.name) === nameKey(name))
  )
    return { kind: 'nameTaken' };

  const shape = changes.shape ?? table.shape;
  const fresh = shape !== table.shape;
  const base = fresh
    ? { ...TABLE_DEFAULTS[shape], endSeats: 0, rotation: 0 }
    : { widthCm: table.widthCm, lengthCm: table.lengthCm, rotation: table.rotation };
  const seats = changes.seats ?? table.seats;
  const widthCm = changes.widthCm ?? base.widthCm;
  const unusable = changes.unusableSeats ?? table.unusableSeats.filter((seat) => seat <= seats);
  const spaces =
    changes.wheelchairSpaces ??
    (shape === 'cocktail' ? [] : table.wheelchairSpaces).filter(
      (seat) => seat <= seats && !unusable.includes(seat),
    );
  const next: SeatingTable = {
    ...table,
    name: name?.trim() ?? table.name,
    sectionId: changes.sectionId === undefined ? table.sectionId : changes.sectionId,
    shape,
    seats,
    widthCm,
    lengthCm: isRoundShape(shape) ? widthCm : (changes.lengthCm ?? base.lengthCm),
    endSeats: changes.endSeats ?? (fresh ? 0 : Math.min(table.endSeats, seats)),
    rotation: changes.rotation ?? base.rotation,
    unusableSeats: [...unusable].sort((a, b) => a - b),
    wheelchairSpaces: [...spaces].sort((a, b) => a - b),
    version: table.version + 1,
  };
  const kept = keptSeats(plan, { kind: 'table', one: next });
  if (kept.kind !== 'kept') return kept;
  const changed = {
    ...plan,
    tables: plan.tables.map((one) => (one.id === tableId ? next : one)),
  };

  return done(withMoves(changed, kept.moves), { moves: kept.moves, tableId });
}

function keptSeats(
  plan: SeatingPlan,
  place: FloorItem & { kind: 'table' },
): { kind: 'kept'; moves: SeatingMove[] } | Refusal {
  const { id, seats, unusableSeats } = place.one;
  const there = plan.guests
    .flatMap((guest) => (guest.seat?.id === id ? [{ guest, chair: guest.seat }] : []))
    .sort((a, b) => a.chair.seat - b.chair.seat);
  const blocked = there.find(({ chair }) => unusableSeats.includes(chair.seat));
  if (blocked != null) return { kind: 'inUse', guestId: blocked.guest.id };
  const past = there.filter(({ chair }) => chair.seat > seats);
  if (past.length === 0) return { kind: 'kept', moves: [] };

  const usable = usableChairs(place);
  if (there.length > usable.length) {
    const keep = there.length + unusableSeats.length;

    return { kind: 'belowSeated', seated: there.length, keep };
  }
  const taken = new Set(there.map(({ chair }) => chair.seat));
  const free = usable.filter((seat) => !taken.has(seat));
  const chairs = firstRun(place, free, past.length);

  return {
    kind: 'kept',
    moves: past.map(({ guest, chair }, index) => ({
      guestId: guest.id,
      from: chair,
      to: { ...chair, seat: chairs[index]! },
    })),
  };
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

/** Only a wall that moves in can refuse: what already stood past it stays (sc-4000). */
export function resizeRoom(plan: SeatingPlan, room: NonNullable<RoomRead['room']>): Answer {
  const cut = (box: FloorBox) =>
    (room.widthCm < plan.widthCm && box.x1 > room.widthCm + 0.5) ||
    (room.lengthCm < plan.lengthCm && box.y1 > room.lengthCm + 0.5);
  const ids = [
    ...floorItems(plan).flatMap((item) => (cut(boxOf(item)) ? [item.one.id] : [])),
    ...plan.features.flatMap((feature) => (cut(featureBox(feature)) ? [feature.id] : [])),
  ];

  return ids.length > 0 ? { kind: 'outside', ids } : done({ ...plan, ...room });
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
