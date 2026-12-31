import { eventHref } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { FIGURE_OPENS } from '../events/GuestCounts.ts';
import { withFrom } from '../events/opener.ts';
import { NEW_ID } from '../newEvent/newEventSample.ts';
import { guestsHref } from '../overviewStages/overviewStagesLinks.ts';
import { type Stage, eventHref as visitedHref } from '../overviewStages/overviewStagesRules.ts';
import { WEDDING, overviewAt } from '../overviewStages/overviewWay.ts';
import { AREA, type Listed, type Step } from './eventsHomeRules.ts';

export type Replies = 'coming' | 'waiting';

/** Null for an event no demo has a page of. */
function inEvent(id: string, query?: Readonly<Record<string, string>>): string | null {
  return sampleEvent(id) == null ? null : withFrom(eventHref(id, query), 'events');
}

function stageAt(phase: Listed['phase']): Stage {
  if (phase === 'happening_now') return 'day';

  return phase === 'finished' ? 'finished' : 'planning';
}

export function overviewWay({ id, phase }: Listed): string | null {
  if (id === NEW_ID) return visitedHref(id);

  return overviewAt(id, stageAt(phase)) ?? inEvent(id);
}

export function repliesWay({ id }: Listed, replies: Replies): string | null {
  if (id === WEDDING || id === NEW_ID)
    return guestsHref(id, replies === 'coming' ? 'coming' : 'noReply');

  return inEvent(id, {
    area: 'guests',
    filter: replies === 'coming' ? FIGURE_OPENS.coming : FIGURE_OPENS.notReplied,
  });
}

export function stepWay(event: Listed, step: Step): string | null {
  const { id } = event;
  if (id === NEW_ID) return overviewWay(event);
  if (step.kind === 'paused') return inEvent(id);
  if (step.kind === 'draft') return inEvent(id, { state: step.ended ? 'dates' : 'makeLive' });
  const area = step.next.of === 'due' ? AREA[step.next.kind] : undefined;

  return inEvent(id, area == null ? {} : { area });
}
