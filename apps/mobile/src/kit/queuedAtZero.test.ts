import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  countdownHere,
  forgetQueued,
  heldAsSending,
  queuedHere,
  queuedSaid,
  readsAsSending,
  releaseOnceSaid,
  SAID_APART_MS,
  sayQueued,
} from './queuedAtZero.ts';

const counting = (id: string, inMs = 5000) => ({
  id,
  sendsAt: new Date(Date.now() + inMs).toISOString(),
});

describe('the queued line, once per send (sc-161763)', () => {
  beforeEach(forgetQueued);

  it('shows only under a message whose countdown ran here, not one found sending on opening it', () => {
    expect(queuedHere('m1')).toBe(false);
    countdownHere(counting('m1'));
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
    countdownHere(counting('m1'));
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
    countdownHere(counting('m1'));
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

describe('a conversation left before its queued line is said says none when opened again (sc-165308)', () => {
  beforeEach(forgetQueued);

  it('shows the receipt of a message found done on opening it again, its old countdown read drawn first', () => {
    countdownHere(counting('m1'));
    expect(heldAsSending('m1')).toBe(true);

    forgetQueued();
    countdownHere(counting('m1', -60_000));

    expect(heldAsSending('m1')).toBe(false);
    expect(queuedHere('m1')).toBe(false);
  });

  it('still counts a message whose ten seconds are running when it is opened again', () => {
    countdownHere(counting('m1'));
    forgetQueued();
    countdownHere(counting('m1', 4000));

    expect(queuedHere('m1')).toBe(true);
  });
});

describe('a message held as sending lets go once it no longer claims its queued line (sc-165308)', () => {
  beforeEach(forgetQueued);

  it('reads as sending while held and its countdown ran here', () => {
    countdownHere(counting('m1'));
    expect(readsAsSending('m1', false, true)).toBe(true);
    expect(readsAsSending('m1', false, false)).toBe(false);
    expect(readsAsSending('m1', true, false)).toBe(true);
  });

  it('reads as sent, with its receipt, once its conversation left the screen before the line was said', () => {
    countdownHere(counting('m1'));
    forgetQueued();
    expect(readsAsSending('m1', false, true)).toBe(false);
    expect(readsAsSending('m1', true, true)).toBe(true);
  });
});
