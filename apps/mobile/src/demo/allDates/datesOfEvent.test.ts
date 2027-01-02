import { expect, it } from 'vitest';

import { TOLD, shownSample, staged } from '../overviewStages/overviewStagesSample.ts';
import { wayTo } from '../overviewStages/overviewStagesLinks.ts';
import { datesOfEvent } from './AllDatesModel.ts';

const titles = (state: keyof typeof TOLD) =>
  datesOfEvent(TOLD[state]).rows.map(({ milestone }) => milestone.title);

it('has every date Coming up shows, at the Overview’s own minute (sc-190507)', () => {
  for (const state of ['planning', 'day', 'small'] as const)
    expect(titles(state), state).toEqual(
      expect.arrayContaining(staged(TOLD[state]).coming.map(({ title }) => title)),
    );
  expect(datesOfEvent(TOLD.planning)).toMatchObject({
    now: new Date(TOLD.planning.now),
    shown: { name: shownSample(TOLD.planning).name },
  });
});

it('marks a close that has gone by as passed', () => {
  const closed = datesOfEvent({ ...TOLD.day, replyBy: '2026-10-22' }).rows.find(
    ({ milestone }) => milestone.title === 'Replies close',
  );

  expect(closed?.standing).toBe('passed');
});

it('is where the Overview’s own row goes', () => {
  expect(wayTo('allDates', TOLD.planning)).toBe('/demo/all-dates?event=evt-wed-4');
});
