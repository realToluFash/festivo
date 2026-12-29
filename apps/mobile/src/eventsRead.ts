import type { ListedEvent } from '@soirely/api-client';
import { keepsWhatLoaded } from '@soirely/domain';

export interface HomeLoad {
  unfinished: ListedEvent[];
  past: ListedEvent[];
  pastTotal: number;
  pastPages: number;
  at: Date;
}

interface EventsRead {
  key: number;
  load: HomeLoad | null;
}

type EventsLoad =
  { kind: 'loading' } | { kind: 'failed' } | ({ kind: 'loaded'; refreshing: boolean } & HomeLoad);

export const EVENTS_LOADING: EventsLoad = { kind: 'loading' };

let read: EventsRead = { key: 0, load: null };

export function eventsRead(): EventsRead {
  return read;
}

export function forgetEventsRead(): void {
  read = { key: read.key + 1, load: null };
}

export function initialEventsLoad(read: EventsRead): EventsLoad {
  return read.load == null ? EVENTS_LOADING : { ...read.load, kind: 'loaded', refreshing: false };
}

export function keepEventsLoad(read: EventsRead, load: HomeLoad): EventsLoad {
  read.load = load;
  return initialEventsLoad(read);
}

export function discardEventsLoadOnFailure(
  read: EventsRead,
  previous: HomeLoad | null,
  error: unknown,
): void {
  if (!keepsWhatLoaded(error) && read.load === previous) read.load = null;
}
