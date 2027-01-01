import { describe, expect, it } from 'vitest';

import { MAIN, at, tableKey } from './leadEvening.ts';
import {
  type Now,
  answer,
  changeFire,
  checkAgain,
  close,
  fireSuggested,
  notYet,
  openFire,
  read,
  sendStep,
  tick,
} from './leadNow.ts';
import { type StateKey, startOf } from './leadStates.ts';
import { roomOf } from './leadWorld.ts';

const LATER = at('20:17');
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
