import { calledOff, eventPhase, wallDay } from '@soirely/domain';

import { manageOf } from '../../kit/eventOverview.ts';
import { currencyShown } from '../editPart/partLines.ts';
import { TYPE_WORDS } from '../events/EventsSample.ts';
import type { PageShown } from '../overviewHome/overviewHomeRules.ts';
import { sampleOnEvent } from '../people/PeopleSample.ts';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { isOver } from './overviewStagesLinks.ts';
import { dayWords, hrefOf, timeWords, whenWords } from './overviewStagesRules.ts';
import { type Told, isTheWedding } from './overviewStagesSample.ts';

/** The wedding's own team, as People has it; another event has the organisation's members without the venue's own coordinator. */
function teamOf(told: Told): PageShown['event']['team'] {
  return sampleOnEvent()
    .filter((one) => isTheWedding(told.event) || !one.outside)
    .map(({ name, role }) => ({ name, role }));
}

/** Why the event's dates can no longer be changed, or null while they can. */
function lockedOf(told: Told): string | null {
  if (told.event.status === 'draft') return null;
  const { t } = speechIn('en');
  if (calledOff(told.event)) return t('eventEdit.scheduleCalledOff');

  return isOver(told) ? t('eventEdit.scheduleLocked') : null;
}

/** With no date set the row still says what that means, to somebody who can set one. */
function replyByShown({ event, replyBy, reader }: Told, locked: string | null): string | null {
  if (replyBy != null) return dayWords(replyBy);

  const sets = reader.edits && locked == null && event.status !== 'draft';

  return sets ? speechIn('en').t('replyBy.none') : null;
}

/** The three pages behind This event, from what the Overview is told: the same name, dates, venue, reply date, hosts and guest counts, and only what this reader may do. */
export function pageShownOf(told: Told, language: Language = 'en'): PageShown {
  const speech = speechIn(language);
  const { event, guests, reader } = told;
  const zone = event.timeZone;
  const draft = event.status === 'draft';
  const locked = lockedOf(told);
  const [dates = '', starts = ''] = whenWords({ ...event, zone }).split(' · ');
  const momentOf = (at: string) => `${dayWords(wallDay(at, zone))}, ${timeWords(at, zone)}`;
  const oneDay = wallDay(event.startsAt, zone) === wallDay(event.endsAt, zone);
  const manage = manageOf(event, eventPhase(event, new Date(told.now)), new Date(told.now));

  return {
    event: {
      name: event.name,
      status: draft ? 'Draft' : 'Live',
      date: dates,
      dateShort: dates,
      starts,
      ends: oneDay ? timeWords(event.endsAt, zone) : null,
      ...(!oneDay && { when: `${momentOf(event.startsAt)} to ${momentOf(event.endsAt)}` }),
      venue: event.venue?.place ?? null,
      address: event.venue == null || event.venue.address === '' ? null : event.venue.address,
      countdown: null,
      description: null,
      replyBy: replyByShown(told, locked),
      type: TYPE_WORDS[event.type],
      currency: currencyShown(speech, event.currency) || null,
      currencyLabel: speech.t('eventForm.currency'),
      hosts: event.hosts,
      team: teamOf(told),
      guests:
        guests.invited === 0
          ? null
          : { coming: guests.coming, notReplied: guests.noReply, cantMake: guests.notComing },
    },
    listed: guests.list === 0 ? null : guests.list,
    locked,
    edits: reader.edits,
    manage: manage.filter((key) => (key === 'duplicate' ? reader.creates : reader.edits)),
    flows: {
      allDates: hrefOf('allDates', null, event.id),
      duplicate: hrefOf('duplicate', null, event.id),
    },
  };
}
