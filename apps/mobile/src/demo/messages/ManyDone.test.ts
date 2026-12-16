import { describe, expect, it } from 'vitest';

import { type Action, type Messages, reduce, sectionsOf, startOf } from './MessagesModel.ts';
import { readsOnly } from './NoticeStates.ts';

function run(m: Messages, ...actions: Action[]): Messages {
  return actions.reduce(reduce, m);
}

const parking = { kind: 'many', key: 'parking' } as const;

describe('a message to many marked done and waiting (sc-3976, AC 23)', () => {
  it('opens a message to many with Not reached in Needs you', () => {
    const m = startOf('manyNeedsYou', false);

    expect(m.open).toEqual(parking);
    expect(sectionsOf(m).needs).toContainEqual(parking);
    expect(sectionsOf(m).done).not.toContainEqual(parking);
  });

  it('moves it to the top of Done, and back to Needs you on Mark as waiting', () => {
    const done = run(startOf('manyNeedsYou', false), { type: 'markManyDone', key: 'parking' });

    expect(done.manyDone.parking).toBe('09:41');
    expect(sectionsOf(done).needs).not.toContainEqual(parking);
    expect(sectionsOf(done).done[0]).toEqual(parking);

    const waiting = run(done, { type: 'markManyWaiting', key: 'parking' });

    expect(waiting.manyDone).toEqual({});
    expect(sectionsOf(waiting).needs).toContainEqual(parking);
  });

  it('opens marked done, in Done, at 10:05', () => {
    const m = startOf('manyDone', false);

    expect(m.manyDone).toEqual({ parking: '10:05' });
    expect(sectionsOf(m).done[0]).toEqual(parking);
  });

  it('opens marked done for a read-only member, who can mark nothing', () => {
    const m = startOf('manyDoneReadOnly', false);

    expect(readsOnly(m)).toBe(true);
    expect(m.manyDone).toEqual({ parking: '10:05' });
    expect(sectionsOf(m).done[0]).toEqual(parking);
    expect(run(m, { type: 'markManyWaiting', key: 'parking' }).manyDone).toEqual({
      parking: '10:05',
    });
  });

  it('leaves the guests’ Done as it was', () => {
    const m = run(startOf('manyNeedsYou', false), { type: 'markManyDone', key: 'parking' });

    expect(m.done).toEqual([]);
  });
});
