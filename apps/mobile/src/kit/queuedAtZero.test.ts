import { beforeEach, describe, expect, it } from 'vitest';

import { countdownHere, forgetQueued, queuedHere, queuedSaid, sayQueued } from './queuedAtZero.ts';

describe('the queued line, once per send (sc-161763)', () => {
  beforeEach(forgetQueued);

  it('shows only under a message whose countdown ran here, not one found sending on opening it', () => {
    expect(queuedHere('m1')).toBe(false);
    countdownHere('m1');
    expect(queuedHere('m1')).toBe(true);
    expect(queuedHere('m2')).toBe(false);
  });

  it('is said once, not again as the so far count changes or it reads as sent', () => {
    expect(queuedSaid('m1')).toBe(false);
    expect(sayQueued('m1')).toBe(true);
    expect(queuedSaid('m1')).toBe(true);
    expect(sayQueued('m1')).toBe(false);
    expect(sayQueued('m2')).toBe(true);
  });

  it('is forgotten when Messages is left', () => {
    countdownHere('m1');
    sayQueued('m1');
    forgetQueued();
    expect(queuedHere('m1')).toBe(false);
    expect(sayQueued('m1')).toBe(true);
  });
});
