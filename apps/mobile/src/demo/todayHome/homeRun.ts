import { nightTracks, phaseOf, wallOf, zonedAt } from '@soirely/domain';

import { MAIN } from '../assistant/runningOrder.ts';
import { type Shown, shownEvent } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import type { Run, RunItem } from '../runView/runViewModel.ts';
import type { HomeEvent, RunItem as HomeItem } from './todayHomeSample.ts';
import { STATES, type StateName, isStateName } from './todayHomeStates.ts';

export type HomeRunLink = Partial<Record<'today' | 'event' | 'at', string>>;

export interface HomeRun {
  run: Run;
  event: Shown;
  now: Date;
}

/** The Run view of an event as Today has it: which Today, and the hour its page stands at. */
export function homeRunHref(state: StateName, { id }: HomeEvent, now: Date): string {
  const at = encodeURIComponent(now.toISOString());

  return `/demo/run-view?today=${state}&event=${encodeURIComponent(id)}&at=${at}`;
}

function runItem(item: HomeItem, zone: string): RunItem {
  const { startedAt, endedAt } = item;

  return {
    id: item.id,
    planned: wallOf(item.planned, zone).time,
    title: item.title,
    length: item.lengthMinutes,
    owner: item.ownerName,
    fixed: item.fixedTime,
    phase: phaseOf(item),
    ...(startedAt != null && { started: wallOf(startedAt, zone).time }),
    ...(endedAt != null && { ended: wallOf(endedAt, zone).time }),
  };
}

/** What Today's own link opens, or null for a link to one of the Run view's states. */
export function homeRunOf({ today, event: id, at }: HomeRunLink): HomeRun | null {
  if (!isStateName(today)) return null;
  const start = STATES[today];
  const asked = Date.parse(at ?? '');
  const now = new Date(Number.isNaN(asked) ? start.at : asked);
  const event = start.events.find((one) => one.id === id);
  const sample = id == null ? undefined : sampleEvent(id);
  if (event?.run == null || sample == null) return null;
  const { name, startsAt, endsAt, zone } = event;

  return {
    now,
    event: shownEvent({ ...sample, name, startsAt, endsAt, timeZone: zone }, now),
    run: {
      clock: wallOf(now.getTime(), zone).time,
      erased: false,
      refused: null,
      tracks: nightTracks(event.run, zonedAt(now, zone)).map(({ key, place, items }) => ({
        id: key,
        name: place ?? MAIN,
        items: items.map((item) => runItem(item, zone)),
      })),
    },
  };
}
