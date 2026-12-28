import { afterEach, describe, expect, it } from 'vitest';

import { allDatesOf } from './AllDatesModel.ts';
import { seedRunOfShow } from '../events/LiveOneDay.ts';

function drawn(state: string) {
  return allDatesOf(state).rows.map(({ milestone, standing, nextUp }) => ({
    title: milestone.title,
    standing,
    nextUp,
  }));
}

afterEach(() => seedRunOfShow(null));

describe('All dates opened by its own link (sc-135815)', () => {
  it('at 21:15 draws the start passed, then Run of show begins next up, then Speeches', () => {
    expect(drawn('liveOneDaySpeeches')).toEqual([
      { title: expect.any(String), standing: 'passed', nextUp: false },
      { title: 'Run of show begins', standing: 'upcoming', nextUp: true },
      { title: 'Speeches', standing: 'upcoming', nextUp: false },
    ]);
  });

  it('at 20:40 draws the start only, with Speeches left on by another screen', () => {
    seedRunOfShow('liveOneDaySpeeches');

    expect(drawn('liveOneDay')).toEqual([
      { title: expect.any(String), standing: 'passed', nextUp: false },
    ]);
  });

  it('at 21:15 draws its three rows after the 20:40 board', () => {
    allDatesOf('liveOneDay');

    expect(drawn('liveOneDaySpeeches')).toHaveLength(3);
  });
});
