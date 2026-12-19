import { describe, expect, it } from 'vitest';

import {
  NO_ANSWER_STAND_IN_MS,
  NO_CONNECTION_MS,
  RELOAD_MS,
  REACHED,
  answers,
  callTakes,
  reachOn,
  reloaded,
  roomForTop,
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

  it('opens only with ?reach=on', () => {
    expect(reachOn('on')).toBe(true);
    expect(reachOn(undefined)).toBe(false);
    expect(reachOn('off')).toBe(false);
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

describe('room for the top controls', () => {
  it('leaves the page where it was when holding would cover Back and the bell', () => {
    expect(roomForTop(0, 57, 4)).toBe(0);
    expect(roomForTop(4, 61, 4)).toBe(4);
  });

  it('holds when the top controls are already scrolled away', () => {
    expect(roomForTop(320, 377, 4)).toBe(377);
  });

  it('lets the page back as the band goes', () => {
    expect(roomForTop(57, 0, 4)).toBe(0);
    expect(roomForTop(0, 0, 4)).toBe(0);
  });
});
