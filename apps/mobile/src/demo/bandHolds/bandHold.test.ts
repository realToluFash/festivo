import { describe, expect, it } from 'vitest';

import {
  NO_ANSWER_STAND_IN_MS,
  NO_CONNECTION_MS,
  RELOAD_MS,
  REACHED,
  answers,
  callTakes,
  heldAcross,
  heldOffset,
  reachOn,
  reloaded,
  triedAgain,
  unanswered,
} from './bandHold.ts';

const LOADED = new Date(2026, 11, 18, 9, 32);

describe('what stays in place as the band comes and goes', () => {
  it('scrolls on by the band’s height as it comes', () => {
    expect(heldOffset(640, 0, 52)).toBe(692);
  });

  it('scrolls back by it as it goes', () => {
    expect(heldOffset(692, 52, 0)).toBe(640);
  });

  it('follows the band as its copy wraps or unwraps', () => {
    expect(heldOffset(692, 52, 118)).toBe(758);
    expect(heldOffset(758, 118, 52)).toBe(692);
  });

  it('stops at the page’s top when the page was scrolled up under the band', () => {
    expect(heldOffset(20, 52, 0)).toBe(0);
  });

  it('leaves a page at its top alone with no band', () => {
    expect(heldOffset(0, 0, 0)).toBe(0);
  });
});

describe('what stays in place as the page changes above its rows with the band', () => {
  const heights = () => new Map([['band', 0]]);

  it('records the line above the rows when first heard, moving nothing', () => {
    const shown = heights();

    expect(heldAcross(640, shown, 'above', 96)).toBe(640);
    expect(shown.get('above')).toBe(96);
  });

  it('scrolls on by the band and the Search is off line together as both come', () => {
    const shown = heights();
    heldAcross(640, shown, 'above', 96);

    const banded = heldAcross(640, shown, 'band', 52);

    expect(heldAcross(banded, shown, 'above', 120)).toBe(716);
  });

  it('scrolls back by both as they go', () => {
    const shown = new Map([
      ['band', 52],
      ['above', 120],
    ]);

    expect(heldAcross(heldAcross(716, shown, 'band', 0), shown, 'above', 96)).toBe(640);
  });

  it('holds by the heights at the text size in use, both ways, at AX4 on an upright phone', () => {
    const shown = heights();
    heldAcross(640, shown, 'above', 168);

    const banded = heldAcross(heldAcross(640, shown, 'band', 191), shown, 'above', 288);

    expect(banded).toBe(640 + 191 + 120);
    expect(heldAcross(heldAcross(banded, shown, 'band', 0), shown, 'above', 168)).toBe(640);
  });

  it('moves nothing when a height is heard again unchanged', () => {
    const shown = new Map([['above', 96]]);

    expect(heldAcross(640, shown, 'above', 96)).toBe(640);
  });
});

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
