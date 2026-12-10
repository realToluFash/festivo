import { describe, expect, it } from 'vitest';

import { READS_AT_ONCE, readFewAtATime } from './readFewAtATime.ts';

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
