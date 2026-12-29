import { describe, expect, it } from 'vitest';

import { alertAnswered, bellOffers, pushHereAt, turnOnPressed } from './NotAskedModel.ts';

describe('push on a device not yet asked (sc-113227)', () => {
  it('leaves the device allowed after Allow, and blocked after Don’t Allow', () => {
    expect(alertAnswered('allow').device).toBe('allowed');
    expect(alertAnswered('deny').device).toBe('blocked');
  });

  it('answers the bell’s card whatever the alert says', () => {
    expect(bellOffers(pushHereAt('notAsked'))).toBe(true);
    expect(bellOffers(alertAnswered('allow'))).toBe(false);
    expect(bellOffers(alertAnswered('deny'))).toBe(false);
  });

  it('answers the bell’s card on the press, before the alert has an answer', () => {
    const pressed = turnOnPressed(pushHereAt('notAsked'));

    expect(pressed.device).toBe('notAsked');
    expect(bellOffers(pressed)).toBe(false);
  });
});
