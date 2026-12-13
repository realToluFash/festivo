import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  countdownHere,
  forgetQueued,
  heldAsSending,
  queuedHere,
  queuedSaid,
  releaseOnceSaid,
  SAID_APART_MS,
  sayQueued,
} from './queuedAtZero.ts';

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

describe('a message done as it reads as sent is held as sending until its queued line is said (sc-165308)', () => {
  beforeEach(() => {
    forgetQueued();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('is held only when its countdown ran here and the line is not yet said', () => {
    expect(heldAsSending('m1')).toBe(false);
    countdownHere('m1');
    expect(heldAsSending('m1')).toBe(true);
    sayQueued('m1');
    expect(heldAsSending('m1')).toBe(false);
  });

  it('reads as sent once the line has had its time to be said, not before', () => {
    const release = vi.fn();
    releaseOnceSaid(release);
    vi.advanceTimersByTime(SAID_APART_MS - 1);
    expect(release).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(release).toHaveBeenCalledOnce();
  });

  it('is not released when the message leaves the screen first', () => {
    const release = vi.fn();
    releaseOnceSaid(release)();
    vi.advanceTimersByTime(SAID_APART_MS);
    expect(release).not.toHaveBeenCalled();
  });
});
