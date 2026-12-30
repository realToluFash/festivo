/** The crew link (sc-212706): one for the event, and what it shows. */

/** `replacedAt` is when the link was last replaced, RFC 3339 in the event zone's offset. */
export interface CrewLink {
  token: string;
  replacedAt: string | null;
}

export type CrewItemState = 'ahead' | 'now' | 'done' | 'skipped';

export interface CrewItem {
  id: string;
  title: string;
  place: string | null;
  role: string | null;
  lengthMinutes: number | null;
  /** RFC 3339 in the event zone's offset: the planned start before the event, then the expected one rounded down to 5 minutes. */
  startsAt: string;
  state: CrewItemState;
}

/** `day` is an event day, from 05:00 to 05:00 in the event's zone. */
export interface CrewDay {
  day: string;
  items: readonly CrewItem[];
}

/** `at` is the server's clock when it answered; `opensAt` is the day the page opens at, null for the top. */
export type CrewPage =
  | { kind: 'gone' }
  | {
      kind: 'order';
      eventId: string;
      locale: string;
      at: string;
      opensAt: string | null;
      days: readonly CrewDay[];
    };

const STATES: ReadonlySet<unknown> = new Set<CrewItemState>(['ahead', 'now', 'done', 'skipped']);

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value != null ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function asCrewLink(body: unknown): CrewLink | null {
  const link = record(body);
  const token = text(link?.token);

  return token == null ? null : { token, replacedAt: text(link?.replacedAt) };
}

function asCrewItem(value: unknown): CrewItem | null {
  const one = record(value);
  const id = text(one?.id);
  const title = text(one?.title);
  const startsAt = text(one?.startsAt);
  if (one == null || id == null || title == null || startsAt == null || !STATES.has(one.state))
    return null;

  return {
    id,
    title,
    place: text(one.place),
    role: text(one.role),
    lengthMinutes: typeof one.lengthMinutes === 'number' ? one.lengthMinutes : null,
    startsAt,
    state: one.state as CrewItemState,
  };
}

function asCrewDay(value: unknown): CrewDay | null {
  const one = record(value);
  const day = text(one?.day);
  if (day == null || !Array.isArray(one?.items)) return null;
  const items = one.items.map(asCrewItem);

  return items.every((item) => item != null) ? { day, items } : null;
}

export function asCrewPage(body: unknown): CrewPage | null {
  const page = record(body);
  if (page?.kind === 'gone') return { kind: 'gone' };

  const eventId = text(page?.eventId);
  const locale = text(page?.locale);
  const at = text(page?.at);
  if (page?.kind !== 'order' || eventId == null || locale == null || at == null) return null;
  if (!Array.isArray(page.days)) return null;
  const days = page.days.map(asCrewDay);

  return days.every((day) => day != null)
    ? { kind: 'order', eventId, locale, at, opensAt: text(page.opensAt), days }
    : null;
}
