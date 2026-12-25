import {
  ApiError,
  type KeptServiceTap,
  type KitchenStationsRead,
  type ServiceCourseItem,
  type ServicePlate,
  type ServiceRead,
  type ServiceTray,
} from '@soirely/api-client';
import {
  type ItemMark,
  type ItemState,
  type ServiceFlags,
  type ServicePhase,
  type TapExpected,
  type TapRefusal,
  UNDO_MINUTES,
  formatTimeOfDay,
  heldUpMinutes,
  listFormat,
  movedTo,
  refusalKey,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { blockName } from './blockName.ts';

export interface StationItemLine {
  courseId: string;
  course: string | null;
  key: string;
  /** Null on Chef's choice. */
  name: string | null;
  /** Plates still to get it here: not marked On at this stop, among orders at To serve or Dishing and owed plates. */
  toDish: number;
  waiting: number;
  item: ServiceCourseItem;
  heldUp: number | null;
  /** While it is run out: when it was marked (sc-59384). */
  runOut: { at: string } | null;
  /** Plates waiting for a choice on it while it is run out. */
  waitingForChoice: number;
}

export interface FacedItem {
  key: string;
  name: string | null;
  course: string | null;
  mark: ItemMark | null;
  preparing: boolean;
  runOut: boolean;
}

export interface FacedPlate {
  position: number;
  plateId: string;
  seat: string;
  variant: string | null;
  flags: ServiceFlags;
  flagged: boolean;
  /** At the Pass a flagged plate is marked as it is set out (sc-4012): a line, never a control. */
  markThis: boolean;
  items: FacedItem[];
}

/** A plate as its ticket prints it (sc-4018): every item on it in the menu's order, its course when it isn't the latest fired. */
export interface TicketPlate {
  plateId: string;
  seat: string;
  flags: ServiceFlags;
  items: { key: string; name: string | null; course: string | null }[];
  variant: string | null;
}

export interface StationTray {
  id: string;
  table: string;
  waiter: string;
  plates: number;
  flagged: number;
  needs: { key: string; name: string | null; course: string | null; count: number }[];
  startedAt: string;
  hereSince: string | null;
  /** Paused by its waiter or a lead: under Heading here even once here, or last at the Pass, so its disher doesn't wait for it (sc-34107). */
  paused: boolean;
  /** The station it heads to, named for a disher on two (sc-36034). */
  station?: string;
}

export interface StationView {
  fired: boolean;
  /** The Pass sees every tray as it starts, so it has no Heading here and marks flagged plates (sc-4012). */
  pass: boolean;
  latest: string | null;
  left: StationItemLine[];
  heading: StationTray[];
  /** `plates` is the tray's own order (sc-4005), never the facing order. */
  here: { tray: StationTray; faced: FacedPlate[]; plates: TicketPlate[] }[];
}

export const NO_FLAGS: ServiceFlags = {
  allergens: [],
  allergenOther: null,
  diet: [],
  dietOther: null,
};

export function isFlagged(flags: ServiceFlags): boolean {
  return (
    flags.allergens.length > 0 ||
    flags.diet.length > 0 ||
    (flags.allergenOther ?? '') !== '' ||
    (flags.dietOther ?? '') !== ''
  );
}

const time = (iso: string | null): number => (iso == null ? Number.NaN : Date.parse(iso));

function byPlaceHere(a: { tray: StationTray }, b: { tray: StationTray }): number {
  return (
    Number(a.tray.paused) - Number(b.tray.paused) || time(a.tray.hereSince) - time(b.tray.hereSince)
  );
}

/** The top tray is framed, the one to work first, while another is here and it isn't paused; it reads Arrived first only when no tray here came earlier, which a paused one under it can (sc-34107). */
export function topOfHere(here: StationView['here']): { framed: boolean; arrivedFirst: boolean } {
  const top = here[0];
  if (top == null || top.tray.paused || here.length < 2)
    return { framed: false, arrivedFirst: false };
  const since = time(top.tray.hereSince);
  return { framed: true, arrivedFirst: here.every((one) => time(one.tray.hereSince) >= since) };
}

function travelling(tray: ServiceTray): boolean {
  return !tray.done && !tray.steps.some((one) => one.step === 'takeToTable');
}

function startedAt(tray: ServiceTray): string {
  return tray.steps.find((one) => one.step === 'start')?.at ?? tray.steps[0]?.at ?? '';
}

/** When the tray became here, or null: at the first stop as it starts; elsewhere once every plate is marked at each stop before, or at the first mark made here. */
export function hereSince(tray: ServiceTray, station: string): string | null {
  const index = tray.stops.findIndex((stop) => stop.id === station);

  if (index < 0) return null;
  if (index === 0) return startedAt(tray);
  const here = tray.stops[index]!.marks.flatMap((one) =>
    one.mark == null || one.at == null ? [] : [time(one.at)],
  );
  const before = tray.stops.slice(0, index).flatMap((stop) => stop.marks);
  const allBefore = before.every((one) => one.mark != null);
  const doneBefore = allBefore
    ? Math.max(
        time(startedAt(tray)),
        ...before.map((one) => time(one.at)).filter((at) => !Number.isNaN(at)),
      )
    : Number.NaN;
  const firstHere = here.length > 0 ? Math.min(...here) : Number.NaN;
  const at = [doneBefore, firstHere].filter((one) => !Number.isNaN(one));

  return at.length === 0 ? null : new Date(Math.min(...at)).toISOString();
}

/** A tray is done at the Pass once each Pass item on it is marked, or, with none, once any plate is marked at a later stop (sc-4012). */
function doneAtPass(tray: ServiceTray): boolean {
  const [pass, ...later] = tray.stops;

  if (pass != null && pass.marks.length > 0) return pass.marks.every((one) => one.mark != null);

  return later.some((stop) => stop.marks.some((one) => one.mark != null));
}

interface Seen {
  plates: Map<string, ServicePlate>;
  seats: Map<string, { seat: string; flags: ServiceFlags }>;
  tables: Map<string, string | null>;
  blocks: Map<string, string[]>;
  courses: Map<string, string>;
  trays: Map<string, ServiceTray>;
}

function seen(reads: readonly ServiceRead[]): Seen {
  const out: Seen = {
    plates: new Map(),
    seats: new Map(),
    tables: new Map(),
    blocks: new Map(),
    courses: new Map(),
    trays: new Map(),
  };

  for (const read of reads) {
    out.courses.set(read.course.id, read.course.name);
    for (const table of read.tables) {
      out.tables.set(table.key, table.name);
      out.blocks.set(table.key, table.seats);
      for (const plate of table.plates) out.plates.set(plate.id, plate);
      for (const guest of table.guests) {
        out.seats.set(guest.id, { seat: guest.seat, flags: guest.flags });
        if (guest.order == null) continue;
        out.plates.set(guest.order.id, guest.order);
        for (const owed of guest.order.owed) out.plates.set(owed.id, owed);
      }
    }
    for (const tray of read.trays) {
      const had = out.trays.get(tray.id);
      out.trays.set(tray.id, had == null || had.courseId !== read.course.id ? tray : had);
    }
  }

  return out;
}

const onThePlate = (plate: ServicePlate) =>
  plate.items.filter((item) => !plate.toFollow.includes(item.key));

function markHere(
  trays: Map<string, ServiceTray>,
  plate: ServicePlate,
  station: string,
  key: string,
): ItemMark | null {
  const tray = plate.trayId == null ? null : trays.get(plate.trayId);
  const stop = tray?.stops.find((one) => one.id === station);

  return stop?.marks.find((one) => one.plateId === plate.id && one.item === key)?.mark ?? null;
}

function trayName(t: TFunction, key: string, all: Seen, unknown = key): string {
  const name = all.tables.get(key);
  if (name != null) return name;
  const seats = all.blocks.get(key) ?? [];

  return seats.length === 0 ? unknown : blockName(t, { name: null, seats });
}

/**
 * @param fired every fired course's read, in the menu's order; the last is the latest fired
 * @param passId the first stop of the station list, which is the Pass
 */
export function stationView(
  station: string,
  fired: readonly ServiceRead[],
  now: Date,
  t: TFunction,
  passId: string | null,
): StationView {
  const isPass = passId != null && station === passId;
  const latest = fired.at(-1) ?? null;

  if (latest == null) {
    return { fired: false, pass: isPass, latest: null, left: [], heading: [], here: [] };
  }
  const all = seen(fired);
  const courseLabel = (courseId: string) =>
    courseId === latest.course.id ? null : (all.courses.get(courseId) ?? null);
  const menuOrder = new Map(
    fired
      .flatMap((read) => read.items.map((item) => `${read.course.id}|${item.key}`))
      .map((id, index) => [id, index]),
  );
  const inMenu = (plate: ServicePlate, key: string) =>
    menuOrder.get(`${plate.courseId}|${key}`) ?? Number.MAX_SAFE_INTEGER;

  const left: StationItemLine[] = [];
  for (const read of [latest, ...fired.slice(0, -1)]) {
    const isLatest = read === latest;
    for (const item of read.items) {
      if (item.station?.id !== station) continue;
      let toDish = 0;
      let waiting = 0;
      for (const table of read.tables) {
        for (const guest of table.guests) {
          const order = guest.order;
          if (order == null) continue;
          if (order.held && order.holding.includes(item.key)) waiting += 1;
          for (const plate of [order, ...order.owed]) {
            if (plate.stage !== 'toServe' && plate.stage !== 'dishing') continue;
            if (!onThePlate(plate).some((one) => one.key === item.key)) continue;
            if (markHere(all.trays, plate, station, item.key) !== 'on') toDish += 1;
          }
        }
      }
      if (!isLatest && toDish === 0) continue;
      const out = item.state === 'runOut';
      left.push({
        courseId: read.course.id,
        course: isLatest ? null : read.course.name,
        key: item.key,
        name: item.name,
        toDish,
        waiting,
        item,
        heldUp: !out && waiting > 0 ? heldUpMinutes(item, now) : null,
        runOut: out ? { at: item.runOut?.at ?? item.changedAt ?? '' } : null,
        waitingForChoice: out ? item.waiting : 0,
      });
    }
  }

  const inState = (state: ItemState) =>
    new Set(
      fired.flatMap((read) =>
        read.items
          .filter((item) => item.state === state)
          .map((item) => `${read.course.id}|${item.key}`),
      ),
    );
  const preparing = inState('preparing');
  const runOut = inState('runOut');

  const heading: StationTray[] = [];
  const here: StationView['here'] = [];

  for (const tray of all.trays.values()) {
    if (!travelling(tray)) continue;
    const stop = tray.stops.find((one) => one.id === station);
    if (stop == null) continue;
    if (isPass) {
      if (tray.plates.length === 0 || doneAtPass(tray)) continue;
    } else {
      if (stop.marks.length === 0) continue;
      if (stop.marks.every((one) => one.mark != null)) continue;
    }

    const plates = tray.plates.flatMap((id) => {
      const plate = all.plates.get(id);
      return plate == null ? [] : [plate];
    });
    const flagsOf = (plate: ServicePlate) => all.seats.get(plate.guestId)?.flags ?? NO_FLAGS;
    const needs = new Map<string, StationTray['needs'][number]>();
    for (const mark of stop.marks) {
      if (mark.mark != null) continue;
      const plate = all.plates.get(mark.plateId);
      const named = plate?.items.find((one) => one.key === mark.item);
      const id = `${plate?.courseId ?? ''}|${mark.item}`;
      const had = needs.get(id);
      if (had != null) had.count += 1;
      else
        needs.set(id, {
          key: mark.item,
          name: named?.name ?? null,
          course: plate == null ? null : courseLabel(plate.courseId),
          count: 1,
        });
    }
    const since = hereSince(tray, station);
    const read: StationTray = {
      id: tray.id,
      table: trayName(t, tray.table, all),
      waiter: tray.waiter?.name ?? t('service.unnamed'),
      plates: plates.length,
      flagged: plates.filter((plate) => isFlagged(flagsOf(plate))).length,
      needs: [...needs.values()],
      startedAt: startedAt(tray),
      hereSince: since,
      paused: tray.paused != null,
    };

    if (since == null || (read.paused && !isPass)) {
      heading.push(read);
      continue;
    }

    const faced = [...plates].reverse().map((plate, index): FacedPlate => {
      const flags = flagsOf(plate);
      const mine = stop.marks.filter((one) => one.plateId === plate.id);
      return {
        position: index + 1,
        plateId: plate.id,
        seat: all.seats.get(plate.guestId)?.seat ?? '',
        variant: plate.variant,
        flags,
        flagged: isFlagged(flags),
        markThis: isPass && isFlagged(flags),
        items: mine.map((one) => ({
          key: one.item,
          name: plate.items.find((item) => item.key === one.item)?.name ?? null,
          course: courseLabel(plate.courseId),
          mark: one.mark,
          preparing: preparing.has(`${plate.courseId}|${one.item}`),
          runOut: runOut.has(`${plate.courseId}|${one.item}`),
        })),
      };
    });
    const printed = plates.map((plate): TicketPlate => {
      const items = onThePlate(plate)
        .sort((a, b) => inMenu(plate, a.key) - inMenu(plate, b.key))
        .map((item) => ({ key: item.key, name: item.name, course: courseLabel(plate.courseId) }));
      return {
        plateId: plate.id,
        seat: all.seats.get(plate.guestId)?.seat ?? '',
        flags: flagsOf(plate),
        items,
        variant:
          plate.variant == null || items.some((item) => item.name === plate.variant)
            ? null
            : plate.variant,
      };
    });
    here.push({ tray: read, faced, plates: printed });
  }

  heading.sort((a, b) => time(a.startedAt) - time(b.startedAt));
  here.sort(byPlaceHere);

  return { fired: true, pass: isPass, latest: latest.course.name, left, heading, here };
}

/** A disher on two stations (sc-36034) sees the trays heading to each, each naming its station. */
export function stationsView(
  stations: readonly { id: string; name: string }[],
  fired: readonly ServiceRead[],
  now: Date,
  t: TFunction,
  passId: string | null,
): StationView {
  const views = stations.map((one) => {
    const view = stationView(one.id, fired, now, t, passId);
    const named = (tray: StationTray): StationTray => ({ ...tray, station: one.name });

    return {
      ...view,
      heading: view.heading.map(named),
      here: view.here.map((here) => ({ ...here, tray: named(here.tray) })),
    };
  });
  const first = views[0] ?? stationView('', fired, now, t, passId);
  const time = (at: string | null) => (at == null ? 0 : new Date(at).getTime());

  return {
    fired: views.some((view) => view.fired),
    pass: views.every((view) => view.pass),
    latest: first.latest,
    left: views.flatMap((view) => view.left),
    heading: views
      .flatMap((view) => view.heading)
      .sort((a, b) => time(a.startedAt) - time(b.startedAt)),
    here: views.flatMap((view) => view.here).sort(byPlaceHere),
  };
}

/** The stations the screen shows together: both of a disher's two, or the one shown alone. */
export function shownStations(
  list: KitchenStationsRead,
  station: string,
): { id: string; name: string }[] {
  const ids = list.allYours.includes(station) ? list.allYours : [station];

  return ids.map((id) => ({ id, name: list.stations.find((one) => one.id === id)?.name ?? '' }));
}

export function shownStationNames(
  list: KitchenStationsRead,
  station: string,
  locale: string,
): string {
  return listFormat(locale, { type: 'conjunction' }).format(
    shownStations(list, station).map((one) => one.name),
  );
}

/** Where the lead's move takes this screen, and the names its line says (sc-36034); null while theirs are the same, so neither a pick nor a read that changes nothing moves it. */
export function stationsMoved(
  was: readonly string[],
  list: KitchenStationsRead,
): { opens: string; station: string; asWellAs: string | null } | null {
  const named = (ids: readonly string[]) =>
    ids.map((id) => ({ id, name: list.stations.find((one) => one.id === id)?.name ?? '' }));
  const added = movedTo(named(was), named(list.allYours));
  if (added != null)
    return {
      opens: added.asWellAs?.id ?? added.to.id,
      station: added.to.name,
      asWellAs: added.asWellAs?.name ?? null,
    };

  const [kept] = named(list.allYours);
  if (kept == null || was.every((id) => list.allYours.includes(id))) return null;

  return { opens: kept.id, station: kept.name, asWellAs: null };
}

/** Where a station's screen opens (sc-4015): the roster's station always; on none, the last one picked on this device for the event if it is still a kitchen station; else the list. */
export function openingStation(
  stations: KitchenStationsRead,
  picked: string | null,
): string | null {
  if (stations.yours != null && stations.stations.some((one) => one.id === stations.yours))
    return stations.yours;
  if (picked != null && stations.stations.some((one) => one.id === picked)) return picked;

  return null;
}

/** The last pick is the account's, on this device, for the event (sc-95382, Decided 26 Nov): another account signing in here has picked none. */
export const pickedKey = (accountId: string, eventId: string) =>
  `soirely.station.${accountId}.${eventId}`;

export interface PickStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export function rememberPick(
  store: PickStore,
  accountId: string,
  eventId: string,
  station: string,
): Promise<void> {
  return store.setItem(pickedKey(accountId, eventId), station);
}

export function readPick(
  store: PickStore,
  accountId: string,
  eventId: string,
): Promise<string | null> {
  return store.getItem(pickedKey(accountId, eventId)).catch(() => null);
}

/** A mark this device made, open to Undo: the tap it was kept as, and the item by its course and key, since an item has no id until its first mark reaches the server. */
export interface StationMark {
  courseId: string;
  key: string;
  was: ItemState;
  /** The state the mark left, which its undo expects to find. */
  to: ItemState;
  tapKey: string;
  /** By the corrected clock, as the window is measured. */
  at: number;
}

export function undoOpen(mark: StationMark, now: Date): boolean {
  const since = now.getTime() - mark.at;

  return since >= 0 && since < UNDO_MINUTES * 60_000;
}

/** When each mark's Undo closes, for the clock that redraws the station as it does. */
export function undoCloses(marks: Iterable<StationMark>): number[] {
  return Array.from(marks, (mark) => mark.at + UNDO_MINUTES * 60_000);
}

export type UndoPlan =
  | { kind: 'drop'; tapKey: string }
  | { kind: 'send'; subject: string; expected: TapExpected }
  | { kind: 'unknown' };

export function undoPlan(
  mark: StationMark,
  kept: readonly KeptServiceTap[],
  reads: readonly ServiceRead[],
): UndoPlan {
  if (kept.some((tap) => tap.key === mark.tapKey)) return { kind: 'drop', tapKey: mark.tapKey };
  const id = reads
    .find((read) => read.course.id === mark.courseId)
    ?.items.find((item) => item.key === mark.key)?.id;

  return id == null
    ? { kind: 'unknown' }
    : {
        kind: 'send',
        subject: id,
        expected: { item: mark.to, of: { courseId: mark.courseId, item: mark.key } },
      };
}

/** The marks left once their taps were refused as Not sent or dropped (`goneAfter`): a refused mark never landed, so it is neither shown as made nor open to Undo. A mark with no tap stays. */
export function withoutRefused<K, M extends { tapKey: string | null }>(
  marks: ReadonlyMap<K, M>,
  gone: ReadonlySet<string>,
): Map<K, M> {
  return new Map([...marks].filter(([, mark]) => mark.tapKey == null || !gone.has(mark.tapKey)));
}

/** The device's own marks still drawn over a read that just landed: each one whose tap is still kept, or was answered after that read started (sc-123009). A mark with no tap, or whose tap the read has, gives way to the read. */
export function marksStanding<K, M extends { tapKey: string | null }>(
  mine: ReadonlyMap<K, M>,
  standing: ReadonlySet<string>,
): Map<K, M> {
  return new Map([...mine].filter(([, mark]) => mark.tapKey != null && standing.has(mark.tapKey)));
}

/** What the undo line says was marked: the state the mark left, so a new time while Preparing reads Preparing. */
export function undoWords(mark: StationMark): 'station.undoPreparing' | 'station.undoReady' {
  return mark.to === 'preparing' ? 'station.undoPreparing' : 'station.undoReady';
}

export function stationTime(at: Date | number | string, locale: string): string {
  return new Date(at).toLocaleTimeString(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

/** The row's as of, in the Offline band's own form and, unless a zone is given, the device's zone (sc-97945). */
export function stationAsOf(at: Date | number | string, locale: string, timeZone?: string): string {
  return formatTimeOfDay(new Date(at), locale, timeZone);
}

/** The station names a plate by its seat, as its rows do; the table's own name where the seat is not read here, never its key. */
function refusedPlateName(
  t: TFunction,
  line: { guestId: string; table: string },
  all: Seen,
): string {
  const seat = all.seats.get(line.guestId)?.seat;
  if (seat != null) return t('station.seat', { seat });

  return trayName(t, line.table, all, '');
}

export function notSentLine(t: TFunction, line: TapRefusal, reads: readonly ServiceRead[]): string {
  const key = refusalKey(line);
  if (key == null) return line.kind === 'other' ? line.title : '';
  const item =
    line.kind === 'itemNow'
      ? (reads.flatMap((read) => read.items).find((one) => one.key === line.item)?.name ??
        t('station.chefsChoice'))
      : '';

  return t(key, {
    item,
    by: 'by' in line ? (line.by ?? '') : '',
    who: 'guestId' in line ? refusedPlateName(t, line, seen(reads)) : '',
    name: line.kind === 'trayNotYours' ? line.name : '',
    count: UNDO_MINUTES,
  });
}

/** Who marked an item run out first, and when, from the 409 `item_run_out` a second marking gets (sc-59384); null for any other failure. */
export function runOutTaken(error: unknown): { name: string; at: string } | null {
  if (!(error instanceof ApiError) || error.status !== 409 || !error.is('item_run_out'))
    return null;
  const runOut = (error.problem as { runOut?: unknown }).runOut;
  if (typeof runOut !== 'object' || runOut == null) return null;
  const { at, by } = runOut as { at?: unknown; by?: unknown };
  const name = typeof by === 'object' && by != null ? (by as { name?: unknown }).name : null;

  return typeof at === 'string' && typeof name === 'string' ? { name, at } : null;
}

/** The card a refused read shows: a 403 naming the floor sends a floor worker there, any other 403 is no access. */
export function refusedAccess(error: unknown): 'floor' | 'none' | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  return error.problem.worksAt === 'floor' ? 'floor' : 'none';
}

export type TopicMessage =
  { kind: 'heartbeat' } | { kind: 'phase'; phase: ServicePhase } | { kind: 'data' };

/** Anything on the service topic that is not a heartbeat or a phase, a station change among them, is data to re-read. */
export function topicMessage(data: string | null): TopicMessage {
  let message: unknown = null;
  try {
    message = data == null ? null : JSON.parse(data);
  } catch {
    message = null;
  }
  const type =
    typeof message === 'object' && message != null
      ? (message as { type?: unknown; phase?: unknown })
      : {};
  if (type.type === 'heartbeat') return { kind: 'heartbeat' };
  if (type.type === 'phase' && typeof type.phase === 'string') {
    return { kind: 'phase', phase: type.phase as ServicePhase };
  }
  return { kind: 'data' };
}
