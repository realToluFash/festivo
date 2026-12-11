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
});
