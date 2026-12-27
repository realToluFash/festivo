import type { SectionQueueRead } from './serviceQueue.ts';
import type { GuestRequestRead } from './serviceRequests.ts';
import type { ServicePhase } from './serviceFreshness.ts';
import type {
  HeldChoice,
  ItemMark,
  ItemState,
  NoOrderReason,
  OwedReason,
  PlateStage,
  SentBackReason,
} from './serviceStages.ts';
import type { TapRefusal } from './serviceTaps.ts';

/** A course's service read (sc-4005), as much of it as Floor reads. */
export interface ServicePlateRead {
  id: string;
  guestId: string;
  courseId: string;
  isOrder: boolean;
  stage: PlateStage;
  items: { key: string; name: string | null; state: ItemState }[];
  trayId: string | null;
  owedReason: OwedReason | null;
  /** When it came to be owed; Next offers the table with the oldest owed plate first (sc-1361). */
  owedAt?: string | null;
  toFollow?: string[];
  steps?: { stage: PlateStage; at: string; by: string | null }[];
  sentBack: { reason: SentBackReason; at: string; by: string | null }[];
}

export interface ServiceOrderRead extends ServicePlateRead {
  held: boolean;
  holding: string[];
  choice: HeldChoice | null;
  owed: ServicePlateRead[];
  /** The items run out on the order or owed, with nothing chosen instead yet (sc-59384). */
  waitingForChoice?: string[];
  /** What each item run out became for this guest: `with` null is without (sc-59384). */
  replacements?: {
    item: string;
    with: string | null;
    withName: string | null;
    at: string;
    by: string | null;
    /** The guest's own answer at their table (sc-59426). */
    byGuest?: boolean;
    /** The plates the choice changed: it can change while every one is at To serve. */
    plates?: string[];
  }[];
}

/** A guest asked at their table about an item run out (sc-59426): open while `ended` is null. */
export interface ServiceAskRead {
  guestId: string;
  at: string;
  by: string | null;
  endedAt: string | null;
  ended: 'answered' | 'leadChose' | 'available' | null;
  /** What Choose for {name} offers the guest (sc-59384): the items on their plates, the course's items their flags refuse, and whether without would empty their order. */
  has: string[];
  refused: Record<string, { why: 'allergen'; flag: string } | { why: 'notStated' }>;
  emptied: boolean;
}

/** A guest's flags as service reads them, on the floor, at the kitchen's stations and on Change a plate. */
export interface ServiceFlags {
  allergens: string[];
  allergenOther: string | null;
  diet: string[];
  dietOther: string | null;
}

export interface ServiceGuestRead {
  id: string;
  seat: number | string;
  name: string | null;
  flags: ServiceFlags;
  order: ServiceOrderRead | null;
  noOrder: NoOrderReason | null;
}

export interface ServiceTableRead {
  key: string;
  kind: 'table' | 'row' | 'block';
  /** Null on a block of single seats, which is named from its seats. */
  name: string | null;
  /** A block's seat names, in label order; empty on a table or a row. */
  seats: string[];
  section: { id: string; name: string } | null;
  people: { id: string; name: string; you?: boolean }[];
  firedAt: string | null;
  guests: ServiceGuestRead[];
  /** The plates a tray started here now would take, in order: owed plates oldest first, then this course's orders in seat order (sc-4005). */
  plates?: ServicePlateRead[];
}

export interface ServiceTrayMarkRead {
  plateId: string;
  item: string;
  mark: ItemMark | null;
}

/** A stop on the tray's route (sc-4005): the Pass first, then each station that dishes an item on it, in the walking order. */
export interface ServiceTrayStopRead {
  id: string;
  name: string;
  /** Who dishes there, for "{cook} dishes here" on Next (sc-1361). */
  cooks?: string[];
  marks: ServiceTrayMarkRead[];
}

export interface ServiceTrayRead {
  id: string;
  courseId: string;
  table: string;
  /** Null once who carried it is erased (sc-207713), as whoever paused it is. */
  waiter: { id: string; name: string } | null;
  plates: string[];
  done: boolean;
  stops?: ServiceTrayStopRead[];
  /** Paused by its waiter until Carry on (sc-1361). */
  paused?: { at: string; by: { id: string; name: string } | null } | null;
  /** Who gave it to its waiter with Give to… (sc-34107), while it is still theirs. */
  given?: { at: string; by: { id: string; name: string } | null } | null;
}

export interface ServiceCourseRead {
  phase?: ServicePhase;
  course: { id: string; name: string };
  items: {
    key: string;
    name: string | null;
    state: ItemState;
    readyIn: number | null;
    station?: { id: string; name: string } | null;
    /** While it is run out (sc-59384). */
    runOut?: { at: string; by: string | null } | null;
    /** The bulk choice that stands while it is run out: `with` null is without, unless `ask`, Ask each guest (sc-59426). */
    standing?: { with: string | null; ask?: boolean; at: string; by: string | null } | null;
    /** The plates of the course waiting for a choice on it. */
    waiting?: number;
    /** Its guests asked at their tables in its last run out, including once it is available again (sc-59426). */
    asks?: ServiceAskRead[];
    asking?: AskCount | null;
  }[];
  tables: ServiceTableRead[];
  trays: ServiceTrayRead[];
}

/** Each table's wait and Behind, each section's Behind, and the floor lead's alerts, as the API works them out (sc-4026). */
export interface RoomWaitsRead {
  tables: { key: string; wait: number | null; behind: boolean }[];
  /** Tables in no section are one section, with no id. */
  sections: { id: string | null; behind: boolean }[];
  /** The wait in minutes from which a table with nothing on its way is Behind. */
  behindAfter: number;
  /** Null without service.manage; newest first. */
  alerts: RoomAlertRead[] | null;
}

/** Guests asked at their tables about an item run out (sc-59426): those asked since it ran out, less those the floor lead then chose for, and those of them who answered. */
export interface AskCount {
  chosen: number;
  asked: number;
}

export type RoomAlertRead =
  | {
      kind: 'behind';
      id: string;
      table: string;
      /** Null for the tables in no section. */
      section: { id: string; name: string } | null;
      wait: number;
      since: string;
    }
  | { kind: 'request'; id: string; table: string; request: string; words: string; since: string }
  | {
      kind: 'allergy';
      id: string;
      table: string;
      plate: string;
      guest: { id: string; name: string | null; seat: string | null; flags: ServiceFlags };
      since: string;
    }
  | { kind: 'nobody'; id: string; section: { id: string; name: string }; since: string }
  | {
      kind: 'heldUp';
      id: string;
      item: { key: string; name: string | null };
      station: { id: string; name: string } | null;
      minutes: number | null;
      since: string;
    }
  | {
      kind: 'leftBehind';
      id: string;
      table: string;
      guest: { id: string; name: string | null; flags: ServiceFlags };
      since: string;
    }
  | { kind: 'stationNobody'; id: string; station: { id: string; name: string }; since: string }
  | {
      /** An item run out with guests waiting for a choice (sc-59384); its id changes each time somebody starts waiting whom no choice covers. */
      kind: 'runOut';
      id: string;
      item: { key: string; name: string | null };
      course: { id: string; name: string };
      station: { id: string; name: string } | null;
      waiting: number;
      /** While anyone waiting on it is asked at their table (sc-59426): those asked since it ran out, less those the lead chose for, and those of them who answered. */
      asking?: AskCount | null;
      since: string;
    }
  | {
      kind: 'paused';
      id: string;
      table: string;
      tray: string;
      waiter: { id: string; name: string } | null;
      pausedBy: { id: string; name: string } | null;
      since: string;
    };

export interface FloorRead {
  event: string;
  courses: ServiceCourseRead[];
  /** The tables while the menu has no course; empty once it has one, whose read carries them (sc-4026). */
  tables?: ServiceTableRead[];
  /** `asWell` marks a section the person helps on beside their own (sc-36034). */
  yours: { id: string; name: string; asWell?: boolean }[];
  floorLead: string | null;
  you?: string;
  /** The caller's name as the event's roster has it, so a person on no section still sees whose Next it is (sc-1361). */
  yourName?: string;
  /** Whether the caller is the floor lead, who owns the requests at a table nobody is on (sc-4023). */
  leadsFloor?: boolean;
  platesPerTrip?: number;
  /** Guest requests (sc-4023), oldest first. */
  requests?: GuestRequestRead[];
  manage: boolean;
  room?: RoomWaitsRead;
  /** Each section's queue (sc-36033), which orders Next. */
  queues?: SectionQueueRead[];
}

export interface FloorGuest extends ServiceGuestRead {
  owed: ServicePlateRead[];
}

export interface FloorTray {
  id: string;
  waiter: string | null;
  plates: number;
  stage: PlateStage | null;
  paused: boolean;
}

export const FLOOR_WORDS = [
  'behind',
  'toServe',
  'onATray',
  'waitingOnTheKitchen',
  'notHereYet',
  'notFiredYet',
  'served',
] as const;

export type FloorWord = (typeof FLOOR_WORDS)[number];

const ON_A_TRAY: readonly PlateStage[] = ['dishing', 'checked', 'onItsWay'];

export interface FloorTable {
  key: string;
  kind: ServiceTableRead['kind'];
  name: string | null;
  seats: string[];
  covers: number;
  section: { id: string; name: string } | null;
  people: { id: string; name: string; you?: boolean }[];
  word: FloorWord;
  /** Minutes the longest-waiting guest has waited, from the API; null while nothing waits. */
  wait: number | null;
  /** The latest course fired for the table, named only when it is not the room's. */
  earlierCourse: string | null;
  served: number;
  ordered: number;
  guests: FloorGuest[];
  /** Flagged guests with a plate not yet served, in any fired course, each once. */
  flagged: FloorGuest[];
  trays: FloorTray[];
  /** Null while the menu has no course. */
  courseId: string | null;
  mayWrite: boolean;
}

export type FloorGroup =
  | { kind: 'yours'; section: { id: string; name: string }; tables: FloorTable[] }
  | { kind: 'noSection'; lead: string | null }
  | { kind: 'other'; tables: FloorTable[] };

function plates(guest: ServiceGuestRead): ServicePlateRead[] {
  return guest.order == null ? [] : [guest.order, ...guest.order.owed];
}

/** An order sent back is owed as itself, not as a second plate, until it is served again (sc-4005). */
function owedBy({ order }: ServiceGuestRead): ServicePlateRead[] {
  if (order == null) return [];

  return order.owedReason != null && order.stage !== 'served' ? [order, ...order.owed] : order.owed;
}

export function owesSentBack(guest: FloorGuest): boolean {
  return guest.owed.some(
    (plate) =>
      plate.courseId === guest.order?.courseId &&
      plate.owedReason === 'sentBack' &&
      plate.stage !== 'served',
  );
}

/** A held guest's choice and an owed plate carry their own mark; a kept tap on any other order, as an undone send-back is, marks the order's stage (sc-4021). */
export function orderWaits(guest: FloorGuest, keptOn: ReadonlySet<string | undefined>): boolean {
  const order = guest.order;

  return (
    order != null &&
    !order.held &&
    !guest.owed.some((plate) => plate.id === order.id) &&
    keptOn.has(order.id)
  );
}

export function hasFlags(guest: ServiceGuestRead): boolean {
  const { allergens, allergenOther, diet, dietOther } = guest.flags;

  return allergens.length > 0 || diet.length > 0 || allergenOther != null || dietOther != null;
}

/** Behind comes from the API (sc-4026) and goes first; the rest rank what the table needs from the floor. */
export function floorWord(
  fired: readonly ServiceTableRead[],
  any: ServiceTableRead,
  behind = false,
): FloorWord {
  if (behind) return 'behind';
  const guests = fired.flatMap((table) => table.guests);
  const held = (guest: ServiceGuestRead) => guest.order?.held === true;

  if (guests.some((g) => !held(g) && plates(g).some((p) => p.stage === 'toServe')))
    return 'toServe';
  if (guests.some((g) => plates(g).some((p) => ON_A_TRAY.includes(p.stage)))) return 'onATray';
  if (guests.some(held)) return 'waitingOnTheKitchen';
  if (any.guests.every((g) => g.noOrder === 'notHereYet')) return 'notHereYet';
  if (fired.length === 0) return 'notFiredYet';
  return 'served';
}

const KIND_ORDER: Record<ServiceTableRead['kind'], number> = { table: 0, row: 1, block: 2 };

/** Tables by name with numbers compared by value, then rows, then blocks of single seats (sc-36033); never the order received. */
export function inFloorOrder<T extends Pick<ServiceTableRead, 'kind' | 'name' | 'seats'>>(
  tables: readonly T[],
  locale: string,
): T[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });

  const label = (one: T) => one.name ?? one.seats[0] ?? '';

  return [...tables].sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || collator.compare(label(a), label(b)),
  );
}

/** The room's current course: the latest in menu order fired at any table. */
export function roomCourse(floor: FloorRead): ServiceCourseRead | null {
  return (
    [...floor.courses].reverse().find((one) => one.tables.some((t) => t.firedAt != null)) ?? null
  );
}

export function mayWriteAt(floor: FloorRead, table: ServiceTableRead): boolean {
  return (
    floor.manage ||
    table.people.length === 0 ||
    floor.yours.some((one) => one.id === table.section?.id)
  );
}

/** An order of its course not yet on a tray: a later course's tray waits for it (sc-4009). */
function stillToServe(guest: ServiceGuestRead): boolean {
  return guest.order?.stage === 'toServe' && guest.order.owedReason == null;
}

export function floorTables(floor: FloorRead): FloorTable[] {
  const room = roomCourse(floor);
  const first = floor.courses[0];

  return (first?.tables ?? floor.tables ?? []).map((any) => {
    const reads = floor.courses.map((course) => ({
      course,
      table: course.tables.find((t) => t.key === any.key) ?? any,
    }));
    const fired = reads.filter(({ table }) => table.firedAt != null);
    const latest = fired.find(({ table }) => table.guests.some(stillToServe)) ??
      fired.at(-1) ??
      reads.find((r) => r.course === room) ?? { course: first, table: any };
    const ordered = latest.table.guests.filter((g) => g.order != null);
    const waits = floor.room?.tables.find((one) => one.key === any.key);
    const word = floorWord(
      fired.map(({ table }) => table),
      any,
      waits?.behind === true,
    );

    const theirs = fired.flatMap(({ table }) => table.guests);
    const guests = latest.table.guests.map((guest) => ({
      ...guest,
      owed: theirs.filter((g) => g.id === guest.id).flatMap(owedBy),
    }));
    const unserved = new Set(
      theirs.filter((g) => plates(g).some((p) => p.stage !== 'served')).map((g) => g.id),
    );
    const seated = reads.flatMap(({ course }) => course.tables.flatMap((t) => t.guests));
    const trays = new Map(
      reads.flatMap(({ course }) =>
        course.trays
          .filter((tray) => tray.table === any.key && !tray.done)
          .map((tray) => [tray.id, tray] as const),
      ),
    );

    return {
      key: any.key,
      kind: any.kind,
      name: any.name,
      seats: any.seats,
      covers: any.guests.length,
      section: any.section,
      people: any.people,
      word,
      wait: waits?.wait ?? null,
      earlierCourse:
        fired.length > 0 && room != null && latest.course?.course.id !== room.course.id
          ? (latest.course?.course.name ?? null)
          : null,
      served: ordered.filter((g) => g.order?.stage === 'served').length,
      // A table with no course fired counts its guests, so it reads "0 of 10 served", never "0 of 0" (Design).
      ordered: fired.length === 0 ? any.guests.length : ordered.length,
      guests,
      flagged: guests.filter((g) => hasFlags(g) && unserved.has(g.id)),
      trays: [...trays.values()].map((tray) => ({
        id: tray.id,
        waiter: tray.waiter?.name ?? null,
        plates: tray.plates.length,
        stage: seated.flatMap(plates).find((plate) => plate.trayId === tray.id)?.stage ?? null,
        paused: tray.paused != null,
      })),
      courseId: latest.course?.course.id ?? null,
      mayWrite: mayWriteAt(floor, any),
    };
  });
}

export function floorGroups(floor: FloorRead, locale: string): FloorGroup[] {
  const tables = inFloorOrder(floorTables(floor), locale);
  const yours = floor.yours.map((section) => ({
    kind: 'yours' as const,
    section,
    tables: tables.filter((t) => t.section?.id === section.id),
  }));
  const other = tables.filter((t) => !floor.yours.some((s) => s.id === t.section?.id));
  const head: FloorGroup[] =
    yours.length > 0 ? yours : floor.manage ? [] : [{ kind: 'noSection', lead: floor.floorLead }];

  return [...head, { kind: 'other', tables: other }];
}

export type FloorReversed =
  { kind: 'sendBack'; was: OwedReason | null } | { kind: 'choice'; was: HeldChoice | null };

/** The stage the step left its plate at, which its Undo sends as expected: a send-back moves it, a choice does not. */
export function stageLeftBy(
  plate: Pick<ServicePlateRead, 'stage'>,
  reverses: FloorReversed,
): PlateStage {
  return reverses.kind === 'sendBack' ? 'toServe' : plate.stage;
}

/** A step the server refused, or dropped behind one it refused, was never made, so it has nothing to undo. */
export function undoStanding<U extends { tapKey: string }>(
  undo: U | null,
  unsaved: ReadonlySet<string>,
): U | null {
  return undo != null && unsaved.has(undo.tapKey) ? null : undo;
}

export interface FloorKeptTap {
  key: string;
  kind: string;
  path: string;
  body: object;
  reverses?: FloorReversed;
  tappedAt: string;
}

function onPlate(
  floor: FloorRead,
  id: string,
  change: <T extends ServicePlateRead>(plate: T) => T,
): FloorRead {
  const changed = <T extends ServicePlateRead>(plate: T) =>
    plate.id === id ? change(plate) : plate;

  return {
    ...floor,
    courses: floor.courses.map((course) => ({
      ...course,
      tables: course.tables.map((table) => ({
        ...table,
        guests: table.guests.map((guest) =>
          guest.order == null
            ? guest
            : {
                ...guest,
                order: changed({ ...guest.order, owed: guest.order.owed.map(changed) }),
              },
        ),
      })),
    })),
  };
}

/** What the device holds with its kept choices, sent-back plates and Undos shown as made (sc-4028). */
export function withKeptTaps(floor: FloorRead, kept: readonly FloorKeptTap[]): FloorRead {
  const standing: FloorKeptTap[] = [];

  for (const tap of kept) {
    if (tap.kind !== 'undo') {
      standing.push(tap);
      continue;
    }

    const { subject } = tap.body as { subject: string };
    const at = standing.map((one) => one.path.split('/')[2]).lastIndexOf(subject);

    if (at >= 0) standing.splice(at, 1);
    else standing.push(tap);
  }

  return standing.reduce((read, tap) => {
    const id = tap.path.split('/')[2] ?? '';

    if (tap.kind === 'choice') {
      const { choice } = tap.body as { choice: HeldChoice };

      return onPlate(read, id, (plate) => ({ ...plate, choice }));
    }

    const { reverses } = tap;

    if (reverses != null) {
      const { subject } = tap.body as { subject: string };

      return onPlate(read, subject, (plate) =>
        reverses.kind === 'choice'
          ? { ...plate, choice: reverses.was }
          : {
              ...plate,
              stage: 'served',
              owedReason: reverses.was,
              sentBack: plate.sentBack.slice(0, -1),
            },
      );
    }

    const onTrayTap = withTrayTap(read, tap, id);
    if (onTrayTap != null) return onTrayTap;

    if (tap.kind !== 'sendBack') return read;
    const { reason } = tap.body as { reason: SentBackReason };

    return onPlate(read, id, (plate) => ({
      ...plate,
      stage: 'toServe',
      trayId: null,
      choice: null,
      owedReason: 'sentBack',
      sentBack: [...plate.sentBack, { reason, at: tap.tappedAt, by: null }],
    }));
  }, floor);
}

function onTray(
  floor: FloorRead,
  id: string,
  change: (tray: ServiceTrayRead) => ServiceTrayRead,
): FloorRead {
  return {
    ...floor,
    courses: floor.courses.map((course) => ({
      ...course,
      trays: course.trays.map((tray) => (tray.id === id ? change(tray) : tray)),
    })),
  };
}

function trayOf(floor: FloorRead, id: string): ServiceTrayRead | null {
  for (const course of floor.courses)
    for (const tray of course.trays) if (tray.id === id) return tray;

  return null;
}

function onTrayPlates(
  floor: FloorRead,
  trayId: string,
  change: (plate: ServicePlateRead, guest: ServiceGuestRead) => ServicePlateRead,
): FloorRead {
  const ids = new Set(trayOf(floor, trayId)?.plates ?? []);
  const changed = <T extends ServicePlateRead>(plate: T, guest: ServiceGuestRead): T =>
    ids.has(plate.id) ? ({ ...plate, ...change(plate, guest) } as T) : plate;

  return {
    ...floor,
    courses: floor.courses.map((course) => ({
      ...course,
      tables: course.tables.map((table) => ({
        ...table,
        guests: table.guests.map((guest) =>
          guest.order == null
            ? guest
            : {
                ...guest,
                order: changed(
                  { ...guest.order, owed: guest.order.owed.map((one) => changed(one, guest)) },
                  guest,
                ),
              },
        ),
      })),
    })),
  };
}

const TRAY_STEP_STAGE: Partial<Record<string, PlateStage>> = {
  check: 'checked',
  takeToTable: 'onItsWay',
};

/** A kept step on Next's tray shown as made (sc-1361): its marks, its plates' stages, a plate taken off, its pause, and the waiter's plates per trip. */
function withTrayTap(read: FloorRead, tap: FloorKeptTap, id: string): FloorRead | null {
  const plateId = tap.path.split('/')[4] ?? '';

  switch (tap.kind) {
    case 'mark': {
      const body = tap.body as { plateId: string; item: string; mark: ItemMark | null };

      return onTray(read, id, (tray) =>
        tray.stops == null
          ? tray
          : {
              ...tray,
              stops: tray.stops.map((stop) => ({
                ...stop,
                marks: stop.marks.map((one) =>
                  one.plateId === body.plateId && one.item === body.item
                    ? { ...one, mark: body.mark }
                    : one,
                ),
              })),
            },
      );
    }
    case 'check':
    case 'takeToTable': {
      const stage = TRAY_STEP_STAGE[tap.kind] ?? 'dishing';

      return onTrayPlates(read, id, (plate) => ({ ...plate, stage }));
    }
    case 'tick':
      return onPlate(read, plateId, (plate) => ({ ...plate, stage: 'served' }));
    case 'allServed':
      return onTrayPlates(read, id, (plate, guest) =>
        plate.stage === 'onItsWay' && !hasFlags(guest) ? { ...plate, stage: 'served' } : plate,
      );
    case 'takeOff':
      return onTray(
        onPlate(read, plateId, (plate) => ({ ...plate, stage: 'toServe', trayId: null })),
        id,
        (tray) => ({ ...tray, plates: tray.plates.filter((one) => one !== plateId) }),
      );
    case 'pauseTray':
      return onTray(read, id, (tray) => ({
        ...tray,
        paused: { at: tap.tappedAt, by: { id: read.you ?? '', name: tray.waiter?.name ?? '' } },
      }));
    case 'carryOn':
      return onTray(read, id, (tray) => ({ ...tray, paused: null }));
    case 'platesPerTrip':
      return { ...read, platesPerTrip: (tap.body as { plates: number }).plates };
    default:
      return null;
  }
}

function stageOf(floor: FloorRead, id: string): PlateStage | null {
  for (const course of floor.courses)
    for (const table of course.tables)
      for (const guest of table.guests)
        for (const plate of guest.order == null ? [] : [guest.order, ...guest.order.owed])
          if (plate.id === id) return plate.stage;

  return null;
}

/** Taps the server accepted, shown as made over a read that does not have them yet (sc-123009): one whose plates are no longer at the stages it expected is in the read already, or changed under it since, so the read stands. */
export function withAnsweredTaps(
  floor: FloorRead,
  answered: readonly (FloorKeptTap & { expected: { plates?: Record<string, PlateStage> } })[],
): FloorRead {
  return answered.reduce((read, tap) => {
    const unmoved = Object.entries(tap.expected.plates ?? {}).every(
      ([id, stage]) => stageOf(read, id) === stage,
    );

    return unmoved ? withKeptTaps(read, [tap]) : read;
  }, floor);
}

export function sectionsMoved(was: readonly string[], now: FloorRead['yours']): string[] | null {
  const same = was.length === now.length && now.every((one) => was.includes(one.id));

  return same ? null : now.map((one) => one.name);
}

export function withCourse(floor: FloorRead, read: ServiceCourseRead): FloorRead {
  return {
    ...floor,
    courses: floor.courses.map((one) => (one.course.id === read.course.id ? read : one)),
  };
}

/** The menu's names for what a Not sent line speaks of, so no line shows an item's key: null where the item has no name, as a chef's choice. */
export function notSentNames(
  refusal: TapRefusal,
  floor: FloorRead,
): { item: string | null; instead: string | null; guest: ServiceGuestRead | null } {
  const items = floor.courses.flatMap((one) => one.items);
  const nameOf = (key: string) => items.find((one) => one.key === key)?.name ?? null;
  const guests = [...(floor.tables ?? []), ...floor.courses.flatMap((one) => one.tables)].flatMap(
    (table) => table.guests,
  );

  return {
    item: 'item' in refusal ? nameOf(refusal.item) : null,
    instead:
      refusal.kind === 'replaced' && refusal.instead != null
        ? (refusal.instead.name ?? nameOf(refusal.instead.key))
        : null,
    guest: 'guestId' in refusal ? (guests.find((one) => one.id === refusal.guestId) ?? null) : null,
  };
}
