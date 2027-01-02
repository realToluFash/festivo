import { describe, expect, it } from 'vitest';

import type { Timers } from './connection.ts';
import {
  READS_AT_ONCE,
  ReadStopped,
  ReadUnanswered,
  createReadGate,
  readFewAtATime,
} from './readFewAtATime.ts';

describe('readFewAtATime', () => {
  it('never has more than two reads out at once, and answers in the order asked', async () => {
    let out = 0;
    let most = 0;
    const read = async (id: string) => {
      out += 1;
      most = Math.max(most, out);
      await new Promise((resolve) => setTimeout(resolve, id === 'b' ? 5 : 1));
      out -= 1;

      return id.toUpperCase();
    };

    expect(await readFewAtATime(['a', 'b', 'c', 'd', 'e'], read)).toEqual([
      'A',
      'B',
      'C',
      'D',
      'E',
    ]);
    expect(most).toBe(READS_AT_ONCE);
  });

  it('starts no more reads once stopped', async () => {
    const asked: string[] = [];
    let stop = false;
    await readFewAtATime(
      ['a', 'b', 'c', 'd'],
      (id) => {
        asked.push(id);
        stop = true;

        return Promise.resolve(id);
      },
      () => stop,
    );

    expect(asked).toEqual(['a']);
  });

  it('fails when a read fails', async () => {
    await expect(
      readFewAtATime(['a', 'b'], (id) =>
        id === 'b' ? Promise.reject(new Error('gone')) : Promise.resolve(id),
      ),
    ).rejects.toThrow('gone');
  });

  it('reads nothing for no ids', async () => {
    expect(await readFewAtATime([], () => Promise.resolve(1))).toEqual([]);
  });
});

describe('createReadGate', () => {
  const later = () => {
    let done = (_: string) => {};
    const promise = new Promise<string>((resolve) => {
      done = resolve;
    });

    return { promise, done: (value: string) => done(value) };
  };

  it('lets no more than two reads out at once, from every caller, and starts the next as one ends', async () => {
    const gate = createReadGate();
    const reads = ['a', 'b', 'c'].map(() => later());
    const started: number[] = [];
    const answers = reads.map((read, index) =>
      gate(() => {
        started.push(index);
        return read.promise;
      }),
    );
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    await settle();

    expect(started).toEqual([0, 1]);
    reads[0]?.done('A');
    expect(await answers[0]).toBe('A');
    await settle();

    expect(started).toEqual([0, 1, 2]);
  });

  it('never starts a read stopped before its turn, and the next takes its place', async () => {
    const gate = createReadGate(1);
    const first = later();
    let stop = false;
    const asked: string[] = [];
    const one = gate(() => {
      asked.push('one');
      return first.promise;
    });
    const two = gate(
      () => {
        asked.push('two');
        return Promise.resolve('two');
      },
      () => stop,
    );
    const three = gate(() => {
      asked.push('three');
      return Promise.resolve('three');
    });
    stop = true;
    first.done('one');

    expect(await one).toBe('one');
    await expect(two).rejects.toBeInstanceOf(ReadStopped);
    expect(await three).toBe('three');
    expect(asked).toEqual(['one', 'three']);
  });

  it('frees its turn when a read fails', async () => {
    const gate = createReadGate(1);

    await expect(gate(() => Promise.reject(new Error('gone')))).rejects.toThrow('gone');
    expect(await gate(() => Promise.resolve('next'))).toBe('next');
  });
  it('lets a read that never answers go once its turn is up, aborts it, and starts the next', async () => {
    let run = () => {};
    const timers: Timers = {
      set: (fire) => {
        run = fire;
        return 1;
      },
      clear: () => {},
    };
    const gate = createReadGate(1, 20_000, timers);
    let aborted = false;
    const silent = gate(
      (signal) =>
        new Promise<string>(() => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
        }),
    );
    let nextStarted = false;
    const after = gate(() => {
      nextStarted = true;
      return Promise.resolve('next');
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(nextStarted).toBe(false);
    run();
    await expect(silent).rejects.toBeInstanceOf(ReadUnanswered);
    expect(aborted).toBe(true);
    expect(await after).toBe('next');
  });

  it('lets a write go at once: the reads out are aborted, none starts until the write is answered, then each is asked again for its caller (qa4 #151533)', async () => {
    const gate = createReadGate();
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const log: string[] = [];
    const tries = new Map<string, number>();
    const read = (name: string) =>
      gate(
        (signal) =>
          new Promise<string>((resolve, reject) => {
            const attempt = (tries.get(name) ?? 0) + 1;
            tries.set(name, attempt);
            log.push(`${name} ${attempt}`);
            if (attempt > 1 || name === 'c') resolve(`${name} answered`);
            signal.addEventListener('abort', () => {
              log.push(`${name} aborted`);
              reject(new Error('aborted'));
            });
          }),
      );
    const answers = [read('a'), read('b'), read('c')];
    await settle();
    expect(log).toEqual(['a 1', 'b 1']);

    const cancel = later();
    const written = gate.write(() => {
      log.push('write');
      return cancel.promise;
    });
    expect(log).toEqual(['a 1', 'b 1', 'a aborted', 'b aborted', 'write']);
    await settle();
    expect(log).toHaveLength(5);

    cancel.done('cancelled');
    expect(await written).toBe('cancelled');
    expect(await Promise.all(answers)).toEqual(['a answered', 'b answered', 'c answered']);
    expect(log.slice(5)).toEqual(['a 2', 'b 2', 'c 1']);
  });

  it('starts reads again once a write has gone unanswered for a turn, the write still out', async () => {
    let run = () => {};
    const timers: Timers = {
      set: (fire) => {
        run = fire;
        return 1;
      },
      clear: () => {},
    };
    const gate = createReadGate(1, 20_000, timers);
    let settled = false;
    void gate
      .write(() => new Promise<string>(() => {}))
      .finally(() => {
        settled = true;
      });
    let started = false;
    const after = gate(() => {
      started = true;
      return Promise.resolve('read');
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(started).toBe(false);
    run();
    expect(await after).toBe('read');
    expect(settled).toBe(false);
  });

  it('starts reads again after a write that fails', async () => {
    const gate = createReadGate(1);

    await expect(gate.write(() => Promise.reject(new Error('refused')))).rejects.toThrow('refused');
    expect(await gate(() => Promise.resolve('next'))).toBe('next');
  });
});
