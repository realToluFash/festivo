export interface LastCount {
  eventId: string;
  count: number;
}

/** The newest count read for this event, kept while offline hides it; another event's is never carried over (sc-147479). */
export function lastCount(
  held: LastCount | null,
  eventId: string,
  read: number | null,
): LastCount | null {
  if (read != null)
    return held?.eventId === eventId && held.count === read ? held : { eventId, count: read };

  return held?.eventId === eventId ? held : null;
}
