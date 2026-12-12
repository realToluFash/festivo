/** Someone with an event's seating plan open, as the hub lists them from their token (sc-4719): their name, never their email address. One person with two tabs open is two subscribers. */
export interface PlanSubscriber {
  subscriber: string;
  userId: string;
  name: string;
  editor: boolean;
  active: boolean;
}

/** What an editor has chosen on the plan: a table, row or seat, one of a table's chairs by its number, or nothing. */
export interface ColleagueChoice {
  userId: string;
  chosen: { kind: 'table' | 'row' | 'seat'; id: string; chair: number | null } | null;
  /** When the API first heard this choice, so one told again keeps its place; null for nothing chosen, or from an API that does not say. */
  since?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The hub's topic for who has `topic` open: the list of them, and each one arriving and leaving. */
export function subscribersTopic(topic: string): string {
  return `/.well-known/mercure/subscriptions/${encodeURIComponent(topic)}{/subscriber}`;
}

/** Where the hub lists everyone with `topic` open now. */
export function subscribersUrl(hub: string, topic: string): string {
  return `${hub.replace(/\/$/, '')}/subscriptions/${encodeURIComponent(topic)}`;
}

/** Null for anything but a subscription to `topic` whose token named a person, so the hub's other updates are dropped. */
export function asPlanSubscriber(raw: unknown, topic: string): PlanSubscriber | null {
  if (!isRecord(raw) || raw['type'] !== 'Subscription' || raw['topic'] !== topic) return null;
  const { subscriber, active, payload } = raw;
  if (typeof subscriber !== 'string' || typeof active !== 'boolean' || !isRecord(payload))
    return null;
  const { userId, name, editor } = payload;
  if (typeof userId !== 'string' || typeof name !== 'string' || typeof editor !== 'boolean')
    return null;

  return { subscriber, userId, name, editor, active };
}

/** Everyone the hub lists with `topic` open, from its subscriptions answer. */
export function asPlanSubscribers(raw: unknown, topic: string): PlanSubscriber[] {
  if (!isRecord(raw) || !Array.isArray(raw['subscriptions'])) return [];

  return raw['subscriptions'].flatMap((each: unknown) => {
    const read = asPlanSubscriber(each, topic);
    return read == null || !read.active ? [] : [read];
  });
}

/** Null for anything but an editor's choice as the API publishes it. */
export function asColleagueChoice(raw: unknown): ColleagueChoice | null {
  if (!isRecord(raw) || typeof raw['userId'] !== 'string' || !('chosen' in raw)) return null;
  const { userId, chosen } = raw;
  const since = typeof raw['since'] === 'string' ? raw['since'] : null;
  if (chosen === null) return { userId, chosen: null, since: null };
  if (!isRecord(chosen)) return null;
  const { kind, id, chair } = chosen;
  if (kind !== 'table' && kind !== 'row' && kind !== 'seat') return null;
  if (typeof id !== 'string') return null;

  return { userId, chosen: { kind, id, chair: typeof chair === 'number' ? chair : null }, since };
}

/** True for the room's numbers as the API publishes them on the seating topic (sc-103): a nudge for consumers of the numbers, not a plan, so the plan's readers ignore it. */
export function isSeatingNumbers(raw: unknown): boolean {
  return (
    isRecord(raw) &&
    isRecord(raw['people']) &&
    isRecord(raw['plan']) &&
    isRecord(raw['noSection']) &&
    Array.isArray(raw['sections']) &&
    !('measurementSystem' in raw)
  );
}

/** One breakdown of the room's numbers: tables, rows, single seats and what the seats are doing (sc-103). */
export interface SeatingBreakdown {
  tables: number;
  rows: number;
  singleSeats: number;
  seats: number;
  taken: number;
  heldForCompanion: number;
  unusable: number;
  free: number;
}

/** The room in numbers as the API gives them (sc-103): what the summary line reads, never counted again by the web. */
export interface SeatingNumbers {
  reason: string | null;
  plan: SeatingBreakdown;
  people: { coming: number; comingAndSeated: number; withoutSeat: number };
}

function count(raw: Record<string, unknown>, key: string): number | null {
  const value = raw[key];

  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** The room's numbers from the API's answer or its push on the seating topic, or null for anything else. */
export function asSeatingNumbers(raw: unknown): SeatingNumbers | null {
  if (!isSeatingNumbers(raw) || !isRecord(raw)) return null;
  const { plan, people, reason } = raw as {
    plan: Record<string, unknown>;
    people: Record<string, unknown>;
    reason?: unknown;
  };
  const [tables, rows, singleSeats, seats, taken, heldForCompanion, unusable, free] = [
    'tables',
    'rows',
    'singleSeats',
    'seats',
    'taken',
    'heldForCompanion',
    'unusable',
    'free',
  ].map((key) => count(plan, key));
  const [coming, comingAndSeated, withoutSeat] = ['coming', 'comingAndSeated', 'withoutSeat'].map(
    (key) => count(people, key),
  );

  if (
    tables == null ||
    rows == null ||
    singleSeats == null ||
    seats == null ||
    taken == null ||
    heldForCompanion == null ||
    unusable == null ||
    free == null ||
    coming == null ||
    comingAndSeated == null ||
    withoutSeat == null
  ) {
    return null;
  }

  return {
    reason: typeof reason === 'string' ? reason : null,
    plan: { tables, rows, singleSeats, seats, taken, heldForCompanion, unusable, free },
    people: { coming, comingAndSeated, withoutSeat },
  };
}

/** The userId of someone saying they still have the plan open, or null for anything else. */
export function asPlanBeat(raw: unknown): string | null {
  if (!isRecord(raw) || raw['here'] !== true || typeof raw['userId'] !== 'string') return null;

  return raw['userId'];
}
