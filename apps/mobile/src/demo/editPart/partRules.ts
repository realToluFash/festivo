import {
  ARRIVAL_NOTE_MAXIMUM,
  EVENT_NAME_MAXIMUM,
  type EventDraft,
  HOST_NAME_MAXIMUM,
  VENUE_ADDRESS_MAXIMUM,
  VENUE_NAME_MAXIMUM,
  eventProblems,
  formatWallClock,
  hostNameOf,
  hostProblems,
  keepsLastHost,
  resolvedInstant,
  skippedTime,
  startMoved,
  visibleLength,
} from '@soirely/domain';

import { savedNote, noteTooLong } from '../events/ArrivalNote.ts';
import { wallOf } from '../events/EventsModel.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import {
  type Host,
  type ListDraft,
  draftOf as listOf,
} from '../repeatingList/repeatingListRules.ts';

export const PARTS = ['name', 'type', 'dates', 'venue', 'hosts', 'currency'] as const;
export type Part = (typeof PARTS)[number];

/** One event as its forms hold it. Each form changes its own fields and leaves the others alone. */
export interface Draft extends EventDraft {
  zone: string;
  venue: string;
  address: string;
  note: string;
  hosts: ListDraft<Host>;
  currency: string;
}

export const listed = (names: readonly string[]): ListDraft<Host> =>
  listOf(names.map((name, at) => ({ key: at + 1, name })));

export function draftOf(event: SampleEvent): Draft {
  const start = wallOf(event.startsAt, event.timeZone);
  const end = wallOf(event.endsAt, event.timeZone);

  return {
    name: event.name,
    type: event.type,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    zone: event.timeZone,
    venue: event.venue?.name ?? '',
    address: event.venue?.address ?? '',
    note: event.arrivalNote ?? '',
    hosts: listed(event.hosts),
    currency: event.currency,
  };
}

const MOMENTS = ['startDate', 'startTime', 'endDate', 'endTime', 'zone'] as const;

/** What a part would save, so a space typed at the end of a name is no change. */
function heldBy(part: Part, draft: Draft): readonly string[] {
  switch (part) {
    case 'name':
      return [draft.name.trim()];
    case 'type':
      return [draft.type];
    case 'dates':
      return MOMENTS.map((key) => draft[key]);
    case 'venue':
      return [draft.venue.trim(), draft.address.trim(), draft.note.trim(), draft.zone];
    case 'hosts':
      return draft.hosts.items.map((one) => hostNameOf(one.name));
    case 'currency':
      return [draft.currency];
  }
}

export function differs(part: Part, draft: Draft, event: SampleEvent): boolean {
  const now = heldBy(part, draft);
  const was = heldBy(part, draftOf(event));

  return now.length !== was.length || now.some((one, at) => one !== was[at]);
}

const iso = (date: string, time: string, zone: string, was: string) => {
  const at = resolvedInstant(date, time, zone);

  return at == null ? was : new Date(at).toISOString();
};

/** The event once the part is saved. The two others that hold a time zone keep the clock readings its dates show. */
export function savedAs(part: Part, draft: Draft, event: SampleEvent): SampleEvent {
  switch (part) {
    case 'name':
      return { ...event, name: draft.name.trim() };
    case 'type':
      return { ...event, type: draft.type || event.type };
    case 'currency':
      return { ...event, currency: draft.currency };
    case 'hosts':
      return { ...event, hosts: draft.hosts.items.map((one) => hostNameOf(one.name)) };
    case 'dates':
      return { ...event, ...timesOf(draft, event) };
    case 'venue': {
      const name = draft.venue.trim();
      const address = draft.address.trim();
      const zoned = draft.zone === event.timeZone ? {} : timesOf(draft, event);

      return {
        ...event,
        ...zoned,
        arrivalNote: savedNote(draft.note),
        venue: name === '' && address === '' ? null : { name, address, place: name || address },
      };
    }
  }
}

function timesOf({ zone, ...draft }: Draft, event: SampleEvent) {
  return {
    timeZone: zone,
    startsAt: iso(draft.startDate, draft.startTime, zone, event.startsAt),
    endsAt: iso(draft.endDate, draft.endTime, zone, event.endsAt),
  };
}

export type Moment = 'starts' | 'ends';

const FIELDS = {
  starts: { date: 'startDate', time: 'startTime' },
  ends: { date: 'endDate', time: 'endTime' },
} as const;

export function wallAt(draft: Draft, moment: Moment): { date: string; time: string } {
  const { date, time } = FIELDS[moment];

  return { date: draft[date], time: draft[time] };
}

export interface Moved {
  draft: Draft;
  /** The reading a box took in place of an hour the clocks skip. */
  changed: Partial<Record<Moment, string>>;
}

/** Puts each reading the clocks skip in `draft.zone` at the one that will be saved. An hour that comes twice keeps its reading, and nothing is said. */
export function settledIn(draft: Draft, moments: readonly Moment[], locale: string): Moved {
  return moments.reduce<Moved>(
    (last, moment) => {
      const { date, time } = wallAt(last.draft, moment);
      const saved = skippedTime(date, time, last.draft.zone)?.savedAs;
      if (saved == null) return last;
      const clock = saved.slice(11, 16);

      return {
        draft: {
          ...last.draft,
          [FIELDS[moment].date]: saved.slice(0, 10),
          [FIELDS[moment].time]: clock,
        },
        changed: { ...last.changed, [moment]: formatWallClock(clock, locale) },
      };
    },
    { draft, changed: {} },
  );
}

/** An event that is saved has an end, so the end keeps its distance from every new start. Until one is chosen on a new event, its day follows the start's. */
export function startsAt(
  draft: Draft,
  next: { date: string; time: string },
  locale: string,
  endChosen = true,
): Moved {
  const start = settledIn(
    { ...draft, startDate: next.date, startTime: next.time },
    ['starts'],
    locale,
  );
  const { startDate, startTime } = start.draft;
  const moved = startMoved(draft, { startDate, startTime }, endChosen, draft.zone);

  return { ...start, draft: { ...start.draft, endDate: moved.endDate, endTime: moved.endTime } };
}

export type Field =
  | 'name'
  | 'type'
  | 'starts'
  | 'ends'
  | 'venue'
  | 'address'
  | 'note'
  | 'timeZone'
  | 'currency'
  | `host${number}`;

export interface Wrong {
  field: Field;
  key: string;
  values?: Record<string, unknown>;
}

/** What stops the part being saved, the first of them first. */
export function wrongsIn(part: Part, draft: Draft, event: SampleEvent): readonly Wrong[] {
  switch (part) {
    case 'name':
    case 'dates':
      return eventProblems(draft, draft.zone).flatMap(({ problem }): Wrong[] => {
        if (part === 'name' && problem === 'nameBlank')
          return [{ field: 'name', key: 'eventForm.nameBlank' }];
        if (part === 'name' && problem === 'nameTooLong')
          return [
            { field: 'name', key: 'eventForm.nameTooLong', values: { most: EVENT_NAME_MAXIMUM } },
          ];

        return part === 'dates' && problem === 'endBeforeStart'
          ? [{ field: 'ends', key: 'eventForm.endBeforeStart' }]
          : [];
      });
    case 'venue':
      return [
        ...(visibleLength(draft.venue.trim()) > VENUE_NAME_MAXIMUM
          ? [
              {
                field: 'venue' as const,
                key: 'eventForm.venueNameTooLong',
                values: { most: VENUE_NAME_MAXIMUM },
              },
            ]
          : []),
        ...(visibleLength(draft.address.trim()) > VENUE_ADDRESS_MAXIMUM
          ? [
              {
                field: 'address' as const,
                key: 'eventForm.venueAddressTooLong',
                values: { most: VENUE_ADDRESS_MAXIMUM },
              },
            ]
          : []),
        ...(noteTooLong(draft.note)
          ? [
              {
                field: 'note' as const,
                key: 'eventForm.arrivalNoteTooLong',
                values: { most: ARRIVAL_NOTE_MAXIMUM },
              },
            ]
          : []),
      ];
    case 'hosts':
      return hostsWrong(draft.hosts.items, event);
    default:
      return [];
  }
}

export function hostsWrong(
  rows: readonly Host[],
  event: Pick<SampleEvent, 'status' | 'hosts'>,
): Wrong[] {
  const stays = keepsLastHost(event, rows.length);

  return hostProblems(rows.map((one) => one.name)).flatMap((problem, at): Wrong[] => {
    const row = rows[at];
    if (problem == null || row == null) return [];
    const field = `host${row.key}` as const;
    if (problem.problem === 'hostBlank')
      return [{ field, key: stays ? 'eventHosts.lastHostRefused' : 'eventHosts.blank' }];
    if (problem.problem === 'hostTooLong')
      return [
        {
          field,
          key: 'eventHosts.tooLong',
          values: { most: HOST_NAME_MAXIMUM, length: problem.length },
        },
      ];

    return [{ field, key: 'eventHosts.duplicate', values: { name: problem.name } }];
  });
}
