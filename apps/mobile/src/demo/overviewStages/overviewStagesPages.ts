import { eventPhase, wallDay } from '@soirely/domain';

import { manageOf } from '../../kit/eventOverview.ts';
import { TYPE_WORDS, currencyRows } from '../events/EventsSample.ts';
import type { PageShown } from '../overviewHome/overviewHomeRules.ts';
import { sampleOnEvent } from '../people/PeopleSample.ts';
import { dayWords, hrefOf, stageOf, timeWords, whenWords } from './overviewStagesRules.ts';
import { type Told, isTheWedding } from './overviewStagesSample.ts';

/** The wedding's own team, as People has it; another event has the organisation's members without the venue's own coordinator. */
function teamOf(told: Told): PageShown['event']['team'] {
  return sampleOnEvent()
    .filter((one) => isTheWedding(told.event) || !one.outside)
    .map(({ name, role }) => ({ name, role }));
}

/** The three pages behind This event, from what the Overview is told: the same name, dates, venue, reply date, hosts and guest counts, and only what this reader may do. */
export function pageShownOf(told: Told): PageShown {
  const { event, guests, reader } = told;
  const zone = event.timeZone;
  const draft = event.status === 'draft';
  const [dates = '', starts = ''] = whenWords({ ...event, zone }).split(' · ');
  const oneDay = wallDay(event.startsAt, zone) === wallDay(event.endsAt, zone);
  const [currency] = currencyRows(event.currency);
  const manage = manageOf(event, eventPhase(event, new Date(told.now)), new Date(told.now));

  return {
    event: {
      name: event.name,
      status: draft ? 'Draft' : 'Live',
      date: dates,
      dateShort: dates,
      starts,
      ends: oneDay ? timeWords(event.endsAt, zone) : null,
      venue: event.venue?.place ?? null,
      address: event.venue == null || event.venue.address === '' ? null : event.venue.address,
      countdown: null,
      description: null,
      replyBy: told.replyBy == null ? null : dayWords(told.replyBy),
      type: TYPE_WORDS[event.type],
      currency: currency == null ? null : `${currency.name} (${currency.code})`,
      hosts: event.hosts,
      team: teamOf(told),
      guests:
        stageOf({ draft, ...event }, told.now) === 'setup'
          ? null
          : { coming: guests.coming, notReplied: guests.noReply, cantMake: guests.notComing },
    },
    listed: guests.list === 0 ? null : guests.list,
    edits: reader.edits,
    manage: manage.filter((key) => (key === 'duplicate' ? reader.creates : reader.edits)),
    flows: { allDates: hrefOf('allDates', null), duplicate: hrefOf('duplicate', null) },
  };
}
