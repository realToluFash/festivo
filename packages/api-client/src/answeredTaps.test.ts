import { describe, expect, it } from 'vitest';

import { answeredTaps } from './answeredTaps.ts';
import { type KeptServiceTap, keptServiceTap } from './serviceTapQueue.ts';

function tap(key: string): KeptServiceTap {
  return keptServiceTap(
    'e1',
    { kind: 'sendBack', plateId: 'p1', reason: 'dropped' },
    { plates: { p1: 'served' } },
    key,
    new Date('2027-03-06T19:00:00Z'),
  );
}

function heldOpen<T>(answer: T) {
  let land: (value: T) => void = () => undefined;
  let fail: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((resolve, reject) => {
    land = resolve;
    fail = reject;
  });

  return { fetch: () => promise, land: () => land(answer), fail: () => fail(new Error('down')) };
}

function tracked() {
  const heard: string[][] = [];
  const answers = answeredTaps((taps) => heard.push(taps.map((one) => one.key)));

  return { answers, shown: () => heard.at(-1) ?? [] };
}

describe('answered taps', () => {
  it('holds an accepted tap until a read that started after the answer lands', async () => {
    const { answers, shown } = tracked();
    answers.answered([tap('a')]);
    expect(shown()).toEqual(['a']);

    const after = heldOpen('floor');
    const reading = answers.read(after.fetch);
    expect(shown()).toEqual(['a']);

    after.land();
    expect(await reading).toBe('floor');
    expect(shown()).toEqual([]);
  });

  it('keeps it through a read already on its way when the server answered', async () => {
    const { answers, shown } = tracked();
    const before = heldOpen('floor');
    const reading = answers.read(before.fetch);

    answers.answered([tap('a')]);
    before.land();
    await reading;

    expect(shown()).toEqual(['a']);
  });

  it('keeps it through a read after the answer that fails, until one succeeds', async () => {
    const { answers, shown } = tracked();
    answers.answered([tap('a')]);
    const failing = heldOpen('floor');
    const reading = answers.read(failing.fetch);

    failing.fail();
    await expect(reading).rejects.toThrow('down');
    expect(shown()).toEqual(['a']);

    await answers.read(() => Promise.resolve('floor'));
    expect(shown()).toEqual([]);
  });

  it('lets go only of the taps answered before the read started', async () => {
    const { answers, shown } = tracked();
    answers.answered([tap('a')]);
    const read = heldOpen('floor');
    const reading = answers.read(read.fetch);
    answers.answered([tap('b')]);

    read.land();
    await reading;

    expect(shown()).toEqual(['b']);
  });
});
