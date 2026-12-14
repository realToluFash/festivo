import { describe, expect, it } from 'vitest';

import { type SampleEvent, sampleEvent } from './EventsSample.ts';
import { MAKE_LIVE_STATES, creditsOf, reachOf, seededEvent } from './MakeLive.ts';
import { offerRemindersLine, offerRemindersOf } from './MakeLiveReminders.ts';

type State = (typeof MAKE_LIVE_STATES)[number];

function eventIn(state: State, id = 'evt-draft-4'): SampleEvent {
  const event = sampleEvent(id);
  if (event == null) throw new Error(`The sample has ${id}.`);

  return seededEvent(event, state);
}

const lineIn = (state: State): string | null => {
  const event = eventIn(state);

  return offerRemindersLine(creditsOf(reachOf(state, event)), offerRemindersOf(state, event));
};

const LINE = (count: number) =>
  `Reminders to answer then go out too. Their texts use up to about ${count} credits if nobody answers.`;

describe('Make live’s offer says what Reminders to answer will then take (sc-5937), as the web’s', () => {
  it('counts both reminders before the reply-by for each texted guest, by text at its parts: 2 × (124 + 18 + 4)', () => {
    expect(offerRemindersOf('makeLiveOffer', eventIn('makeLiveOffer'))).toBe(292);
    expect(lineIn('makeLiveOffer')).toBe(LINE(292));
  });

  it('counts the US guest’s texts alone, as guests invited by WhatsApp are reminded by email: 2 × 4', () => {
    expect(offerRemindersOf('makeLiveOfferWhatsApp', eventIn('makeLiveOfferWhatsApp'))).toBe(8);
    expect(lineIn('makeLiveOfferWhatsApp')).toBe(LINE(8));
    expect(
      offerRemindersOf('makeLiveOfferWhatsAppOnly', eventIn('makeLiveOfferWhatsAppOnly')),
    ).toBe(0);
    expect(lineIn('makeLiveOfferWhatsAppOnly')).toBeNull();
  });

  it('stays under the wait lines when credits are short', () => {
    expect(lineIn('makeLiveOfferWaits')).toBe(LINE(292));
    expect(lineIn('makeLiveOfferPart')).toBe(LINE(292));
  });

  it('is left out with no credit lines, at 0, or with Reminders to answer off', () => {
    expect(lineIn('makeLiveOfferEmail')).toBeNull();
    expect(offerRemindersLine({ line: 'Texts use 146 credits.', waiting: 0 }, 0)).toBeNull();
    expect(
      offerRemindersLine({ line: 'Texts use 146 credits.', waiting: 0 }, 292, false),
    ).toBeNull();
    expect(offerRemindersLine({ line: null, waiting: 0 }, 292)).toBeNull();
    expect(offerRemindersLine({ line: 'Texts use 2 credits.', waiting: 0 }, 1)).toBe(
      'Reminders to answer then go out too. Their texts use up to about 1 credit if nobody answers.',
    );
  });

  it('has nothing for any other event', () => {
    expect(offerRemindersOf('makeLiveOffer', eventIn('makeLiveOffer', 'evt-wed-4'))).toBe(0);
  });
});
