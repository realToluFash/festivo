/** Cue links (sc-3896): one link for each owner name, and what each owner's page shows. */

/** `owner` is named as on their earliest item. `replacedAt` is when the owner's link was last replaced, RFC 3339 in the event zone's offset. */
export interface CueLink {
  owner: string;
  token: string;
  replacedAt: string | null;
}

export interface Cue {
  id: string;
  title: string;
  place: string | null;
  note: string | null;
  /** The expected start, rounded down to 5 minutes, RFC 3339 in the event zone's offset; before the night, the planned one. */
  startsAt: string;
}

/** Each kind carries only what its page shows; `at` is the server's clock when it answered, in the event zone's offset. */
export type CuePage =
  | { kind: 'gone'; at: string }
  | { kind: 'ended'; name: string; locale: string; at: string }
  | {
      kind: 'allDone';
      eventId: string;
      name: string;
      locale: string;
      at: string;
      organisation: string;
    }
  | {
      kind: 'cues';
      eventId: string;
      name: string;
      locale: string;
      at: string;
      role: string | null;
      place: string | null;
      left: number;
      on: Cue;
      later: Cue[];
    };

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value != null ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function asCueLinks(body: unknown): CueLink[] | null {
  const links = record(body)?.links;
  if (!Array.isArray(links)) return null;
  const read = links.map((one): CueLink | null => {
    const link = record(one);
    const owner = text(link?.owner);
    const token = text(link?.token);
    if (link == null || owner == null || token == null) return null;

    return { owner, token, replacedAt: text(link.replacedAt) };
  });

  return read.every((one) => one != null) ? (read as CueLink[]) : null;
}

function asCue(value: unknown): Cue | null {
  const one = record(value);
  const id = text(one?.id);
  const title = text(one?.title);
  const startsAt = text(one?.startsAt);
  if (one == null || id == null || title == null || startsAt == null) return null;

  return { id, title, place: text(one.place), note: text(one.note), startsAt };
}

export function asCuePage(body: unknown): CuePage | null {
  const page = record(body);
  const at = text(page?.at);
  if (page == null || at == null) return null;
  if (page.kind === 'gone') return { kind: 'gone', at };

  const name = text(page.name);
  const locale = text(page.locale);
  if (name == null || locale == null) return null;
  if (page.kind === 'ended') return { kind: 'ended', name, locale, at };

  const eventId = text(page.eventId);
  if (eventId == null) return null;
  if (page.kind === 'allDone') {
    const organisation = text(page.organisation);

    return organisation == null
      ? null
      : { kind: 'allDone', eventId, name, locale, at, organisation };
  }
  if (page.kind !== 'cues' || typeof page.left !== 'number' || !Array.isArray(page.later))
    return null;

  const on = asCue(page.on);
  const later = page.later.map(asCue);
  if (on == null || !later.every((one) => one != null)) return null;

  return {
    kind: 'cues',
    eventId,
    name,
    locale,
    at,
    role: text(page.role),
    place: text(page.place),
    left: page.left,
    on,
    later: later as Cue[],
  };
}
