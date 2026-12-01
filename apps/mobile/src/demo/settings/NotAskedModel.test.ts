import { describe, expect, it } from 'vitest';

import { alertAnswered, bellOffers, pushHereAt } from './NotAskedModel.ts';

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
});
