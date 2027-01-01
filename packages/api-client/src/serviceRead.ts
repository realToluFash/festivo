import {
  type AskCount,
  ITEM_MARKS,
  ITEM_STATES,
  type ItemMark,
  type ItemState,
  PLATE_STAGES,
  type PlateStage,
  type ServiceFlags,
  SERVICE_PHASES,
  type ServicePhase,
} from '@soirely/domain';

export interface ServicePlateItem {
  key: string;
  /** Null on Chef's choice. */
  name: string | null;
  state: ItemState;
}

export interface ServicePlate {
  id: string;
  guestId: string;
  courseId: string;
  isOrder: boolean;
  stage: PlateStage;
  items: ServicePlateItem[];
  variant: string | null;
  toFollow: string[];
  trayId: string | null;
  owedReason: string | null;
  owedAt: string | null;
}

export interface ServiceGuest {
  id: string;
  seat: string;
  flags: ServiceFlags;
  order:
    | (ServicePlate & {
        owed: ServicePlate[];
        held: boolean;
        holding: string[];
        /** The items run out on their order or owed to them, with nothing chosen instead yet (sc-59384). */
        waitingForChoice: string[];
        replacements: ServiceReplacement[];
      })
    | null;
}

/** What a guest gets in place of an item run out (sc-59384); `with` null is without. */
export interface ServiceReplacement {
  item: string;
  with: string | null;
  withName: string | null;
  at: string;
  by: string | null;
  /** The guest's own answer, asked at their table (sc-59426), rather than a person's choice for them. */
  byGuest: boolean;
  /** The plates the choice changed. */
  plates: string[];
}

/** A guest asked at their table about an item run out (sc-59426): open while `ended` is null. */
export interface ServiceAsk {
  guestId: string;
  at: string;
  by: string | null;
  endedAt: string | null;
  ended: 'answered' | 'leadChose' | 'available' | null;
  has: string[];
  refused: Record<string, { why: 'allergen'; flag: string } | { why: 'notStated' }>;
  emptied: boolean;
}

/** An item's run out (sc-59384), with when it was marked available again once it was. */
export interface ServiceRunOut {
  at: string;
  by: string | null;
  availableAt: string | null;
  availableBy: string | null;
}

export interface ServiceTable {
  key: string;
  kind: string;
  /** Null for a block of single seats; its seats name it. */
  name: string | null;
  seats: string[];
  firedAt: string | null;
  guests: ServiceGuest[];
  plates: ServicePlate[];
}

export interface ServiceCourseItem {
  /** Null until it is first marked; what an undo names. */
  id: string | null;
  key: string;
  name: string | null;
  station: { id: string; name: string } | null;
  state: ItemState;
  readyIn: number | null;
  changedAt: string | null;
  changedBy: string | null;
  preparingSince: string | null;
  /** While it is run out (sc-59384). */
  runOut: ServiceRunOut | null;
  /** The bulk choice that stands while it is run out: `with` null is without, unless `ask`, Ask each guest (sc-59426). */
  standing: { with: string | null; ask: boolean; at: string; by: string | null } | null;
  /** The plates of the course waiting for a choice on it. */
  waiting: number;
  runOuts: ServiceRunOut[];
  /** Its guests asked at their tables in its last run out, including once it is available again (sc-59426). */
  asks: ServiceAsk[];
  asking: AskCount | null;
}

export interface ServiceTrayMark {
  plateId: string;
  item: string;
  mark: ItemMark | null;
  at: string | null;
}

export interface ServiceTray {
  id: string;
  courseId: string;
  table: string;
  /** Null once who carried it is erased (sc-207713), as whoever paused it is. */
  waiter: { id: string; name: string } | null;
  plates: string[];
  stops: { id: string; name: string; marks: ServiceTrayMark[] }[];
  steps: { step: string; at: string; by: string | null }[];
  /** Paused by its waiter or a lead until Carry on or Give to… (sc-1361, sc-34107). */
  paused?: { at: string; by: { id: string; name: string } | null } | null;
  done: boolean;
}

export interface ServiceRead {
  course: { id: string; name: string };
  items: ServiceCourseItem[];
  tables: ServiceTable[];
  trays: ServiceTray[];
  phase: ServicePhase | null;
}

export interface KitchenStationsRead {
  /** The event's name, since working the pass reads no event. */
  event: string;
  /** The reader's name, as the roster has it when they are on it. */
  you: string;
  stations: {
    id: string;
    name: string;
    /** `you` marks the reader's own entry, by the roster rather than by name. */
    people: { id: string; name: string; you: boolean }[];
  }[];
  /** The station the reader is on, by the roster; null on none. */
  yours: string | null;
  /** Every station the reader is on: their own, and one Team added As well (sc-36034). */
  allYours: string[];
  fired: { id: string; name: string; firedAt: string }[];
}

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === 'object' && value != null && !Array.isArray(value);

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [];

function oneOf<T extends string>(list: readonly T[], value: unknown): T | null {
  return (list as readonly unknown[]).includes(value) ? (value as T) : null;
}

function each<T>(value: unknown, parse: (raw: Raw) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const out: T[] = [];

  for (const one of value) {
    const parsed = isRecord(one) ? parse(one) : null;

    if (parsed == null) return null;
    out.push(parsed);
  }

  return out;
}

function asFlags(raw: unknown): ServiceFlags {
  const flags = isRecord(raw) ? raw : {};

  return {
    allergens: texts(flags.allergens),
    allergenOther: text(flags.allergenOther),
    diet: texts(flags.diet),
    dietOther: text(flags.dietOther),
  };
}

function asPlate(raw: Raw): ServicePlate | null {
  const id = text(raw.id);
  const guestId = text(raw.guestId);
  const courseId = text(raw.courseId);
  const stage = oneOf(PLATE_STAGES, raw.stage);
  const items = each(raw.items, (item): ServicePlateItem | null => {
    const key = text(item.key);
    const state = oneOf(ITEM_STATES, item.state);

    return key == null || state == null ? null : { key, name: text(item.name), state };
  });

  if (id == null || guestId == null || courseId == null || stage == null || items == null)
    return null;

  return {
    id,
    guestId,
    courseId,
    isOrder: raw.isOrder === true,
    stage,
    items,
    variant: text(raw.variant),
    toFollow: texts(raw.toFollow),
    trayId: text(raw.trayId),
    owedReason: text(raw.owedReason),
    owedAt: text(raw.owedAt),
  };
}

function asGuest(raw: Raw): ServiceGuest | null {
  const id = text(raw.id);
  const seat = text(raw.seat) ?? (number(raw.seat) == null ? null : String(raw.seat));

  if (id == null || seat == null) return null;
  let order: ServiceGuest['order'] = null;

  if (isRecord(raw.order)) {
    const plate = asPlate(raw.order);
    const owed = each(raw.order.owed ?? [], asPlate);

    if (plate == null || owed == null) return null;
    order = {
      ...plate,
      owed,
      held: raw.order.held === true,
      holding: texts(raw.order.holding),
      waitingForChoice: texts(raw.order.waitingForChoice),
      replacements: (Array.isArray(raw.order.replacements) ? raw.order.replacements : []).flatMap(
        (one): ServiceReplacement[] => {
          if (!isRecord(one)) return [];
          const item = text(one.item);
          const at = text(one.at);

          return item == null || at == null
            ? []
            : [
                {
                  item,
                  with: text(one.with),
                  withName: text(one.withName),
                  at,
                  by: text(one.by),
                  byGuest: one.byGuest === true,
                  plates: texts(one.plates),
                },
              ];
        },
      ),
    };
  }

  return { id, seat, flags: asFlags(raw.flags), order };
}

function asTable(raw: Raw): ServiceTable | null {
  const key = text(raw.key);
  const name = text(raw.name);
  const seats = texts(raw.seats);
  const guests = each(raw.guests, asGuest);
  const plates = each(raw.plates ?? [], asPlate);

  if (key == null || guests == null || plates == null) return null;

  return {
    key,
    kind: text(raw.kind) ?? 'table',
    name,
    seats,
    firedAt: text(raw.firedAt),
    guests,
    plates,
  };
}

function asItem(raw: Raw): ServiceCourseItem | null {
  const key = text(raw.key);
  const state = oneOf(ITEM_STATES, raw.state);

  if (key == null || state == null) return null;
  const station = isRecord(raw.station) ? raw.station : null;
  const stationId = text(station?.id);
  const stationName = text(station?.name);

  return {
    id: text(raw.id),
    key,
    name: text(raw.name),
    station: stationId == null || stationName == null ? null : { id: stationId, name: stationName },
    state,
    readyIn: number(raw.readyIn),
    changedAt: text(raw.changedAt),
    changedBy: text(raw.changedBy),
    preparingSince: text(raw.preparingSince),
    runOut: asRunOut(raw.runOut),
    standing: asStanding(raw.standing),
    waiting: number(raw.waiting) ?? 0,
    runOuts: (Array.isArray(raw.runOuts) ? raw.runOuts : []).flatMap((one): ServiceRunOut[] => {
      const runOut = asRunOut(one);

      return runOut == null ? [] : [runOut];
    }),
    asks: (Array.isArray(raw.asks) ? raw.asks : []).flatMap((one): ServiceAsk[] => {
      if (!isRecord(one)) return [];
      const guestId = text(one.guestId);
      const at = text(one.at);
      const ended = oneOf(ASK_ENDS, one.ended);

      return guestId == null || at == null
        ? []
        : [
            {
              guestId,
              at,
              by: text(one.by),
              endedAt: text(one.endedAt),
              ended,
              has: texts(one.has),
              refused: asRefused(one.refused),
              emptied: one.emptied === true,
            },
          ];
    }),
    asking: asAskCount(raw.asking),
  };
}

const ASK_ENDS = ['answered', 'leadChose', 'available'] as const;

function asRefused(raw: unknown): ServiceAsk['refused'] {
  if (!isRecord(raw)) return {};
  const refused: ServiceAsk['refused'] = {};

  for (const [key, one] of Object.entries(raw)) {
    if (!isRecord(one)) continue;
    const flag = text(one.flag);
    if (one.why === 'allergen' && flag != null) refused[key] = { why: 'allergen', flag };
    else if (one.why === 'notStated') refused[key] = { why: 'notStated' };
  }

  return refused;
}

function asAskCount(raw: unknown): AskCount | null {
  if (!isRecord(raw)) return null;
  const chosen = number(raw.chosen);
  const asked = number(raw.asked);

  return chosen == null || asked == null ? null : { chosen, asked };
}

function asRunOut(raw: unknown): ServiceRunOut | null {
  if (!isRecord(raw)) return null;
  const at = text(raw.at);
  const by = text(raw.by);

  return at == null
    ? null
    : { at, by, availableAt: text(raw.availableAt), availableBy: text(raw.availableBy) };
}

function asStanding(raw: unknown): ServiceCourseItem['standing'] {
  if (!isRecord(raw)) return null;
  const at = text(raw.at);
  const by = text(raw.by);

  return at == null ? null : { with: text(raw.with), ask: raw.ask === true, at, by };
}

function asTray(raw: Raw): ServiceTray | null {
  const id = text(raw.id);
  const courseId = text(raw.courseId);
  const table = text(raw.table);
  const waiter = isRecord(raw.waiter) ? raw.waiter : null;
  const waiterId = text(waiter?.id);
  const waiterName = text(waiter?.name);
  const stops = each(raw.stops, (stop) => {
    const stopId = text(stop.id);
    const stopName = text(stop.name);
    const marks = each(stop.marks, (mark): ServiceTrayMark | null => {
      const plateId = text(mark.plateId);
      const item = text(mark.item);

      return plateId == null || item == null
        ? null
        : { plateId, item, mark: oneOf(ITEM_MARKS, mark.mark), at: text(mark.at) };
    });

    return stopId == null || stopName == null || marks == null
      ? null
      : { id: stopId, name: stopName, marks };
  });
  const steps = each(raw.steps ?? [], (step) => {
    const name = text(step.step);
    const at = text(step.at);

    return name == null || at == null ? null : { step: name, at, by: text(step.by) };
  });
  const pause = isRecord(raw.paused) ? raw.paused : null;
  const pausedBy = isRecord(pause?.by) ? pause.by : null;
  const pausedAt = text(pause?.at);
  const pausedById = text(pausedBy?.id);
  const pausedByName = text(pausedBy?.name);

  if (
    id == null ||
    courseId == null ||
    table == null ||
    (waiter != null && (waiterId == null || waiterName == null)) ||
    stops == null ||
    steps == null
  )
    return null;

  return {
    id,
    courseId,
    table,
    waiter: waiterId == null || waiterName == null ? null : { id: waiterId, name: waiterName },
    plates: texts(raw.plates),
    stops,
    steps,
    paused:
      pausedAt == null
        ? null
        : {
            at: pausedAt,
            by:
              pausedById == null || pausedByName == null
                ? null
                : { id: pausedById, name: pausedByName },
          },
    done: raw.done === true,
  };
}

export function asServiceRead(raw: unknown): ServiceRead | null {
  if (!isRecord(raw) || !isRecord(raw.course)) return null;
  const id = text(raw.course.id);
  const name = text(raw.course.name);
  const items = each(raw.items, asItem);
  const tables = each(raw.tables, asTable);
  const trays = each(raw.trays, asTray);

  if (id == null || name == null || items == null || tables == null || trays == null) return null;

  return { course: { id, name }, items, tables, trays, phase: oneOf(SERVICE_PHASES, raw.phase) };
}

export function asKitchenStationsRead(raw: unknown): KitchenStationsRead | null {
  if (!isRecord(raw)) return null;
  const stations = each(raw.stations, (one) => {
    const id = text(one.id);
    const name = text(one.name);
    const people = each(one.people ?? [], (person) => {
      const personId = text(person.id);
      const personName = text(person.name);

      return personId == null || personName == null
        ? null
        : { id: personId, name: personName, you: person.you === true };
    });

    return id == null || name == null || people == null ? null : { id, name, people };
  });
  const fired = each(raw.fired, (one) => {
    const id = text(one.id);
    const name = text(one.name);
    const firedAt = text(one.firedAt);

    return id == null || name == null || firedAt == null ? null : { id, name, firedAt };
  });

  const event = text(raw.event);
  const you = text(raw.you);
  if (stations == null || fired == null || event == null || you == null) return null;

  const yours = text(raw.yours);
  const allYours = Array.isArray(raw.allYours)
    ? raw.allYours.filter((one): one is string => typeof one === 'string')
    : yours == null
      ? []
      : [yours];

  return { event, you, stations, yours, allYours, fired };
}
