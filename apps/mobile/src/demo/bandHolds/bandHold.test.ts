import { describe, expect, it } from 'vitest';

import {
  CLEARED_GUARD_MS,
  NO_ANSWER_STAND_IN_MS,
  NO_CONNECTION_MS,
  RELOAD_MS,
  REACHED,
  answers,
  callTakes,
  guardOnClear,
  guardWords,
  lastBounds,
  placedIn,
  reachModeOf,
  reachOn,
  recoversByItself,
  reloaded,
  sessionOf,
  triedAgain,
  unanswered,
} from './bandHold.ts';

const LOADED = new Date(2026, 11, 18, 9, 32);

describe('the connection', () => {
  it('answers only with the device connected and Soirely answering', () => {
    expect(answers(REACHED)).toBe(true);
    expect(answers({ device: false, soirely: true })).toBe(false);
    expect(answers({ device: true, soirely: false })).toBe(false);
  });

  it('gives up at once with no connection, and after the stand-in wait when Soirely is silent', () => {
    expect(callTakes(REACHED)).toBe(RELOAD_MS);
    expect(callTakes({ device: false, soirely: true })).toBe(NO_CONNECTION_MS);
    expect(callTakes({ device: true, soirely: false })).toBe(NO_ANSWER_STAND_IN_MS);
  });

  it('opens only with ?reach=on, ?reach=reopen or ?reach=back', () => {
    expect(reachOn('on')).toBe(true);
    expect(reachModeOf('reopen')).toBe('reopen');
    expect(reachModeOf('back')).toBe('back');
    expect(reachOn(undefined)).toBe(false);
    expect(reachOn('off')).toBe(false);
  });

  it('reloads by itself when Soirely answers again only on the journey through Today', () => {
    expect(recoversByItself('on')).toBe(false);
    expect(recoversByItself('reopen')).toBe(true);
  });
});

describe('the session through Today', () => {
  const silent = {
    board: 'reopen' as const,
    reach: { device: true, soirely: false },
    loadedAt: LOADED,
  };
  const now = new Date(2026, 11, 18, 9, 40);

  it('carries the connection and the last load back to Events', () => {
    expect(sessionOf(silent, 'back', now)).toBe(silent);
  });

  it('keeps the board it was opened on, so the Try again board stays manual after a trip through Today', () => {
    const onBoard = sessionOf(null, 'on', LOADED);
    const back = sessionOf(onBoard, 'back', now);

    expect(back.board).toBe('on');
    expect(recoversByItself(back.board)).toBe(false);
  });

  it('starts afresh, loaded now, when a board is opened', () => {
    expect(sessionOf(silent, 'reopen', now)).toEqual({
      board: 'reopen',
      reach: REACHED,
      loadedAt: now,
    });
    expect(sessionOf(silent, 'on', now)).toEqual({ board: 'on', reach: REACHED, loadedAt: now });
  });

  it('starts afresh on the journey through Today coming back with no session to carry', () => {
    expect(sessionOf(null, 'back', now)).toEqual({
      board: 'reopen',
      reach: REACHED,
      loadedAt: now,
    });
  });
});

describe('the band', () => {
  it('comes as of when Soirely last answered', () => {
    expect(unanswered(null, LOADED)).toEqual({ at: LOADED, unanswered: 0 });
  });

  it('keeps its time when another call goes unanswered', () => {
    const band = { at: LOADED, unanswered: 1 };

    expect(unanswered(band, new Date(2026, 11, 18, 9, 40))).toBe(band);
  });

  it('keeps its time after an unanswered Try again, and is said again', () => {
    expect(triedAgain({ at: LOADED, unanswered: 0 }, false)).toEqual({
      at: LOADED,
      unanswered: 1,
    });
  });

  it('goes once Try again is answered', () => {
    expect(triedAgain({ at: LOADED, unanswered: 2 }, true)).toBeNull();
  });
});

describe('a load of the page coming back', () => {
  const band = { at: LOADED, unanswered: 0 };
  const later = new Date(2026, 11, 18, 9, 40);

  it('clears the band once answered, however it started', () => {
    expect(reloaded(band, true, 'pressed', LOADED)).toBeNull();
    expect(reloaded(band, true, 'pulled', LOADED)).toBeNull();
    expect(reloaded(band, true, 'itself', LOADED)).toBeNull();
  });

  it('brings the band as of the last load when the page opened again goes unanswered', () => {
    expect(reloaded(null, false, 'reopened', LOADED)).toEqual(band);
  });

  it('brings the band when a pull to refresh goes unanswered', () => {
    expect(reloaded(null, false, 'pulled', LOADED)).toEqual(band);
    expect(reloaded(band, false, 'pulled', later)).toBe(band);
  });

  it('says the band again after an unanswered Try again', () => {
    expect(reloaded(band, false, 'pressed', later)).toEqual({ at: LOADED, unanswered: 1 });
  });

  it('leaves the band as it was when its own reload goes unanswered', () => {
    expect(reloaded(band, false, 'itself', later)).toBe(band);
  });
});

describe('the area the band leaves (sc-197443)', () => {
  const band = { x: 0, y: 59, width: 402, height: 57 };

  it('is guarded for half a second', () => {
    expect(CLEARED_GUARD_MS).toBe(500);
  });

  it('is where the band last showed, wrapped lines included', () => {
    const wrapped = { ...band, height: 191 };

    expect(lastBounds(band, wrapped)).toEqual(wrapped);
  });

  it('is never the band still measuring its words', () => {
    expect(lastBounds(band, { ...band, height: 0 })).toBe(band);
    expect(lastBounds(null, { ...band, width: 0 })).toBeNull();
  });

  it('keeps the same box when laid out again in the same place', () => {
    expect(lastBounds(band, { ...band })).toBe(band);
  });

  it('is placed in the layer the guard is drawn in', () => {
    expect(placedIn({ x: 20, y: 100, width: 300, height: 57 }, { x: 20, y: 40 })).toEqual({
      x: 0,
      y: 60,
      width: 300,
      height: 57,
    });
  });

  it('is guarded only as a drawn band goes', () => {
    expect(guardOnClear(true, false, band)).toEqual({ at: band, held: 0, open: false });
    expect(guardOnClear(false, true, band)).toBeNull();
    expect(guardOnClear(true, true, band)).toBeNull();
    expect(guardOnClear(true, false, null)).toBeNull();
  });

  it('says in the dock how many taps it ignored and when it takes taps again', () => {
    expect(guardWords({ at: band, held: 0, open: false })).toBe(
      'Where the band was: 0 taps ignored',
    );
    expect(guardWords({ at: band, held: 1, open: false })).toBe(
      'Where the band was: 1 tap ignored',
    );
    expect(guardWords({ at: band, held: 2, open: true })).toBe(
      'Where the band was: open again, 2 taps ignored',
    );
  });
});
