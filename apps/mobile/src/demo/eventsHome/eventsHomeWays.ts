import { NEW_ID } from '../newEvent/newEventSample.ts';
import { guestsHref, wayTo } from '../overviewStages/overviewStagesLinks.ts';
import { eventHref } from '../overviewStages/overviewStagesRules.ts';
import type { Told } from '../overviewStages/overviewStagesSample.ts';
import { AREA, type Can, type Listed, type Step } from './eventsHomeRules.ts';

export type Replies = 'coming' | 'waiting';

/** The list an event is opened from, which a link says so that it opens the same one with nothing opened before it. */
const from = (id: string, list: string) => (id === NEW_ID ? '' : `&list=${list}`);

/** Why the demo opens no page of an event, or null where it opens the event's own. */
export function noPage({ name, status, concludedAt }: Listed, can: Can): string | null {
  if (!can.guests) return `The demo has no page for ${name} as a member sees it.`;
  if (status === 'paused') return `The demo has no page for ${name} while it is paused.`;

  return concludedAt == null ? null : `The demo has no page for ${name}, which was called off.`;
}

export const overviewWay = ({ id }: Listed, list: string): string =>
  `${eventHref(id)}${from(id, list)}`;

export const repliesWay = ({ id }: Listed, replies: Replies, list: string): string =>
  `${guestsHref(id, replies === 'coming' ? 'coming' : 'noReply')}${from(id, list)}`;

/** A deadline of one of the event's areas opens that area, and any other step the Overview, where a draft is made live and its dates are changed. */
export function stepWay(event: Listed, step: Step, told: Told, list: string): string {
  const area = step.kind === 'next' && step.next.of === 'due' ? AREA[step.next.kind] : undefined;

  return area == null ? overviewWay(event, list) : wayTo(area, told);
}
