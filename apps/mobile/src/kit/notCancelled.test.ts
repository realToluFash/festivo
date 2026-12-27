import {
  ApiError,
  ApiUnreachableError,
  CANCEL_ANSWER_MS,
  cancelAnswered,
  cancelRefusal,
  type GuestMessageDetails,
} from '@soirely/api-client';
import {
  countdownRunOut,
  countdownReads,
  countdownShows,
  forgetCountdowns,
  holdCountdown,
} from '@soirely/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  afterRefusal,
  firstStopped,
  followUpCancelOutcome,
  followUpCancelUnconfirmed,
  overAfter,
  readAsStopped,
} from './notCancelled.ts';

const problem = (status: number, state?: 'sent' | 'cancelled') =>
  new ApiError({ type: 'about:blank', title: '', status, ...(state == null ? {} : { state }) });
const read = (state: string) => ({ id: 'm_1', state }) as unknown as GuestMessageDetails;
const at = (ms: number) => new Date(ms).toISOString();
const unconfirmed = new Set<string>();
const counting = { id: 'm_1', sendsAt: at(1_010_000) };

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  countdownShows(counting);
});

afterEach(() => {
  vi.useRealTimers();
  forgetCountdowns();
});

describe('a Cancel in the ten seconds that did not stop the message (sc-134174)', () => {
  it('says to check the connection when it does not reach Soirely, Cancel still there to press', () => {
    expect(afterRefusal(null, counting, new ApiUnreachableError(), unconfirmed)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'offline', tries: 1 },
    });
  });

  it('counts each failed Cancel, so the same words are said again', () => {
    const first = { id: 'm_1', line: 'offline' as const, tries: 1 };

    expect(afterRefusal(first, counting, new ApiUnreachableError(), unconfirmed)).toEqual({
      stopped: false,
      missed: { ...first, tries: 2 },
    });
  });

  it('says it went when Soirely answers that it has gone', () => {
    expect(afterRefusal(null, counting, problem(409, 'sent'), unconfirmed)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
  });

  it('says try again in a moment for any other refusal', () => {
    expect(afterRefusal(null, counting, problem(500), unconfirmed)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'retry', tries: 1 },
    });
  });

  it('ends as a Cancel that worked when an earlier one had stopped it after all', () => {
    expect(afterRefusal(null, counting, problem(404), unconfirmed)).toEqual({ stopped: true });
    expect(afterRefusal(null, counting, problem(409, 'cancelled'), unconfirmed)).toEqual({
      stopped: true,
    });
  });

  it('says it went, never to check the connection, when its wait ends once the countdown has run out (sc-151896)', () => {
    vi.setSystemTime(1_008_000);
    holdCountdown(counting, 2, 5_000);
    vi.setSystemTime(1_010_500);

    expect(afterRefusal(null, counting, new ApiUnreachableError(), unconfirmed)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
    expect(afterRefusal(null, counting, problem(500), unconfirmed)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
  });

  it('keeps the connection line, Cancel still there to press, when its wait ends with seconds left (sc-151896)', () => {
    vi.setSystemTime(1_002_000);
    holdCountdown(counting, 8, 5_000);
    vi.setSystemTime(1_006_000);

    expect(afterRefusal(null, counting, new ApiUnreachableError(), unconfirmed)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'offline', tries: 1 },
    });
  });

  it('lets go of the second its Cancel held, so the countdown runs on to 0 and its It went (sc-151896)', () => {
    vi.setSystemTime(1_008_000);
    holdCountdown(counting, 2, 5_000);
    vi.setSystemTime(1_010_500);
    expect(countdownReads(counting)).toBe(2);

    afterRefusal(null, counting, new ApiUnreachableError(), unconfirmed);

    expect(countdownReads(counting)).toBeLessThanOrEqual(0);
  });

  it('turns the line into It went when the countdown reaches 0, and leaves another message’s alone', () => {
    const missed = { id: 'm_1', line: 'offline' as const, tries: 1 };

    expect(overAfter(missed, 'm_1')).toEqual({ ...missed, line: 'went' });
    expect(overAfter(missed, 'm_2')).toBe(missed);
  });

  it('reads a message as stopped after all when Soirely has it Scheduled again or no longer has it', () => {
    expect(readAsStopped(read('scheduled'))).toBe(true);
    expect(readAsStopped(read('cancelled'))).toBe(true);
    expect(readAsStopped(problem(404))).toBe(true);
    expect(readAsStopped(read('sent'))).toBe(false);
    expect(readAsStopped(read('countdown'))).toBe(false);
    expect(readAsStopped(new ApiUnreachableError())).toBe(false);
  });
});

describe('a follow-up whose Cancel Soirely confirms after the wait ended (sc-182335)', () => {
  const followUp = { goes: 'countdown' } as GuestMessageDetails;

  function cancelOutlasting() {
    const due: (() => void)[] = [];
    let yes = (): void => undefined;
    const cancel = new Promise<void>((resolve) => {
      yes = resolve;
    });
    const back = new Set<string>();
    const restored: string[] = [];
    const stopped = (message: GuestMessageDetails | null, id: string) => {
      if (!firstStopped(back, message, id)) return;
      restored.push(id);
    };
    const waiting = cancelAnswered(cancel, () => true, {
      timers: { set: (run) => due.push(run), clear: () => undefined },
      late: () => stopped(followUp, 'm_1'),
    }).then(
      () => stopped(followUp, 'm_1'),
      (error: unknown) => cancelRefusal(error, true),
    );
    const reread = () => {
      if (readAsStopped(read('cancelled'))) stopped(followUp, 'm_1');
    };
    const waitEnds = async () => {
      due[0]!();
      await vi.advanceTimersByTimeAsync(0);
      due[1]!();
      expect(await waiting).toBe('went');
    };
    const answerYes = async () => {
      yes();
      await vi.advanceTimersByTimeAsync(0);
    };

    return { restored, reread, waitEnds, answerYes };
  }

  it('puts the words back once when the late yes comes before It went is read again', async () => {
    const cancel = cancelOutlasting();
    await cancel.waitEnds();
    expect(cancel.restored).toEqual([]);

    await cancel.answerYes();
    cancel.reread();

    expect(cancel.restored).toEqual(['m_1']);
  });

  it('puts the words back once when It went is read again before the late yes', async () => {
    const cancel = cancelOutlasting();
    await cancel.waitEnds();

    cancel.reread();
    await cancel.answerYes();

    expect(cancel.restored).toEqual(['m_1']);
  });

  it('ignores a failed retry after the first Cancel returns a late 204', async () => {
    const confirmed = new Set<string>();
    const { promise: first, resolve: stopFirst } = Promise.withResolvers<void>();
    const refused = (error: unknown) => afterRefusal(null, counting, error, confirmed);
    const over = () => countdownRunOut(counting);
    const waiting = cancelAnswered(first, over, {
      late: () => firstStopped(confirmed, followUp, counting.id),
      lateAfterShortWait: true,
    }).catch(refused);

    await vi.advanceTimersByTimeAsync(CANCEL_ANSWER_MS);
    expect(await waiting).toEqual({
      stopped: false,
      missed: { id: counting.id, line: 'offline', tries: 1 },
    });

    const { promise: retry, reject: refuseRetry } = Promise.withResolvers<void>();
    const retried = cancelAnswered(retry, over).catch(refused);
    stopFirst();
    await vi.advanceTimersByTimeAsync(0);
    refuseRetry(problem(500));

    expect(await retried).toBeNull();
  });

  it('puts a Send now back to Scheduled each time it is said to have stopped', () => {
    const back = new Set<string>();
    const later = { goes: 'later' } as GuestMessageDetails;

    expect(firstStopped(back, later, 'm_1')).toBe(true);
    expect(firstStopped(back, later, 'm_1')).toBe(true);
  });
});

describe('a follow-up whose cancellation is unconfirmed (sc-185392)', () => {
  it('keeps Cancel available after a connection failure with seconds left', () => {
    vi.setSystemTime(1_009_000);
    expect(followUpCancelUnconfirmed(counting, new ApiUnreachableError())).toBe(false);
  });

  it('leaves a connection failure or a server error unconfirmed after the countdown', () => {
    vi.setSystemTime(1_011_000);
    expect(followUpCancelUnconfirmed(counting, new ApiUnreachableError())).toBe(true);
    expect(followUpCancelUnconfirmed(counting, problem(500))).toBe(true);
    expect(followUpCancelUnconfirmed(counting, problem(409, 'sent'))).toBe(false);
    expect(followUpCancelUnconfirmed(counting, problem(409, 'cancelled'))).toBe(false);
  });

  it('settles only on a definitive reread', () => {
    expect(followUpCancelOutcome(null, new ApiUnreachableError())).toBeNull();
    expect(followUpCancelOutcome(null, problem(500))).toBeNull();
    expect(followUpCancelOutcome(read('countdown'))).toBeNull();
    expect(followUpCancelOutcome(null, problem(404))).toBe('cancelled');
    expect(followUpCancelOutcome(read('cancelled'))).toBe('cancelled');
    const sent = read('sent');
    expect(followUpCancelOutcome(sent)).toBe(sent);
  });
});
