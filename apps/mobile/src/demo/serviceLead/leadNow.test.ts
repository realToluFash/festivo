import { describe, expect, it } from 'vitest';

import { GARDEN, MAIN, at, tableKey } from './leadEvening.ts';
import {
  type Now,
  answer,
  available,
  changeFire,
  checkAgain,
  close,
  comeBack,
  dropOffline,
  fireSuggested,
  move,
  notNow,
  notYet,
  openFire,
  pause,
  read,
  readsNow,
  sendStep,
  shownOf,
  threshold,
  tick,
} from './leadNow.ts';
import { type StateKey, startOf } from './leadStates.ts';
import { requestTaken } from './leadTurns.ts';
import { alertsOf, boardOf, goingOf, roomOf } from './leadWorld.ts';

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

describe('while a step has no answer', () => {
  const unknown = (state: StateKey, step: 'start' | 'fire' | 'next' | 'end') =>
    read(answer(sendStep(from(state), step), LATER));
  const NEXT = unknown('next-lost', 'next');
  const queueOf = (now: Now) =>
    boardOf(shownOf(now))
      .sections.find(({ id }) => id === GARDEN.id)
      ?.places.map(({ key }) => key);
  const alertOf = (now: Now, kind: string) =>
    alertsOf(shownOf(now), LATER).find((alert) => alert.kind === kind);

  it('shows a move, a pause, a dish back and a request taken, and not the step', () => {
    let now = move(NEXT, GARDEN.id, tableKey(10), 'forward');
    expect(queueOf(now)).toEqual([10, 9, 11].map(tableKey));
    now = pause(now, 'tray.chidi', LATER);
    expect(alertOf(now, 'paused')).toMatchObject({ tray: 'tray.chidi' });
    now = available(now);
    expect(alertOf(now, 'runOut')).toBeUndefined();
    now = threshold(now, 'dessert', 1);
    expect(shownOf(now).suggestAt.dessert).toBe(80);
    now = { ...now, server: requestTaken(now.server, LATER) };
    expect(shownOf(now).requests[0]?.takenBy?.name).toContain('Chidi');

    expect([now.sent?.stage, now.server.course, shownOf(now).course]).toEqual([
      'unknown',
      'dessert',
      MAIN,
    ]);
    const found = read(checkAgain(now));
    expect([found.result?.kind, shownOf(found)]).toEqual(['found', now.server]);
  });

  it.each([
    ['start-lost', 'start'],
    ['lost-fired', 'fire'],
    ['lost-partly', 'fire'],
    ['next-lost', 'next'],
    ['end-lost', 'end'],
  ] as const)('gives away nothing of what it did, %s', (state, step) => {
    const was = from(state);
    const lost = answer(sendStep(was, step), LATER);

    expect(lost.server).not.toEqual(was.server);
    expect(shownOf(lost)).toEqual(was.server);
    expect(goingOf(shownOf(lost), LATER)).toEqual(goingOf(was.server, LATER));
  });

  it('keeps the whole page as last read once the connection goes, and no longer', () => {
    const off = dropOffline(NEXT, LATER);
    const taken = { ...off, server: requestTaken(off.server, LATER) };
    expect(shownOf(taken)).toEqual(shownOf(NEXT));

    const back = comeBack(taken);
    expect(shownOf(back).requests).toEqual(taken.server.requests);
    expect(shownOf(back).course).toBe(MAIN);
  });
});

it('shows what is done after a sheet that was behind the room is left', () => {
  const now = move(close(from('fire-nothing')), GARDEN.id, tableKey(10), 'forward');

  expect(shownOf(now)).toBe(now.server);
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
