/** An event a departing member leads (sc-614), as MembersController::workList sends it: soonest first. */
export interface LedEvent {
  id: string;
  title: string;
}

export function asLedEvents(raw: unknown): LedEvent[] {
  const events = (raw as Record<string, unknown> | null)?.events;

  if (!Array.isArray(events)) {
    throw new Error(
      'The API answered a work list in a shape this client does not know. Check MembersController::workList in services/api.',
    );
  }

  return events.flatMap((event: unknown) => {
    const { id, title } = (event ?? {}) as Record<string, unknown>;

    return typeof id === 'string' && typeof title === 'string' ? [{ id, title }] : [];
  });
}

/** Someone Leave may hand the work to, as MembersController::ownWork sends them: an active member other than the leaver. */
export interface WorkTaker {
  id: string;
  userId: string;
  name: string;
}

export interface OwnWork {
  events: LedEvent[];
  takers: WorkTaker[];
}

export function asOwnWork(raw: unknown): OwnWork {
  const takers = (raw as Record<string, unknown> | null)?.takers;

  if (!Array.isArray(takers)) {
    throw new Error(
      'The API answered its own work list in a shape this client does not know. Check MembersController::ownWork in services/api.',
    );
  }

  return {
    events: asLedEvents(raw),
    takers: takers.flatMap((taker: unknown) => {
      const { id, userId, name } = (taker ?? {}) as Record<string, unknown>;

      return typeof id === 'string' && typeof userId === 'string' && typeof name === 'string'
        ? [{ id, userId, name }]
        : [];
    }),
  };
}
