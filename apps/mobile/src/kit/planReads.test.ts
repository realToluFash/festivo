import { createConnection, createOfflineWatch } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { planReads } from './planReads.ts';
import { SHARING_KNOWN, type ShareStanding, type ShareStep, stepSharing } from './tableSharing.ts';

type Answer = 'answers' | 'fails';

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Seating with a lost Share: its reads go through the real watch, each reload replacing the read before it. */
function seating() {
  const watch = createOfflineWatch({ connection: createConnection() });
  const reads = planReads();
  const leave = reads.show();
  const answers: ((answer: Answer) => void)[] = [];
  let standing: ShareStanding = { ...SHARING_KNOWN, stage: 'unsure' };
  let version = 0;
  let replace = () => {};
  const step = (next: ShareStep) => {
    standing = stepSharing(standing, next);
  };

  const reload = () => {
    replace();
    const read = reads.begin();
    const began = version;
    const current = () => read.live() && began === version;
    replace = read.replace;
    const load = new Promise<void>((resolve, reject) => {
      answers.push((answer) => (answer === 'answers' ? resolve() : reject(new Error('500'))));
    });
    watch
      .watch(load)
      .then(
        () => {
          if (current()) step({ type: 'read', shared: true });
        },
        () => {
          if (current()) step({ type: 'readFailed' });
        },
      )
      .then(() => {
        if (read.end(current())) step({ type: 'readFailed' });
      });
  };
  watch.setScreen({ loaded: true, reload, pressAnswered: () => {} });

  return {
    reload,
    leave: () => {
      replace();
      leave();
    },
    write: () => {
      version += 1;
    },
    checkStatus: () => {
      step({ type: 'check' });
      reload();
    },
    pull: () => {
      step({ type: 'check' });
      watch.freshen();
    },
    end: async (read: number, answer: Answer) => {
      answers[read]!(answer);
      await settled();
    },
    started: () => answers.length,
    stage: () => standing.stage,
  };
}

describe('a check of the tables’ sharing, by the reads still out (sc-209795)', () => {
  it.each(['answers', 'fails'] as const)(
    'ends a pull that joined a replaced read, when that read %s',
    async (answer) => {
      const screen = seating();
      screen.reload();
      screen.checkStatus();
      await screen.end(1, 'fails');
      expect(screen.stage()).toBe('unsure');

      screen.pull();
      expect(screen.started()).toBe(2);
      expect(screen.stage()).toBe('checking');

      await screen.end(0, answer);
      expect(screen.stage()).toBe('unsure');
    },
  );

  it('waits for the newer read when the replaced one ends first', async () => {
    const screen = seating();
    screen.reload();
    screen.checkStatus();
    await screen.end(0, 'fails');
    expect(screen.stage()).toBe('checking');

    await screen.end(1, 'answers');
    expect(screen.stage()).toBe('known');
  });

  it('ends a pull that joined a read a write has made old', async () => {
    const screen = seating();
    screen.reload();
    screen.write();
    screen.pull();
    await screen.end(0, 'answers');
    expect(screen.stage()).toBe('unsure');
  });

  it('leaves the check to the next Seating once this one has gone', async () => {
    const screen = seating();
    screen.checkStatus();
    screen.leave();
    await screen.end(0, 'fails');
    expect(screen.stage()).toBe('checking');
  });
});
