import { expect, it } from 'vitest';

import { EVENTS_HOME_BOARDS } from './EventsHomeBoards.ts';
import { STATES } from './eventsHomeStates.ts';

it('lists every state of Events in the index (sc-204075)', () => {
  const listed = EVENTS_HOME_BOARDS.map(({ href }) => href);
  const missing = Object.keys(STATES).filter(
    (state) => state !== 'upcomingTab' && !listed.includes(`/demo/events?state=${state}`),
  );

  expect(missing).toEqual([]);
  expect(listed).toContain('/demo/events');
});
