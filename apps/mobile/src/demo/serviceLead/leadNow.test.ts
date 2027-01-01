import { describe, expect, it } from 'vitest';

import { MAIN, at, tableKey } from './leadEvening.ts';
import {
  type Now,
  answer,
  changeFire,
  checkAgain,
  close,
  comeBack,
  dropOffline,
  fireSuggested,
  notNow,
  notYet,
  openFire,
  read,
  readsNow,
  sendStep,
  shownOf,
  tick,
} from './leadNow.ts';
import { type StateKey, startOf } from './leadStates.ts';
import { roomOf } from './leadWorld.ts';

const LATER = at('20:17');
const DROPPED = at('20:16');
const from = (state: StateKey) => startOf(state).now;
const firedAt = (now: Now, table: number) =>
  roomOf(now.server).tables.find(({ key }) => key === tableKey(table))?.fired[MAIN];

describe('a step that is sent', () => {
  const sent = sendStep(from('fire'), 'fire');

  it.each([
    ['another press', (now: Now) => sendStep(now, 'fire')],
    ['another step', (now: Now) => sendStep(now, 'next')],
    ['another course', (now: Now) => changeFire(now, { course: 'dessert' })],
    ['a table', (now: Now) => tick(now, tableKey(7))],
    ['opening Fire', openFire],
    ['the suggestion', fireSuggested],
    ['putting the suggestion off', (now: Now) => notYet(now, LATER)],
    ['Check again', checkAgain],
    ['closing', close],
  ])('is not changed by %s', (_, does) => {
    expect(does(sent)).toBe(sent);
  });

  it('is sent once more by nothing that reads', () => {
    let now = answer(sendStep(from('lost-read-fails'), 'fire'), LATER);
    const failsAgain = () => {
      now = read(now);
      expect([now.sent?.stage, firedAt(now, 7)]).toEqual(['unknown', undefined]);
      now = checkAgain(now);
      expect(checkAgain(now)).toBe(now);
    };
    failsAgain();
    failsAgain();
    now = read(now);

    expect([now.sent, now.result, firedAt(now, 7)]).toEqual([null, null, undefined]);
  });
});

describe('a connection that drops', () => {
  it.each([
    ['fire', 'fire', true],
    ['fire-refused', 'fire', false],
  ] as const)('takes the answer with it, %s', (state, step, done) => {
    const lost = answer(dropOffline(sendStep(from(state), step), DROPPED), LATER);
    expect([lost.sent?.stage, lost.result, readsNow(lost)]).toEqual(['checking', null, true]);

    const unread = read(lost);
    expect([unread.sent?.stage, unread.kept]).toEqual(['unknown', lost.kept]);
    expect(checkAgain(unread)).toBe(unread);

    const found = read(checkAgain(comeBack(unread)));
    expect([found.sent, found.result?.kind ?? null]).toEqual([null, done ? 'found' : null]);
    expect(firedAt(found, 7) != null).toBe(done);
  });

  it('loses an answer even when it is back before one was due', () => {
    const back = comeBack(dropOffline(sendStep(from('fire'), 'fire'), DROPPED));

    expect(answer(back, LATER).sent?.stage).toBe('checking');
  });

  it('fails a read, and leaves the room as it was last read', () => {
    const checking = answer(sendStep(from('start-lost'), 'start'), LATER);
    const unread = read(dropOffline(checking, LATER));

    expect(unread.sent?.stage).toBe('unknown');
    expect(shownOf(unread).phase).toBe('notStarted');
  });

  it.each([
    ['Not now', 'prompt', notNow],
    ['Not yet', 'suggested', (now: Now) => notYet(now, LATER)],
    ['firing what is suggested', 'suggested', fireSuggested],
  ] as const)('leaves %s with nothing to do', (_, state, does) => {
    const now = dropOffline(from(state), LATER);

    expect(does(now)).toBe(now);
  });
});
