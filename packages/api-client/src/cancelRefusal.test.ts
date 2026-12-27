import { NO_ANSWER_MS } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { CANCEL_ANSWER_MS, cancelAnswered, cancelRefusal } from './cancelRefusal.ts';
import { ApiError, ApiUnreachableError } from './problem.ts';

const problem = (status: number, state?: 'sent' | 'cancelled') =>
  new ApiError({ type: 'about:blank', title: '', status, ...(state == null ? {} : { state }) });

describe('a Cancel in the ten seconds that was not answered yes (sc-134174)', () => {
  it('is the connection when Soirely could not be reached', () => {
    expect(cancelRefusal(new ApiUnreachableError(), false)).toBe('offline');
  });

  it('went when Soirely answers that the message has gone', () => {
    expect(cancelRefusal(problem(409, 'sent'), false)).toBe('went');
    expect(cancelRefusal(problem(409), false)).toBe('went');
  });

  it('is stopped after all when an earlier Cancel reached Soirely and its answer was lost', () => {
    expect(cancelRefusal(problem(404), false)).toBe('cancelled');
    expect(cancelRefusal(problem(409, 'cancelled'), false)).toBe('cancelled');
  });

  it('is try again for any other refusal', () => {
    expect(cancelRefusal(problem(500), false)).toBe('retry');
    expect(cancelRefusal(problem(403), false)).toBe('retry');
    expect(cancelRefusal(new Error('Unexpected reply'), false)).toBe('retry');
  });
});

describe('a Cancel whose wait ends once its countdown has run out (sc-151896)', () => {
  it('went, never the connection or try again, since there is no Cancel left to press', () => {
    expect(cancelRefusal(new ApiUnreachableError(), true)).toBe('went');
    expect(cancelRefusal(problem(500), true)).toBe('went');
    expect(cancelRefusal(problem(409, 'sent'), true)).toBe('went');
  });

  it('is still stopped after all when Soirely answers that an earlier Cancel reached it', () => {
    expect(cancelRefusal(problem(404), true)).toBe('cancelled');
    expect(cancelRefusal(problem(409, 'cancelled'), true)).toBe('cancelled');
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
    const answer = cancelAnswered(new Promise<void>(() => undefined), () => false, {
      timers: clock,
    });
    expect(clock.due.map((d) => d.ms)).toEqual([CANCEL_ANSWER_MS]);

    clock.due[0]!.run();

    const error = await answer.catch((e: unknown) => e);
    expect(cancelRefusal(error, false)).toBe('offline');
  });

  it('gives up inside the ten seconds, so the countdown carries on with Cancel still there', () => {
    expect(CANCEL_ANSWER_MS).toBeLessThan(10_000);
  });

  it('waits on for Soirely once its countdown has run out, and stops the message if Soirely says so (qa2 #166521)', async () => {
    const clock = timers();
    let answer = (): void => undefined;
    const cancel = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const waiting = cancelAnswered(cancel, () => true, { timers: clock });

    clock.due[0]!.run();
    await Promise.resolve();
    await Promise.resolve();
    expect(clock.due.map((d) => d.ms)).toEqual([CANCEL_ANSWER_MS, NO_ANSWER_MS - CANCEL_ANSWER_MS]);
    answer();

    await expect(waiting).resolves.toBeUndefined();
  });

  it('says it went once that longer wait also ends unanswered', async () => {
    const clock = timers();
    const waiting = cancelAnswered(new Promise<void>(() => undefined), () => true, {
      timers: clock,
    });

    clock.due[0]!.run();
    await Promise.resolve();
    await Promise.resolve();
    clock.due[1]!.run();

    const error = await waiting.catch((e: unknown) => e);
    expect(cancelRefusal(error, true)).toBe('went');
  });

  it('hands on a yes that comes after that longer wait, since Soirely did stop the message (sc-182335)', async () => {
    const clock = timers();
    let answer = (_: string): void => undefined;
    const cancel = new Promise<string>((resolve) => {
      answer = resolve;
    });
    const heard: string[] = [];
    const waiting = cancelAnswered(cancel, () => true, {
      timers: clock,
      late: (one) => heard.push(one),
    });

    clock.due[0]!.run();
    await Promise.resolve();
    await Promise.resolve();
    clock.due[1]!.run();
    const error = await waiting.catch((e: unknown) => e);
    expect(cancelRefusal(error, true)).toBe('went');
    expect(heard).toEqual([]);

    answer('stopped');
    await cancel;
    await Promise.resolve();

    expect(heard).toEqual(['stopped']);
  });

  it('hands on nothing late when Soirely refuses, or answers before the wait ends', async () => {
    const heard: unknown[] = [];
    const late = (one: unknown) => heard.push(one);
    const clock = timers();
    let refuse = (_: unknown): void => undefined;
    const refused = new Promise<void>((_, reject) => {
      refuse = reject;
    });
    const waiting = cancelAnswered(refused, () => true, { timers: clock, late });
    clock.due[0]!.run();
    await Promise.resolve();
    await Promise.resolve();
    clock.due[1]!.run();
    await waiting.catch(() => undefined);
    refuse(problem(409, 'sent'));
    await refused.catch(() => undefined);
    await Promise.resolve();

    await cancelAnswered(Promise.resolve('in time'), () => true, { timers: timers(), late });

    expect(heard).toEqual([]);
  });

  it('hands on nothing late while its countdown still runs, as Cancel is still there to press', async () => {
    const heard: unknown[] = [];
    const clock = timers();
    let answer = (): void => undefined;
    const cancel = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const waiting = cancelAnswered(cancel, () => false, {
      timers: clock,
      late: (one) => heard.push(one),
    });
    clock.due[0]!.run();
    await waiting.catch(() => undefined);
    answer();
    await cancel;
    await Promise.resolve();

    expect(heard).toEqual([]);
  });

  it('passes on an answer that comes in time', async () => {
    await expect(
      cancelAnswered(Promise.resolve(), () => false, { timers: timers() }),
    ).resolves.toBeUndefined();
    const refused = new ApiError({ type: 'about:blank', title: '', status: 409, state: 'sent' });
    await expect(
      cancelAnswered(Promise.reject(refused), () => false, { timers: timers() }),
    ).rejects.toBe(refused);
  });

  it('hands on a late yes after an early follow-up Cancel timed out (sc-185392)', async () => {
    const clock = timers();
    let over = false;
    let answer = (): void => undefined;
    const cancel = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const heard: void[] = [];
    const waiting = cancelAnswered(cancel, () => over, {
      timers: clock,
      late: (one) => heard.push(one),
      lateAfterShortWait: true,
    });

    clock.due[0]!.run();
    await expect(waiting).rejects.toBeInstanceOf(ApiUnreachableError);
    expect(clock.due.map((d) => d.ms)).toEqual([CANCEL_ANSWER_MS]);
    expect(heard).toEqual([]);

    over = true;
    answer();
    await cancel;

    expect(heard).toEqual([undefined]);
  });
});
