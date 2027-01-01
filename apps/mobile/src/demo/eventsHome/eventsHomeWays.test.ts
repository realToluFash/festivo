import { describe, expect, it } from 'vitest';

import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { type Listed, homeOf } from './eventsHomeRules.ts';
import { type StateName, startOf } from './eventsHomeStates.ts';
import { noPage, overviewWay, repliesWay, stepWay } from './eventsHomeWays.ts';

const WEDDING = 'evt-wed-4';

function rowOf(state: StateName, id: string): Listed {
  const { events, at } = startOf(state);
  const { upcoming, drafts, past } = homeOf(events, new Date(at), 'en-GB');
  const found = [...upcoming, ...drafts, ...past].find((one) => one.id === id);
  if (found == null) throw new Error(`${id} is not on the list`);

  return found;
}

describe('where a row of Events goes', () => {
  it('opens the event itself, with the list it is on in the link', () => {
    expect(overviewWay(rowOf('twoOn', WEDDING), 'twoOn')).toBe(
      '/demo/overview-stages?event=evt-wed-4&list=twoOn',
    );
  });

  it('opens its guests at the replies pressed', () => {
    const wedding = rowOf('upcomingTab', WEDDING);

    expect(repliesWay(wedding, 'coming', 'upcomingTab')).toBe(
      '/demo/guest-list?event=evt-wed-4&filter=coming&list=upcomingTab',
    );
    expect(repliesWay(wedding, 'waiting', 'upcomingTab')).toBe(
      '/demo/guest-list?event=evt-wed-4&filter=noreply&list=upcomingTab',
    );
  });

  it('opens the area a deadline is in, and the Overview for any other step', () => {
    const party = rowOf('upcomingTab', 'evt-party-2');
    const due = (kind: 'finalNumbers' | 'picksClose') =>
      stepWay(
        party,
        {
          ...{ kind: 'next', at: party.startsAt, timed: false, days: 1, late: false, acts: true },
          next: { of: 'due', kind, yours: true },
        },
        TOLD.planning,
        'upcomingTab',
      );

    expect(due('finalNumbers')).toBe(
      `/demo/overview-stages-to?what=menu&event=${TOLD.planning.event.id}`,
    );
    expect(due('picksClose')).toBe(overviewWay(party, 'upcomingTab'));
  });

  it('has a page for every event but where its reader could not be a member (sc-204075)', () => {
    const whyNot = (state: StateName, id: string) => noPage(rowOf(state, id), startOf(state).can);

    expect(whyNot('pausedLead', 'evt-ireti-2')).toBeNull();
    expect(whyNot('pausedViewed', 'evt-ireti-2')).toBeNull();
    expect(whyNot('pastTab', 'evt-past-reunion')).toBeNull();
    expect(whyNot('givenOne', WEDDING)).toBeNull();
    expect(whyNot('memberOnly', WEDDING)).toBe(
      'Every member who can open Adaeze & Tunde’s wedding can read its guests.',
    );
  });
});
