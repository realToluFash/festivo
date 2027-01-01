import { wallDay, zonedAt } from '@soirely/domain';

import { type SampleEvent, sampleEvent } from '../events/EventsSample.ts';
import type { Run, StageState, Task } from '../overviewStages/overviewStagesRules.ts';
import {
  type GuestCounts,
  MANAGER,
  TOLD,
  type Told,
  VIEWER,
} from '../overviewStages/overviewStagesSample.ts';
import type { Seen } from '../overviewStages/overviewStagesVisit.ts';
import { WEDDING } from '../overviewStages/overviewWay.ts';
import type { DeadlineKind } from '../todayHome/todayHomeSample.ts';
import { type ReadKey, type Reads, keptAt, knownUntil, readOf } from './eventsHomeReads.ts';
import { type Can, type Listed, arrivedBy, runOf } from './eventsHomeRules.ts';
import { COVERS } from './eventsHomeSample.ts';

const { setup, planning, day, dayMeal, finished } = TOLD;
const MINUTE = 60_000;
const EVERYBODY_IN = Date.parse('2026-11-05T18:30:00Z');

/** What the page has as a row is pressed: its clock, its reads and what its reader may do. */
export interface AsListed {
  now: Date;
  reads: Reads;
  can: Can;
  resumeFails?: number;
}

function stageAt(phase: Listed['phase']): StageState {
  if (phase === 'draft') return 'setup';
  if (phase === 'happening_now') return 'day';

  return phase === 'finished' ? 'finished' : 'planning';
}

function bookingOf(event: Listed): SampleEvent {
  const { id, name, type, hosts, startsAt, endsAt, zone, venue, city, status, concludedAt } = event;
  const drawn = sampleEvent(id);
  const there = drawn != null && drawn.venue?.name === venue ? drawn : null;
  const place = [venue, city].filter((part) => part != null).join(', ');

  return {
    ...{ id, name, type, hosts, startsAt, endsAt, status, concludedAt },
    timeZone: zone,
    venue: there?.venue ?? (venue == null ? null : { name: venue, address: '', place }),
    arrivalNote: there?.arrivalNote ?? null,
    currency: 'GBP',
    photo: there?.photo ?? false,
  };
}

/** The planned wedding's guests as its Overview has them, but for the companions who wait on one: a row's count of who has not replied has them in it, and the reminder it leads to goes to guests alone. */
const PLANNED: GuestCounts = {
  ...planning.guests,
  ...{ companions: 2, held: 2, heldNoReply: 0, notComing: 13 },
};

/** A list says who is coming and who still owes an answer. Everybody else but the planned wedding's has said they are not coming. */
function guestsOf({ id, people }: Listed): GuestCounts {
  const { invited, coming, waiting } = people ?? { invited: 0, coming: 0, waiting: 0 };
  const planned = [PLANNED.invited, PLANNED.coming, PLANNED.noReply].join();
  if (id === WEDDING && planned === [invited, coming, waiting].join()) return PLANNED;

  return {
    ...{ ...setup.guests, companions: 0, list: invited, invited, coming, noReply: waiting },
    notComing: invited - coming - waiting,
  };
}

/** What is drawn of the wedding that no list says: its team, its tables and its money. */
function drawnOf({ id, phase, zone, startsAt }: Listed, now: Date): Partial<Told> {
  if (id !== WEDDING) return {};
  if (phase === 'finished') return { unseated: finished.unseated };
  if (phase !== 'happening_now') {
    const { unseated, seatingDemo, budget, waiting } = planning;

    return { unseated, seatingDemo, budget, waiting };
  }
  if (wallDay(now, zone) !== wallDay(startsAt, zone)) return { unseated: 0 };
  const { staff, unseated } = now.getTime() < EVERYBODY_IN ? day : dayMeal;

  return {
    unseated,
    service: day.service,
    staff: staff.map((one) => ({
      ...one,
      here: one.here && Date.parse(one.starts) <= now.getTime(),
    })),
  };
}

const TASKS: Partial<Record<DeadlineKind, Task['key']>> = {
  finalNumbers: 'finalNumbers',
  shareTables: 'tables',
};

function datesOf({ due, zone }: Listed): Pick<Told, 'replyBy' | 'picksClose' | 'tasks'> {
  const dayOf = (kind: DeadlineKind) => {
    const at = due.find((one) => one.kind === kind)?.at;

    return at == null ? null : wallDay(at, zone);
  };

  return {
    replyBy: dayOf('repliesClose'),
    picksClose: dayOf('picksClose'),
    tasks: due.flatMap(({ kind, at }) => {
      const task = planning.tasks.find(({ key }) => key === TASKS[kind]);

      return task == null ? [] : [{ ...task, due: wallDay(at, zone) }];
    }),
  };
}

function runAt(event: Listed, known: number | null, { now }: AsListed): Run | null {
  const run = runOf(event, known, now);
  if (run == null) return null;

  return {
    now: run.now?.item.title ?? null,
    ends: run.now == null || run.now.over > 0 ? null : run.now.until,
    next: run.next?.item.title ?? null,
    nextAt: run.next?.expected ?? null,
    behind: run.figure.kind === 'behind' ? run.figure.minutes : 0,
  };
}

function asOfWords(at: number, now: Date, zone: string): string {
  const read = zonedAt(new Date(at), zone).slice(0, 'YYYY-MM-DDTHH:MM'.length);

  return wallDay(new Date(at), zone) === wallDay(now, zone)
    ? read.slice('YYYY-MM-DDT'.length)
    : read;
}

/** One event of the list as its own pages have it, at the minute the list stands at. Offline they have only what the list still holds of it; with a connection they read it afresh, whatever the list holds. */
export function seenOf(event: Listed, at: AsListed): Seen & { first: Told } {
  const { now, reads, can, resumeFails } = at;
  const minute = Math.floor(now.getTime() / MINUTE) * MINUTE;
  const state = stageAt(event.phase);
  const offline = keptAt(reads.list) != null;
  const [people, runs]: [ReadKey, ReadKey] = [`people.${event.id}`, `runs.${event.id}`];
  const under = state === 'day';
  const known = (key: ReadKey) => (offline && under ? knownUntil(readOf(reads, key), now) : minute);
  const liveBy = (peopleKnown: number | null, runKnown: number | null) => ({
    arrived: peopleKnown == null ? null : state === 'planning' ? 0 : arrivedBy(event, peopleKnown),
    run: runAt(event, runKnown, at),
  });
  const behind = under && [people, runs].some((key) => readOf(reads, key).kind !== 'fresh');
  const own = (under ? [people, runs] : []).flatMap((key) => keptAt(readOf(reads, key)) ?? []);
  const oldest = own.length > 0 ? Math.min(...own) : keptAt(reads.list);
  const cover = COVERS[event.colours[0]];
  const first: Told = {
    ...setup,
    ...drawnOf(event, now),
    ...datesOf(event),
    ...liveBy(known(people), known(runs)),
    ...(cover != null && { cover }),
    event: bookingOf(event),
    now: new Date(minute).toISOString(),
    reader: can.edit ? { ...MANAGER, creates: can.create } : VIEWER,
    guests: guestsOf(event),
    offlineAsOf: oldest == null || !offline ? null : asOfWords(oldest, now, event.zone),
  };

  return {
    ...{ state, told: first, first, bar: null, allOpen: false },
    ...(resumeFails != null && event.phase === 'paused' && { resumeFails }),
    ...((offline || behind) && { since: liveBy(minute, minute) }),
  };
}
