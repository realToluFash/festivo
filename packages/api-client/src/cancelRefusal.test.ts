import { describe, expect, it } from 'vitest';

import { CANCEL_ANSWER_MS, cancelAnswered, cancelRefusal } from './cancelRefusal.ts';
import { ApiError, ApiUnreachableError } from './problem.ts';

const problem = (status: number, state?: 'sent' | 'cancelled') =>
  new ApiError({ type: 'about:blank', title: '', status, ...(state == null ? {} : { state }) });

describe('a Cancel in the ten seconds that was not answered yes (sc-134174)', () => {
  it('is the connection when Soirely could not be reached', () => {
    expect(cancelRefusal(new ApiUnreachableError())).toBe('offline');
  });

  it('went when Soirely answers that the message has gone', () => {
    expect(cancelRefusal(problem(409, 'sent'))).toBe('went');
    expect(cancelRefusal(problem(409))).toBe('went');
  });

  it('is stopped after all when an earlier Cancel reached Soirely and its answer was lost', () => {
    expect(cancelRefusal(problem(404))).toBe('cancelled');
    expect(cancelRefusal(problem(409, 'cancelled'))).toBe('cancelled');
  });

  it('is try again for any other refusal', () => {
    expect(cancelRefusal(problem(500))).toBe('retry');
    expect(cancelRefusal(problem(403))).toBe('retry');
    expect(cancelRefusal(new Error('Unexpected reply'))).toBe('retry');
  });
});

describe('a Cancel Soirely never answers (sc-134174, qa #138171)', () => {
  const timers = () => {
    const due: { run: () => void; ms: number }[] = [];
    return {
      due,
      set: (run: () => void, ms: number) => due.push({ run, ms }),
      clear: () => undefined,
    };
  };

  it('ends as one that did not reach Soirely once its time is up', async () => {
    const clock = timers();
    const answer = cancelAnswered(new Promise<void>(() => undefined), clock);
    expect(clock.due.map((d) => d.ms)).toEqual([CANCEL_ANSWER_MS]);

    clock.due[0]!.run();

    const error = await answer.catch((e: unknown) => e);
    expect(cancelRefusal(error)).toBe('offline');
  });

  it('gives up inside the ten seconds, so the countdown carries on with Cancel still there', () => {
    expect(CANCEL_ANSWER_MS).toBeLessThan(10_000);
  });

  it('passes on an answer that comes in time', async () => {
    await expect(cancelAnswered(Promise.resolve(), timers())).resolves.toBeUndefined();
    const refused = new ApiError({ type: 'about:blank', title: '', status: 409, state: 'sent' });
    await expect(cancelAnswered(Promise.reject(refused), timers())).rejects.toBe(refused);
  });
});
