import { describe, expect, it } from 'vitest';

import { homeOf } from './eventsHomeRules.ts';
import { startOf } from './eventsHomeStates.ts';
import { overviewWay, repliesWay, stepWay } from './eventsHomeWays.ts';

const homeAt = (state: Parameters<typeof startOf>[0]) => {
  const { events, at } = startOf(state);

  return homeOf(events, new Date(at), 'en-GB');
};

const wedding = (state: Parameters<typeof startOf>[0]) => {
  const found = homeAt(state).upcoming.find(({ id }) => id === 'evt-wed-4');
  if (found == null) throw new Error('no wedding');

  return found;
};

describe('where a row of Events goes', () => {
  it('opens the wedding’s approved Overview, at the stage it is at', () => {
    const { events, at } = startOf('ending');
    const over = homeOf(events, new Date(Date.parse(at) + 25_000), 'en-GB').past.find(
      ({ id }) => id === 'evt-wed-4',
    );
    if (over == null) throw new Error('the wedding is not over');

    expect(overviewWay(wedding('upcomingTab'))).toBe('/demo/overview-stages?state=planning');
    expect(overviewWay(wedding('twoOn'))).toBe('/demo/overview-stages?state=day');
    expect(overviewWay(wedding('ending'))).toBe('/demo/overview-stages?state=day');
    expect(overviewWay(over)).toBe('/demo/overview-stages?state=finished');
  });

  it('opens the wedding’s guests at the replies pressed', () => {
    const [coming, waiting] = [
      repliesWay(wedding('upcomingTab'), 'coming'),
      repliesWay(wedding('upcomingTab'), 'waiting'),
    ];
    expect(coming).toMatch(/^\/demo\/guest-list\b/u);
    expect(coming).not.toBe(waiting);
  });

  it('opens nothing for an event no demo has a page of', () => {
    const past = homeAt('morePast').past.find(({ id }) => id.startsWith('evt-past-'));
    if (past == null) throw new Error('no past event');

    expect(overviewWay(past)).toBeNull();
    expect(repliesWay(past, 'coming')).toBeNull();
    expect(stepWay(past, { kind: 'paused', acts: true })).toBeNull();
  });
});
