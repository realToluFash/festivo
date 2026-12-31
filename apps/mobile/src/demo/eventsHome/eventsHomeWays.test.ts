import { describe, expect, it } from 'vitest';

import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { type Can, type Listed, homeOf } from './eventsHomeRules.ts';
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

    expect(due('finalNumbers')).toBe('/demo/overview-stages-to?what=menu');
    expect(due('picksClose')).toBe(overviewWay(party, 'upcomingTab'));
  });

  it('says so where the demo has no page: a paused event, one called off, or a member’s', () => {
    const can: Can = startOf('upcomingTab').can;
    const ireti = rowOf('pausedLead', 'evt-ireti-2');
    const reunion = rowOf('pastTab', 'evt-past-reunion');

    expect(noPage(ireti, can)).toBe('The demo has no page for Ireti at 40 while it is paused.');
    expect(noPage(reunion, can)).toBe(
      'The demo has no page for Okonkwo family reunion, which was called off.',
    );
    expect(noPage(rowOf('memberOnly', WEDDING), startOf('memberOnly').can)).toBe(
      'The demo has no page for Adaeze & Tunde’s wedding as a member sees it.',
    );
    expect(noPage(rowOf('pastTab', 'evt-past-ngozi'), can)).toBeNull();
  });
});
