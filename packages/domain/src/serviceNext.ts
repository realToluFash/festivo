import {
  type FloorRead,
  type ServiceAskRead,
  type ServiceCourseRead,
  type ServiceGuestRead,
  type ServiceOrderRead,
  type ServicePlateRead,
  type ServiceTableRead,
  type ServiceTrayRead,
  hasFlags,
  inFloorOrder,
} from './serviceFloor.ts';
import { inQueueOrder, sectionQueue } from './serviceQueue.ts';
import type { GuestRequestRead } from './serviceRequests.ts';
import type { ItemMark } from './serviceStages.ts';

export const PLATES_PER_TRIP = { least: 1, most: 8, first: 3 } as const;

export interface NextPlate {
  plate: ServicePlateRead;
  guest: ServiceGuestRead;
  table: string;
  owed: boolean;
  course: string | null;
}

export interface NextItem {
  key: string;
  name: string | null;
  mark: ItemMark | null;
  toFollow: boolean;
  /** Run out with nothing chosen instead for this guest yet (sc-59384). */
  runOut: boolean;
  /** The run-out item this one took the place of, once the floor lead chose. */
  instead: string | null;
}

export interface NextStop {
  id: string;
  name: string;
  cooks: string[];
  rows: { plate: NextPlate; items: NextItem[] }[];
}

export interface NextTray {
  tray: ServiceTrayRead;
  table: ServiceTableRead;
  plates: NextPlate[];
  stops: NextStop[];
  /** On the route until the check passes, then Checked, then at the table once any plate is on its way. */
  stage: 'route' | 'checked' | 'atTable';
}

export interface NextOffer {
  table: ServiceTableRead;
  courseId: string;
  plates: NextPlate[];
}

export interface NextHeld {
  guest: ServiceGuestRead;
  table: ServiceTableRead;
  order: ServiceOrderRead;
  items: (string | null)[];
  readyIn: number | null;
  anyReady: boolean;
  since: string;
  /** The items run out with nothing chosen instead for them yet (sc-59384): held with no time. */
  runOut: (string | null)[];
  /** For each of `runOut`, whether the guest is asked about it at their table (sc-59426). */
  asked: boolean[];
}

/** One table's guests asked about one run-out item who are still to answer (sc-59426), in seat order. */
export interface NextAsk {
  table: ServiceTableRead;
  courseId: string;
  item: { key: string; name: string | null };
  since: string;
  guests: { guest: ServiceGuestRead; ask: ServiceAskRead }[];
}

export type NextOpen =
  | { kind: 'request'; request: GuestRequestRead; at: string }
  | { kind: 'ask'; ask: NextAsk; at: string };

/** A replacement that landed on a plate on the tray in hand once it was started (sc-59384): `with` null is without. */
export interface NextLanded {
  plateId: string;
  seat: number | string;
  item: string | null;
  with: string | null;
}

export interface NextView {
  onSection: boolean;
  tray: NextTray | null;
  /** A tray a lead gave them while another is in hand: next after it, ahead of owed plates (sc-34107). */
  given: NextTray | null;
  requests: GuestRequestRead[];
  asks: NextAsk[];
  open: NextOpen[];
  available: { courseId: string; key: string; name: string | null }[];
  offer: NextOffer | null;
  waiting: NextHeld[];
  landed: NextLanded[];
  platesPerTrip: number;
}

interface Placed {
  plate: ServicePlateRead;
  guest: ServiceGuestRead;
  table: string;
}

function platesOf(guest: ServiceGuestRead): ServicePlateRead[] {
  return guest.order == null ? [] : [guest.order, ...guest.order.owed];
}

function placed(read: FloorRead): Map<string, Placed> {
  const all = new Map<string, Placed>();

  for (const course of read.courses)
    for (const table of course.tables)
      for (const guest of table.guests)
        for (const plate of platesOf(guest)) all.set(plate.id, { plate, guest, table: table.key });

  return all;
}

function seatOrder(table: ServiceTableRead): (guestId: string) => number {
  return (guestId) => {
    const at = table.guests.findIndex((one) => one.id === guestId);

    return at < 0 ? Number.MAX_SAFE_INTEGER : at;
  };
}

function latestFired(read: FloorRead, key: string): ServiceCourseRead | null {
  return (
    [...read.courses]
      .reverse()
      .find((course) => course.tables.some((t) => t.key === key && t.firedAt != null)) ?? null
  );
}

function isOwed(plate: ServicePlateRead): boolean {
  return plate.owedReason != null;
}

function nextPlate(read: FloorRead, at: Placed): NextPlate {
  const latest = latestFired(read, at.table);
  const owed = isOwed(at.plate);
  const course = read.courses.find((one) => one.course.id === at.plate.courseId);

  return {
    plate: at.plate,
    guest: at.guest,
    table: at.table,
    owed,
    course:
      owed && course != null && latest != null && course.course.id !== latest.course.id
        ? course.course.name
        : null,
  };
}

export function myTables(read: FloorRead, locale: string): ServiceTableRead[] {
  const yours = new Set(read.yours.map((one) => one.id));

  return inFloorOrder(
    (read.courses[0]?.tables ?? []).filter(
      (table) => table.section != null && yours.has(table.section.id),
    ),
    locale,
  );
}

function tableIn(read: FloorRead, key: string): ServiceTableRead | null {
  return read.courses[0]?.tables.find((one) => one.key === key) ?? null;
}

function trays(read: FloorRead): ServiceTrayRead[] {
  const seen = new Map<string, ServiceTrayRead>();

  for (const course of read.courses) for (const tray of course.trays) seen.set(tray.id, tray);

  return [...seen.values()];
}

function yoursInHand(read: FloorRead): ServiceTrayRead[] {
  return trays(read).filter(
    (tray) =>
      tray.waiter != null && tray.waiter.id === read.you && !tray.done && tray.plates.length > 0,
  );
}

/** The tray the person started that isn't done (sc-4005): every plate on it Served or taken off. Their own comes before one a lead gave them (sc-34107). */
export function trayInHand(read: FloorRead): ServiceTrayRead | null {
  const yours = yoursInHand(read);

  return yours.find((tray) => tray.given == null) ?? yours[0] ?? null;
}

function stageOf(plates: readonly NextPlate[]): NextTray['stage'] {
  if (plates.some((one) => one.plate.stage === 'onItsWay' || one.plate.stage === 'served'))
    return 'atTable';
  if (plates.length > 0 && plates.every((one) => one.plate.stage === 'checked')) return 'checked';

  return 'route';
}

function stopsOf(read: FloorRead, tray: ServiceTrayRead, plates: readonly NextPlate[]): NextStop[] {
  const stops = tray.stops ?? [];
  const pass = stops[0]?.id ?? null;
  const items = new Map(
    read.courses.flatMap((course) =>
      course.items.map((item) => [`${course.course.id}|${item.key}`, item] as const),
    ),
  );
  const nameOf = (plate: ServicePlateRead, key: string) =>
    plate.items.find((item) => item.key === key)?.name ?? null;
  const runOut = (plate: ServicePlateRead, key: string) =>
    plate.items.find((item) => item.key === key)?.state === 'runOut';
  const instead = (one: NextPlate, key: string) => {
    const was = one.guest.order?.replacements?.find((r) => r.with === key)?.item;

    return was == null ? null : (items.get(`${one.plate.courseId}|${was}`)?.name ?? was);
  };

  return stops.map((stop) => ({
    id: stop.id,
    name: stop.name,
    cooks: stop.cooks ?? [],
    rows: plates.flatMap((one) => {
      const marked = stop.marks
        .filter((mark) => mark.plateId === one.plate.id)
        .map((mark) => ({
          key: mark.item,
          name: nameOf(one.plate, mark.item),
          mark: mark.mark,
          toFollow: false,
          runOut: runOut(one.plate, mark.item),
          instead: instead(one, mark.item),
        }));
      const following = (one.plate.toFollow ?? [])
        .filter(
          (key) => (items.get(`${one.plate.courseId}|${key}`)?.station?.id ?? pass) === stop.id,
        )
        .map((key) => ({
          key,
          name: nameOf(one.plate, key),
          mark: null,
          toFollow: true,
          runOut: runOut(one.plate, key),
          instead: instead(one, key),
        }));
      const here = [...marked, ...following];

      return here.length === 0 ? [] : [{ plate: one, items: here }];
    }),
  }));
}

function nextTrayOf(read: FloorRead, tray: ServiceTrayRead | null): NextTray | null {
  if (tray == null) return null;
  const table = tableIn(read, tray.table);
  if (table == null) return null;
  const all = placed(read);
  const order = seatOrder(table);
  const plates = tray.plates
    .flatMap((id) => {
      const at = all.get(id);

      return at == null ? [] : [nextPlate(read, at)];
    })
    .sort((a, b) => order(a.guest.id) - order(b.guest.id));

  return { tray, table, plates, stops: stopsOf(read, tray, plates), stage: stageOf(plates) };
}

/** Each item still to settle before the check passes: one neither On nor Not on with Bring after. */
export function unsettled(tray: NextTray): { plateId: string; item: string }[] {
  return tray.stops.flatMap((stop) =>
    stop.rows.flatMap(({ plate, items }) =>
      items
        .filter((item) => !item.toFollow && item.mark !== 'on' && item.mark !== 'bringAfter')
        .map((item) => ({ plateId: plate.plate.id, item: item.key })),
    ),
  );
}

/** Bring after is drawn only where another item on the plate is On (sc-1361), or for an item run out, may still go (sc-59384). */
export function canBringAfter(tray: NextTray, plateId: string, item: string): boolean {
  const items = tray.stops
    .flatMap((stop) => stop.rows)
    .filter((row) => row.plate.plate.id === plateId)
    .flatMap((row) => row.items);
  const runOut = items.some((one) => one.key === item && one.runOut);

  return items.some(
    (one) =>
      one.key !== item && !one.toFollow && (one.mark === 'on' || (runOut && one.mark == null)),
  );
}

function owns(read: FloorRead, request: GuestRequestRead): boolean {
  if (request.takenBy != null) return request.takenBy.you;

  return ownsTable(read, request.table);
}

/** Whose a table's work is (sc-4023): the people on its section, or the floor lead while nobody is on it. */
function ownsTable(read: FloorRead, key: string): boolean {
  const table = tableIn(read, key);
  if (table == null) return false;
  if (table.section != null && read.yours.some((one) => one.id === table.section?.id)) return true;

  return read.leadsFloor === true && table.people.length === 0;
}

function waitsOn(guest: ServiceGuestRead, item: string): boolean {
  return (guest.order?.waitingForChoice ?? []).includes(item);
}

export function askedAbout(
  course: ServiceCourseRead,
  guest: ServiceGuestRead,
  item: string,
): ServiceAskRead | null {
  const ask = course.items
    .find((one) => one.key === item)
    ?.asks?.find((one) => one.guestId === guest.id && one.ended == null);

  return ask != null && waitsOn(guest, item) ? ask : null;
}

export function ownAnswer(
  order: ServiceOrderRead | null,
  item: string,
): { with: string | null; plates: string[] } | null {
  const last = order?.replacements?.find((one) => one.item === item) ?? null;

  return last?.byGuest === true ? { with: last.with, plates: last.plates ?? [] } : null;
}

/** Whether what they answered has run out since and become something else: by item, as Bring after moves it to a plate the answer never named. */
function replacedSince(order: ServiceOrderRead | null, item: string): boolean {
  const all = order?.replacements ?? [];
  const own = all.find((one) => one.item === item);

  return own != null && all.some((one) => one.item === own.with && one.at > own.at);
}

/** As the API rules it: every plate the answer changed is still there, at To serve and on no tray. */
function canChange(order: ServiceOrderRead | null, changed: readonly string[]): boolean {
  const theirs = order == null ? [] : [order, ...order.owed];

  return (
    changed.length > 0 &&
    changed.every((id) =>
      theirs.some((one) => one.id === id && one.stage === 'toServe' && one.trayId == null),
    )
  );
}

export interface SeatAsk {
  /** The course it is about, which may not be the one Floor shows, and the guest as that course reads them. */
  course: ServiceCourseRead;
  guest: ServiceGuestRead;
  item: { key: string; name: string | null };
  ask: ServiceAskRead;
  answer: { with: string | null; changeable: boolean } | null;
}

/** What a guest is asked and what they answered, in every course: an owed item is asked about after a later course is fired. An answer in a course Floor doesn't show is listed only while it can change. */
export function seatAsks(
  read: FloorRead,
  table: { key: string; courseId: string | null },
  guestId: string,
): SeatAsk[] {
  return read.courses.flatMap((course) => {
    const guest = course.tables
      .find((one) => one.key === table.key)
      ?.guests.find((one) => one.id === guestId);
    if (guest == null) return [];

    return course.items.flatMap((item): SeatAsk[] => {
      const about = { course, guest, item: { key: item.key, name: item.name } };
      const open = askedAbout(course, guest, item.key);
      if (open != null) return [{ ...about, ask: open, answer: null }];

      const own = ownAnswer(guest.order, item.key);
      const ask = item.asks?.find((one) => one.guestId === guestId && one.ended === 'answered');
      if (own == null || ask == null || replacedSince(guest.order, item.key)) return [];
      const changeable = item.state === 'runOut' && canChange(guest.order, own.plates);
      if (course.course.id !== table.courseId && !changeable) return [];

      return [{ ...about, ask, answer: { with: own.with, changeable } }];
    });
  });
}

export interface AskChoice {
  /** Null is without. */
  with: string | null;
  name: string | null;
  /** Why it is a line and not a choice: `flag` is null when the guest's only allergy is in their own words. */
  refused: { flag: string | null; notStated: boolean } | null;
  /** The guest's answer that stands now, marked when it is changed. */
  now: boolean;
}

/** What the guest may have instead, as Choose for {name} offers it (sc-59384): the course's other items not run out and not on their plate, then without unless it would empty their order. */
export function askChoices({ course, guest, item, ask }: Omit<SeatAsk, 'answer'>): AskChoice[] {
  const now = ownAnswer(guest.order, item.key);
  const choices = course.items
    .filter(
      (one) =>
        one.key !== item.key &&
        one.state !== 'runOut' &&
        (!ask.has.includes(one.key) || one.key === now?.with),
    )
    .map((one): AskChoice => {
      const why = ask.refused[one.key];

      return {
        with: one.key,
        name: one.name,
        refused:
          why == null
            ? null
            : why.why === 'allergen'
              ? { flag: why.flag, notStated: false }
              : {
                  flag: guest.flags.allergens.find((code) => code !== 'other') ?? null,
                  notStated: true,
                },
        now: now != null && now.with === one.key,
      };
    });
  const withoutNow = now != null && now.with == null;

  return ask.emptied && !withoutNow
    ? choices
    : [...choices, { with: null, name: null, refused: null, now: withoutNow }];
}

/** The asks the person owns (sc-59426): one per table and run-out item, with its guests still to answer, oldest first. */
export function nextAsks(read: FloorRead): NextAsk[] {
  return read.courses
    .flatMap((course) =>
      course.items.flatMap((item) =>
        course.tables.flatMap((table): NextAsk[] => {
          if (!ownsTable(read, table.key)) return [];
          const guests = table.guests.flatMap((guest) => {
            const ask = askedAbout(course, guest, item.key);

            return ask == null ? [] : [{ guest, ask }];
          });
          if (guests.length === 0) return [];

          return [
            {
              table: tableIn(read, table.key) ?? table,
              courseId: course.course.id,
              item: { key: item.key, name: item.name },
              since: guests.map((one) => one.ask.at).sort()[0] ?? '',
              guests,
            },
          ];
        }),
      ),
    )
    .sort((a, b) => a.since.localeCompare(b.since));
}

export function availableAgain(read: FloorRead): NextView['available'] {
  return read.courses.flatMap((course) =>
    course.items
      .filter(
        (item) =>
          item.state !== 'runOut' &&
          (item.asks ?? []).some((ask) => {
            const table = course.tables.find((one) =>
              one.guests.some((guest) => guest.id === ask.guestId),
            );

            return ask.ended === 'available' && table != null && ownsTable(read, table.key);
          }),
      )
      .map((item) => ({ courseId: course.course.id, key: item.key, name: item.name })),
  );
}

export function openWork(
  requests: readonly GuestRequestRead[],
  asks: readonly NextAsk[],
): NextOpen[] {
  return [
    ...requests.map((request): NextOpen => ({ kind: 'request', request, at: request.openedAt })),
    ...asks.map((ask): NextOpen => ({ kind: 'ask', ask, at: ask.since })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

/** The open requests the person owns (sc-4023): nobody's yet at their sections, the floor lead's where nobody is on the section, and any they took; never a moment, and service.manage adds nothing. */
export function nextRequests(read: FloorRead): GuestRequestRead[] {
  return (read.requests ?? [])
    .filter((one) => one.closed == null && one.kind !== 'moment' && owns(read, one))
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}

function queueAt(
  read: FloorRead,
  key: string,
): { courseId: string; plates: ServicePlateRead[] } | null {
  const queues = read.courses.flatMap((course) => {
    const plates = course.tables.find((one) => one.key === key)?.plates ?? [];

    return plates.length === 0 ? [] : [{ courseId: course.course.id, plates }];
  });

  return queues.find((one) => one.plates.some((plate) => !isOwed(plate))) ?? queues[0] ?? null;
}

function oldestOwed(plates: readonly ServicePlateRead[]): string | null {
  return (
    plates
      .filter(isOwed)
      .map((one) => one.owedAt ?? '')
      .sort()[0] ?? null
  );
}

interface Waiting {
  table: ServiceTableRead;
  courseId: string;
  plates: ServicePlateRead[];
  owedSince: string | null;
  place: number;
  section: number;
}

/** Each of the person's sections' tables with plates waiting, at its place in the section's queue (sc-36033). */
function waitingTables(read: FloorRead, locale: string): Waiting[] {
  const tables = myTables(read, locale);
  const own = [...read.yours].sort((a, b) => Number(a.asWell === true) - Number(b.asWell === true));

  return own.flatMap((section, rank) =>
    inQueueOrder(
      tables.filter((table) => table.section?.id === section.id),
      sectionQueue(read, section.id),
    ).flatMap((table, place) => {
      const queue = queueAt(read, table.key);

      return queue == null
        ? []
        : [{ table, ...queue, owedSince: oldestOwed(queue.plates), place, section: rank }];
    }),
  );
}

/**
 * The next tray (sc-1361, sc-36033): the table with the oldest owed plate, across every section the person is on; else the table placed highest in its own section's queue, and on a tie their own section's. Up to plates per trip.
 */
export function nextOffer(read: FloorRead, locale: string, perTrip: number): NextOffer | null {
  const waiting = waitingTables(read, locale);
  const owing = waiting
    .filter((one) => one.owedSince != null)
    .sort((a, b) => (a.owedSince ?? '').localeCompare(b.owedSince ?? ''));
  const queued = [...waiting].sort((a, b) => a.place - b.place || a.section - b.section);
  const chosen = owing[0] ?? queued[0];
  if (chosen == null) return null;
  const all = placed(read);

  return {
    table: chosen.table,
    courseId: chosen.courseId,
    plates: chosen.plates.slice(0, perTrip).flatMap((plate) => {
      const at = all.get(plate.id);

      return at == null ? [] : [nextPlate(read, at)];
    }),
  };
}

export function heldGuests(read: FloorRead, tables: readonly ServiceTableRead[]): NextHeld[] {
  const keys = new Set(tables.map((one) => one.key));

  return read.courses
    .flatMap((course) =>
      course.tables
        .filter((table) => keys.has(table.key))
        .flatMap((table) =>
          table.guests.flatMap((guest): NextHeld[] => {
            const order = guest.order;
            if (order == null || !order.held || order.stage !== 'toServe') return [];
            const holding = course.items.filter((item) => order.holding.includes(item.key));
            const times = holding.flatMap((item) => (item.readyIn == null ? [] : [item.readyIn]));

            return [
              {
                guest,
                table: tableIn(read, table.key) ?? table,
                order,
                items: holding.map((item) => item.name),
                readyIn: times.length === 0 ? null : Math.max(...times),
                anyReady: order.holding.length < order.items.length,
                since: order.steps?.at(-1)?.at ?? table.firedAt ?? '',
                runOut: course.items
                  .filter((item) => (order.waitingForChoice ?? []).includes(item.key))
                  .map((item) => item.name),
                asked: course.items
                  .filter((item) => (order.waitingForChoice ?? []).includes(item.key))
                  .map((item) => askedAbout(course, guest, item.key) != null),
              },
            ];
          }),
        ),
    )
    .sort((a, b) => a.since.localeCompare(b.since));
}

/** Each replacement chosen for a plate on the tray once the plate was being dished, in seat order (sc-59384). */
export function landedOn(read: FloorRead, tray: NextTray | null): NextLanded[] {
  if (tray == null) return [];

  return tray.plates.flatMap((one) => {
    const started = one.plate.steps?.find((step) => step.stage === 'dishing')?.at ?? null;
    if (started == null) return [];
    const course = read.courses.find((c) => c.course.id === one.plate.courseId);
    const name = (key: string | null) =>
      key == null ? null : (course?.items.find((item) => item.key === key)?.name ?? key);

    return (one.guest.order?.replacements ?? [])
      .filter(
        (r) => r.at >= started && (r.with == null || one.plate.items.some((i) => i.key === r.with)),
      )
      .map((r) => ({
        plateId: one.plate.id,
        seat: one.guest.seat,
        item: name(r.item),
        with: r.withName ?? name(r.with),
      }));
  });
}

export function nextView(read: FloorRead, locale: string): NextView {
  const held = trayInHand(read);
  const tray = nextTrayOf(read, held);
  const given = yoursInHand(read).find((one) => one.id !== held?.id && one.given != null) ?? null;
  const perTrip = read.platesPerTrip ?? PLATES_PER_TRIP.first;
  const requests = nextRequests(read);
  const asks = nextAsks(read);

  return {
    onSection: read.yours.length > 0,
    tray,
    given: nextTrayOf(read, given),
    requests,
    asks,
    open: openWork(requests, asks),
    available: availableAgain(read),
    offer: tray == null ? nextOffer(read, locale, perTrip) : null,
    waiting: heldGuests(read, myTables(read, locale)),
    landed: landedOn(read, tray),
    platesPerTrip: perTrip,
  };
}

/** All served ticks every plate on its way but a flagged guest's, who is ticked by their own name. */
export function servedByAll(plates: readonly NextPlate[]): NextPlate[] {
  return plates.filter((one) => one.plate.stage === 'onItsWay' && !hasFlags(one.guest));
}
