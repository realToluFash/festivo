import { eventHref } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { FIGURE_OPENS } from '../events/GuestCounts.ts';
import { withFrom } from '../events/opener.ts';
import { guestsHref } from '../overviewStages/overviewStagesLinks.ts';
import { stagesHref } from '../overviewStages/overviewStagesRules.ts';
import { AREA, type Listed, type Step } from './eventsHomeRules.ts';

/** The one event the approved Overview has pages for; the rest keep what the older demo opens. */
const WEDDING = 'evt-wed-4';

export type Replies = 'coming' | 'waiting';

/** Null for an event no demo has a page of. */
function inEvent(id: string, query?: Readonly<Record<string, string>>): string | null {
  return sampleEvent(id) == null ? null : withFrom(eventHref(id, query), 'events');
}

export function overviewWay({ id, phase }: Listed): string | null {
  if (id !== WEDDING) return inEvent(id);

  return stagesHref(phase === 'happening_now' ? 'day' : 'planning');
}

export function repliesWay({ id }: Listed, replies: Replies): string | null {
  if (id === WEDDING) return guestsHref(id, replies === 'coming' ? 'coming' : 'noReply');

  return inEvent(id, {
    area: 'guests',
    filter: replies === 'coming' ? FIGURE_OPENS.coming : FIGURE_OPENS.notReplied,
  });
}

export function stepWay({ id }: Listed, step: Step): string | null {
  if (step.kind === 'paused') return inEvent(id);
  if (step.kind === 'draft') return inEvent(id, { state: step.ended ? 'dates' : 'makeLive' });
  const area = step.next.of === 'due' ? AREA[step.next.kind] : undefined;

  return inEvent(id, area == null ? {} : { area });
}
