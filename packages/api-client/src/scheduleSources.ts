import { EVENT_TYPES, type EventType } from '@soirely/domain';

/** An earlier event whose schedule another may start from (sc-206154). */
export interface ScheduleSource {
  id: string;
  name: string;
  type: EventType;
  startsOn: string;
  city: string | null;
  items: number;
}

export type ScheduleSourceGroupKind = 'same_type' | 'other_types' | 'events';

export interface ScheduleSourceGroup {
  kind: ScheduleSourceGroupKind;
  sources: ScheduleSource[];
}

/** `typed` is false for an event of type Other. */
export interface ScheduleSources {
  typed: boolean;
  groups: ScheduleSourceGroup[];
}

/** An item as it would come across, its start on the new event's clock. `leftOut` says why it cannot. */
export interface EarlierItem {
  id: string;
  title: string;
  startsAt: string;
  day: string;
  lengthMinutes: number | null;
  place: string | null;
  ownerRole: string | null;
  fixedTime: boolean;
  ranMinutes: number | null;
  leftOut: string | null;
}

/** `seal` goes back with the choice, so a preview that has since changed is refused. */
export interface EarlierSchedule {
  source: ScheduleSource;
  finished: boolean;
  seal: string;
  items: EarlierItem[];
}

export interface ChosenEarlierItem {
  id: string;
  asItRan: boolean;
}

const GROUPS: readonly ScheduleSourceGroupKind[] = ['same_type', 'other_types', 'events'];

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value != null ? (value as Record<string, unknown>) : {};

const textOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

const wholeOrNull = (value: unknown): value is number | null =>
  value === null || typeof value === 'number';

function every<T>(value: unknown, read: (raw: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const all = value.map(read);

  return all.some((one) => one == null) ? null : (all as T[]);
}

function asSource(value: unknown): ScheduleSource | null {
  const { id, name, type, startsOn, city, items } = record(value);
  const known = EVENT_TYPES.find((one) => one === type);
  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    known == null ||
    typeof startsOn !== 'string' ||
    !textOrNull(city) ||
    typeof items !== 'number'
  )
    return null;

  return { id, name, type: known, startsOn, city, items };
}

function asGroup(value: unknown): ScheduleSourceGroup | null {
  const kind = GROUPS.find((one) => one === record(value).kind);
  const sources = every(record(value).sources, asSource);

  return kind == null || sources == null ? null : { kind, sources };
}

export function asScheduleSources(value: unknown): ScheduleSources | null {
  const { typed, groups } = record(value);
  const read = every(groups, asGroup);

  return typeof typed !== 'boolean' || read == null ? null : { typed, groups: read };
}

function asEarlierItem(value: unknown): EarlierItem | null {
  const one = record(value);
  const { id, title, startsAt, day, lengthMinutes, place, ownerRole, fixedTime } = one;
  const { ranMinutes, leftOut } = one;
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    typeof startsAt !== 'string' ||
    typeof day !== 'string' ||
    !wholeOrNull(lengthMinutes) ||
    !textOrNull(place) ||
    !textOrNull(ownerRole) ||
    typeof fixedTime !== 'boolean' ||
    !wholeOrNull(ranMinutes) ||
    !textOrNull(leftOut)
  )
    return null;

  return {
    id,
    title,
    startsAt,
    day,
    lengthMinutes,
    place,
    ownerRole,
    fixedTime,
    ranMinutes,
    leftOut,
  };
}

export function asEarlierSchedule(value: unknown): EarlierSchedule | null {
  const { source, finished, seal, items } = record(value);
  const from = asSource(source);
  const read = every(items, asEarlierItem);

  return from == null || typeof finished !== 'boolean' || typeof seal !== 'string' || read == null
    ? null
    : { source: from, finished, seal, items: read };
}
