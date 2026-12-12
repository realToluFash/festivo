import type { Seating } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { seatingSend } from './seatingSend.ts';

const THEIRS: Seating = { measurementSystem: 'metric', plan: null };

function screen(offline = false) {
  const said: string[] = [];
  const now = { offline };
  const opened = seatingSend();
  const on = {
    offline: () => now.offline,
    adopt: (seating: Seating) => said.push(`adopt ${seating.measurementSystem}`),
    reread: () => said.push('reread'),
  };
  const door = {
    send: (
      write: () => Promise<{ seating: Seating }>,
      done: () => void,
      failed: (error: unknown) => void,
    ) => opened.send(on, write, done, failed),
    busy: opened.busy,
  };

  return { said, now, door };
}

const settle = async () => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
};

describe('a change to the seating plan (sc-5034)', () => {
  it('is sent online, and its plan is adopted', async () => {
    const { said, door } = screen();

    const went = door.send(
      () => Promise.resolve({ seating: THEIRS }),
      () => said.push('done'),
      () => said.push('failed'),
    );
    await settle();

    expect(went).toBe(true);
    expect(said).toEqual(['adopt metric', 'done']);
  });

  it('is refused offline, Undo included: nothing is sent', async () => {
    const { said, door } = screen(true);
    let writes = 0;

    const went = door.send(
      () => {
        writes += 1;
        return Promise.resolve({ seating: THEIRS });
      },
      () => said.push('done'),
      () => said.push('failed'),
    );
    await settle();

    expect([went, writes, said]).toEqual([false, 0, []]);
  });

  it('is sent again once the connection is back', async () => {
    const { said, now, door } = screen(true);
    const write = () => Promise.resolve({ seating: THEIRS });

    door.send(
      write,
      () => said.push('done'),
      () => undefined,
    );
    now.offline = false;
    door.send(
      write,
      () => said.push('done'),
      () => undefined,
    );
    await settle();

    expect(said).toEqual(['adopt metric', 'done']);
  });

  it('reads the plan again when it is refused', async () => {
    const { said, door } = screen();

    door.send(
      () => Promise.reject(new Error('taken')),
      () => said.push('done'),
      () => said.push('failed'),
    );
    await settle();

    expect(said).toEqual(['failed', 'reread']);
  });

  it('goes one at a time', async () => {
    const { door } = screen();
    let writes = 0;
    const write = () => {
      writes += 1;
      return Promise.resolve({ seating: THEIRS });
    };

    door.send(
      write,
      () => undefined,
      () => undefined,
    );
    expect(door.busy()).toBe(true);
    expect(
      door.send(
        write,
        () => undefined,
        () => undefined,
      ),
    ).toBe(false);
    await settle();

    expect([writes, door.busy()]).toEqual([1, false]);
  });
});
