import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { heldAcross } from '../../components/heldOffset.ts';
import {
  NO_ANSWER_STAND_IN_MS,
  NO_CONNECTION_MS,
  RELOAD_MS,
  REACHED,
  answers,
  callTakes,
  reachOn,
  reloaded,
  type ScrollTo,
  roomForTop,
  roomyScroll,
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
  // Back and the bell's row runs from 4 to 48 on a phone.
  const ROW_END = 48;

  it('leaves the page where it was when holding would cover Back and the bell', () => {
    expect(roomForTop(0, 57, ROW_END)).toBe(0);
    expect(roomForTop(4, 61, ROW_END)).toBe(4);
  });

  it('leaves the page where it was while any of their row still shows', () => {
    expect(roomForTop(5, 62, ROW_END)).toBe(5);
    expect(roomForTop(20, 77, ROW_END)).toBe(20);
    expect(roomForTop(47, 104, ROW_END)).toBe(47);
  });

  it('holds once the row is scrolled away', () => {
    expect(roomForTop(48, 105, ROW_END)).toBe(105);
    expect(roomForTop(320, 377, ROW_END)).toBe(377);
  });

  it('always holds with no top row, as in landscape', () => {
    expect(roomForTop(0, 57, null)).toBe(57);
  });

  it('lets the page back as the band goes', () => {
    expect(roomForTop(57, 0, ROW_END)).toBe(0);
    expect(roomForTop(0, 0, ROW_END)).toBe(0);
  });
});

/** The band's hold in `useBandHold`, step for step: the guard below keeps the two alike. */
function bandHold(scroll: { readonly current: ScrollTo | null }) {
  const offset = { current: 0 };
  const heights = new Map([['band', 0]]);

  return {
    scrolled(y: number) {
      offset.current = y;
    },
    band(height: number) {
      const y = heldAcross(offset.current, heights, 'band', height);
      if (y === offset.current || scroll.current == null) return;
      offset.current = y;
      scroll.current.scrollTo({ y, animated: false });
    },
  };
}

function page(y: number, topEnd: number | null) {
  const view = {
    y,
    moves: [] as number[],
    scrollTo(to: { y?: number }) {
      view.y = to.y ?? 0;
      view.moves.push(view.y);
    },
  };
  const at = { current: y };
  const hold = bandHold(roomyScroll({ current: view }, at, () => topEnd));
  const scrolled = (to: number) => {
    view.y = to;
    at.current = to;
    hold.scrolled(to);
  };
  scrolled(y);

  return { view, hold, scrolled };
}

describe('the hold through room for the top controls', () => {
  it('leaves a page at its top where it is as the band comes and goes', () => {
    const { view, hold } = page(0, 48);

    hold.band(57);
    hold.band(0);

    expect(view.moves.every((y) => y === 0)).toBe(true);
    expect(view.y).toBe(0);
  });

  it('leaves a page scrolled part way past Back where it is, and puts it back there', () => {
    const { view, hold } = page(20, 48);

    hold.band(57);
    expect(view.y).toBe(20);
    hold.band(0);
    expect(view.y).toBe(20);
  });

  it('holds a page scrolled past Back, and lets it back as the band goes', () => {
    const { view, hold } = page(320, 48);

    hold.band(57);
    expect(view.moves).toEqual([377]);
    hold.band(0);
    expect(view.moves).toEqual([377, 320]);
  });

  it('follows the user’s scroll, so a page scrolled away from its top holds', () => {
    const { view, hold, scrolled } = page(0, 48);

    scrolled(320);
    hold.band(57);

    expect(view.y).toBe(377);
  });
});

describe('the wiring', () => {
  const source = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8');

  it('holds the page as the test above does: through scroll.current, as it is at each hold, and its scrollTo', () => {
    const hook = source('../../components/OfflineScrollHold.tsx');

    expect(hook).not.toMatch(/=\s*scroll\.current\b(?!\s*==)/);
    expect(hook).toContain(
      'if (y === offset.current || scroll.current == null) return;\n      offset.current = y;\n      scroll.current.scrollTo({ y, animated: false });',
    );
  });

  it('gives the hold the roomy scroll, and keeps it up to date with the page’s own scroll', () => {
    const summary = source('../settings/SummaryPage.tsx');

    expect(summary).toContain('useBandHold(roomy,');
    expect(summary).toContain('at.current = event.nativeEvent.contentOffset.y;');
    expect(summary).toContain('<View style={styles.top} onLayout={topRowLaid}>');
  });
});
