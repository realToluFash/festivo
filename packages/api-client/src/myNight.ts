import { type ShiftClockCard, asShiftClockCard } from './shiftHours.ts';

/** One of the person's own shifts, as their link shows it (sc-112434): `cantMakeIt` once they said so, and `changeable` while Can't make it and I can make it after all are offered, before its start and never once the event is Finished. */
export interface OwnShift {
  id: string;
  job: string;
  startsAt: string;
  endsAt: string;
  cantMakeIt: boolean;
  changeable: boolean;
}

export function asOwnShift(raw: unknown): OwnShift | null {
  if (!isRecord(raw)) return null;
  const { id, job, startsAt, endsAt, cantMakeIt, changeable } = raw;

  return typeof id === 'string' &&
    typeof job === 'string' &&
    typeof startsAt === 'string' &&
    typeof endsAt === 'string' &&
    typeof cantMakeIt === 'boolean' &&
    typeof changeable === 'boolean'
    ? { id, job, startsAt, endsAt, cantMakeIt, changeable }
    : null;
}

/** Before a person's link opens (sc-112423): when it opens, and their own shifts still to start, soonest first, as the closed link page has them (sc-112434). Nothing else of the event. */
export interface ShiftsAhead {
  event: { id: string; name: string; timeZone: string };
  /** When Your night opens, in the event's offset. */
  from: string;
  organisation: string;
  longEvent: boolean;
  shifts: OwnShift[];
}

export function asShiftsAhead(raw: unknown): ShiftsAhead | null {
  if (!isRecord(raw) || !isRecord(raw.event)) return null;
  const { id, name, timeZone } = raw.event;
  const shifts = every(raw.shifts, asOwnShift);

  return typeof id === 'string' &&
    typeof name === 'string' &&
    typeof timeZone === 'string' &&
    typeof raw.from === 'string' &&
    typeof raw.organisation === 'string' &&
    typeof raw.longEvent === 'boolean' &&
    shifts != null
    ? {
        event: { id, name, timeZone },
        from: raw.from,
        organisation: raw.organisation,
        longEvent: raw.longEvent,
        shifts,
      }
    : null;
}

/** A person's own night (sc-3915): what their page shows, and nothing about anybody else beyond their lead. Times are in the event's offset. Past access (sc-234) it carries the event's name and the clock card alone: no station, shift, lead, timing or tables. */
export interface MyNight {
  /** Past the person's access, still clocked in: the page is the clock card alone, until `endsAt`. */
  pastAccess: boolean;
  /** Their shift's clock card (sc-234); null once it is gone. */
  clock: ShiftClockCard | null;
  event: { id: string; name: string; timeZone: string };
  /** The link's end, when the browser is signed out. */
  endsAt: string;
  station: string | null;
  job: string | null;
  shift: OwnShift | null;
  /** Each of their shifts after `shift`, soonest first. */
  later: OwnShift[];
  /** The event runs over more than seven days, so each weekday on a shift's line carries its date (sc-4333). */
  longEvent: boolean;
  /** Who runs the event, named on Can't make it's question (sc-112434). */
  organisation: string;
  /** Their station's lead, else the floor lead (`floor`); `phone` in E.164. */
  lead: { name: string; phone: string | null; floor: boolean } | null;
  timing: MyNightMoment[];
  doorsAt: string;
  /** Null with no section station; empty until doors open. */
  tables: MyNightTable[] | null;
  /** Their job's level opens check-in at the door (sc-28230). */
  checksIn: boolean;
  /** Their station is a kitchen station and their access opens it (sc-95382). */
  dishes: boolean;
  /** Their station is a section station and their access opens the floor (sc-98893). */
  floor: boolean;
  /** Their account may open Who's here (sc-3918): the floor lead, a station's lead, or staff.read. */
  whosHere: boolean;
  /** The house rules, shown as Before you start (sc-3917). */
  rules: string | null;
}

export interface MyNightMoment {
  at: string;
  title: string;
  for: 'staff' | 'guests';
}

export interface MyNightTable {
  name: string;
  guests: MyNightGuest[];
}

/** A name and dietary needs alone: never a contact detail. */
export interface MyNightGuest {
  name: string;
  allergens: string[];
  diets: string[];
  otherAllergy: string | null;
  otherDiet: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value);
}

const text = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

function every<T>(raw: unknown, read: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(raw)) return null;
  const rows = raw.map(read);

  return rows.every((row) => row != null) ? (rows as T[]) : null;
}

function asMoment(raw: unknown): MyNightMoment | null {
  if (!isRecord(raw)) return null;
  const { at, title, for: audience } = raw;

  return typeof at === 'string' &&
    typeof title === 'string' &&
    (audience === 'staff' || audience === 'guests')
    ? { at, title, for: audience }
    : null;
}

function asGuest(raw: unknown): MyNightGuest | null {
  if (!isRecord(raw)) return null;
  const { name, allergens, diets, otherAllergy, otherDiet } = raw;

  return typeof name === 'string' &&
    strings(allergens) &&
    strings(diets) &&
    text(otherAllergy) &&
    text(otherDiet)
    ? { name, allergens, diets, otherAllergy, otherDiet }
    : null;
}

function asTable(raw: unknown): MyNightTable | null {
  if (!isRecord(raw) || typeof raw.name !== 'string') return null;
  const guests = every(raw.guests, asGuest);

  return guests == null ? null : { name: raw.name, guests };
}

function asShift(raw: unknown): OwnShift | null | undefined {
  if (raw === null) return null;

  return asOwnShift(raw) ?? undefined;
}

function asLead(raw: unknown): MyNight['lead'] | undefined {
  if (raw === null) return null;
  if (!isRecord(raw)) return undefined;
  const { name, phone, floor } = raw;

  return typeof name === 'string' && text(phone) && typeof floor === 'boolean'
    ? { name, phone, floor }
    : undefined;
}

/** The night, or null when it is not one this client knows. */
export function asMyNight(raw: unknown): MyNight | null {
  if (!isRecord(raw) || !isRecord(raw.event)) return null;
  const { id, name, timeZone } = raw.event;
  const { endsAt, station, job, doorsAt } = raw;
  const shift = asShift(raw.shift);
  const later = every(raw.later, asOwnShift);
  const lead = asLead(raw.lead);
  const timing = every(raw.timing, asMoment);
  const tables = raw.tables === null ? null : every(raw.tables, asTable);
  const clock = raw.clock === null ? null : asShiftClockCard(raw.clock);

  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof timeZone !== 'string' ||
    typeof endsAt !== 'string' ||
    typeof doorsAt !== 'string' ||
    !text(station) ||
    !text(job) ||
    shift === undefined ||
    later == null ||
    lead === undefined ||
    timing == null ||
    (raw.tables !== null && tables == null) ||
    typeof raw.checksIn !== 'boolean' ||
    typeof raw.dishes !== 'boolean' ||
    typeof raw.floor !== 'boolean' ||
    typeof raw.whosHere !== 'boolean' ||
    !text(raw.rules) ||
    typeof raw.pastAccess !== 'boolean' ||
    typeof raw.longEvent !== 'boolean' ||
    typeof raw.organisation !== 'string' ||
    (raw.clock !== null && clock == null)
  )
    return null;

  return {
    pastAccess: raw.pastAccess,
    clock,
    event: { id, name, timeZone },
    endsAt,
    station,
    job,
    shift,
    later,
    longEvent: raw.longEvent,
    organisation: raw.organisation,
    lead,
    timing,
    doorsAt,
    tables,
    checksIn: raw.checksIn,
    dishes: raw.dishes,
    floor: raw.floor,
    whosHere: raw.whosHere,
    rules: raw.rules,
  };
}
