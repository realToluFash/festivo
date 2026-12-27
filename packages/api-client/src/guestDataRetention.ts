/** Data and control › Delete guest data after an event, as the API answers it (sc-30194). */

/** `left`: the organisation had Enterprise, and its period and held events are kept as they were, read only (sc-581). */
export type GuestDataPlan = 'enterprise' | 'free' | 'left';

export const GUEST_DATA_PERIODS = [30, 90, 180, 365] as const;

export type GuestDataPeriod = (typeof GUEST_DATA_PERIODS)[number];

/** An event a run takes: when it was ended, or its scheduled end if nobody ended it. Each instant twice: as it is, and written in the reader's own zone by the API (sc-868). */
export interface RunEvent {
  id: string;
  name: string;
  endedAt: string;
  ended: string;
  /** What the run takes from it (sc-206777): its guests' details, who worked it, or both. */
  guests: boolean;
  staffing: boolean;
  /** Who did what during its service (sc-207713), staff data as well, and whether How service went has a report of it to download. */
  service: boolean;
  serviceReport: boolean;
  /** Who recorded its arrivals and added its walk-ins (sc-210692), staff data as well, which no export holds. */
  door: boolean;
}

export interface GuestDataRun {
  at: string;
  written: string;
  /** The run after it, 7 × 24 hours later: an event released now is named in this run's notice and erased in that one. */
  followingAt: string;
  following: string;
  events: RunEvent[];
}

export interface GuestDataHold {
  eventId: string;
  name: string;
  by: string;
  heldAt: string;
  held: string;
  reason: string;
}

export interface GuestDataRetentionPage {
  plan: GuestDataPlan;
  leftEnterpriseAt: string | null;
  leftEnterprise: string | null;
  /** The caller is an Owner, the only one who changes the period. */
  ownerChanges: boolean;
  /** Null is Off. */
  periodDays: GuestDataPeriod | null;
  nextRun: GuestDataRun | null;
  /** On Enterprise: the first run turning it on or changing the period now would make, with its events for each period. */
  firstRun: { at: string; written: string; events: Record<GuestDataPeriod, RunEvent[]> } | null;
  held: GuestDataHold[];
}

const PLANS: readonly GuestDataPlan[] = ['enterprise', 'free', 'left'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value);
}

const text = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

function asRunEvent(raw: unknown): RunEvent | null {
  if (
    !isRecord(raw) ||
    typeof raw.id !== 'string' ||
    typeof raw.name !== 'string' ||
    typeof raw.endedAt !== 'string' ||
    typeof raw.ended !== 'string' ||
    typeof raw.guests !== 'boolean' ||
    typeof raw.staffing !== 'boolean' ||
    typeof raw.service !== 'boolean' ||
    typeof raw.serviceReport !== 'boolean' ||
    typeof raw.door !== 'boolean'
  )
    return null;

  return {
    id: raw.id,
    name: raw.name,
    endedAt: raw.endedAt,
    ended: raw.ended,
    guests: raw.guests,
    staffing: raw.staffing,
    service: raw.service,
    serviceReport: raw.serviceReport,
    door: raw.door,
  };
}

function asRunEvents(raw: unknown): RunEvent[] | null {
  if (!Array.isArray(raw)) return null;
  const events = raw.map(asRunEvent);

  return events.some((one) => one == null) ? null : events.filter((one) => one != null);
}

function asRun(raw: unknown): GuestDataRun | null {
  if (
    !isRecord(raw) ||
    typeof raw.at !== 'string' ||
    typeof raw.written !== 'string' ||
    typeof raw.followingAt !== 'string' ||
    typeof raw.following !== 'string'
  )
    return null;
  const events = asRunEvents(raw.events);

  return events == null
    ? null
    : {
        at: raw.at,
        written: raw.written,
        followingAt: raw.followingAt,
        following: raw.following,
        events,
      };
}

function asFirstRun(raw: unknown): GuestDataRetentionPage['firstRun'] | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || typeof raw.at !== 'string' || typeof raw.written !== 'string')
    return undefined;
  if (!isRecord(raw.events)) return undefined;
  const byPeriod = raw.events;
  const events: Partial<Record<GuestDataPeriod, RunEvent[]>> = {};

  for (const period of GUEST_DATA_PERIODS) {
    const these = asRunEvents(byPeriod[String(period)]);

    if (these == null) return undefined;
    events[period] = these;
  }

  return {
    at: raw.at,
    written: raw.written,
    events: events as Record<GuestDataPeriod, RunEvent[]>,
  };
}

function asHold(raw: unknown): GuestDataHold | null {
  if (
    !isRecord(raw) ||
    typeof raw.eventId !== 'string' ||
    typeof raw.name !== 'string' ||
    typeof raw.by !== 'string' ||
    typeof raw.heldAt !== 'string' ||
    typeof raw.held !== 'string' ||
    typeof raw.reason !== 'string'
  )
    return null;

  return {
    eventId: raw.eventId,
    name: raw.name,
    by: raw.by,
    heldAt: raw.heldAt,
    held: raw.held,
    reason: raw.reason,
  };
}

export function asGuestDataRetentionPage(raw: unknown): GuestDataRetentionPage | null {
  if (!isRecord(raw) || !Array.isArray(raw.held)) return null;
  const plan = PLANS.find((one) => one === raw.plan);
  const periodDays =
    raw.periodDays === null ? null : GUEST_DATA_PERIODS.find((one) => one === raw.periodDays);
  const nextRun = raw.nextRun === null ? null : asRun(raw.nextRun);
  const firstRun = asFirstRun(raw.firstRun);
  const held = raw.held.map(asHold);

  if (
    plan == null ||
    periodDays === undefined ||
    (raw.nextRun !== null && nextRun == null) ||
    firstRun === undefined ||
    !text(raw.leftEnterpriseAt) ||
    !text(raw.leftEnterprise) ||
    held.some((one) => one == null)
  )
    return null;

  return {
    plan,
    leftEnterpriseAt: raw.leftEnterpriseAt,
    leftEnterprise: raw.leftEnterprise,
    ownerChanges: raw.ownerChanges === true,
    periodDays,
    nextRun,
    firstRun,
    held: held.filter((one) => one != null),
  };
}
