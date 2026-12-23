import { describe, expect, it } from 'vitest';

import { recordOffered } from '../../kit/replyBy.ts';
import { shownEvent } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { type GuestsState, clockOf, closedLine, eventOf, guestsOpening } from './GuestsModel.ts';

const EN = 'en-US';

function cardLine(state: GuestsState): string {
  const event = eventOf(state);
  const sample = sampleEvent(event);
  const { closedOn, role, start } = guestsOpening(state, event, EN);
  if (sample == null || closedOn == null) throw new Error(`${state} has no closed replies`);
  expect(start.replies, state).toBe('closed');
  const { phase } = shownEvent(sample, clockOf(state));

  return closedLine(closedOn, recordOffered(phase, role === 'owner'), EN);
}

describe('A guest’s card once replies are closed (sc-203670)', () => {
  it('gives only the day while the event is paused, the Reply by day or the day the host closed them', () => {
    expect(cardLine('pausedClosed')).toBe('Replies closed on Wed, Nov 4, 2026.');
    expect(cardLine('pausedClosedNow')).toBe('Replies closed on Tue, Nov 3, 2026.');
  });

  it('gives a member who can only view the same sentence, paused and live', () => {
    expect(cardLine('pausedClosedViewer')).toBe('Replies closed on Wed, Nov 4, 2026.');
    expect(cardLine('repliesClosedViewer')).toBe('Replies closed on Wed, Nov 4, 2026.');
  });

  it('says on a Live event how Record a reply comes back', () => {
    expect(cardLine('repliesClosed')).toBe(
      'Replies closed on Wed, Nov 4, 2026. Record a reply opens again if you let them change their reply.',
    );
  });
});
