import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { placeKept } from './placeKept.ts';

const frame = readFileSync(join('src', 'demo', 'overviewStages', 'StageFrame.tsx'), 'utf8');

const UPRIGHT = { width: 820, height: 1080, content: 1500 };
const ACROSS = { width: 912, height: 740, content: 1280 };

describe('an iPad turned on the Event overview keeps its place (sc-190512)', () => {
  it('draws both ways up through the one frame, and only a phone without it', () => {
    expect(frame).toMatch(/if \(phone\)\s*return \(\s*<>\s*\{page\}\s*\{rootBack\}\s*<\/>\s*\);/u);
    expect(frame.match(/\{page\}/gu)).toHaveLength(2);
    expect(frame.match(/<Landscape\b/gu)).toHaveLength(1);
    expect(frame).toMatch(/uprightTop=\{\s*landscape \? undefined : </u);
  });
});

describe('the place a page keeps through a turn', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const opened = () => {
    const to = vi.fn<(y: number) => void>();
    const place = placeKept();
    place.moves(to);
    place.laidOut(UPRIGHT.width, UPRIGHT.height);
    place.grew(UPRIGHT.width, UPRIGHT.content);
    const turn = ({ width, height, content }: typeof UPRIGHT) => {
      place.scrolled(0, width);
      place.laidOut(width, height);
      place.scrolled(0, width);
      place.grew(width, content);
      vi.runAllTimers();
    };

    return { to, place, turn };
  };

  it('goes back to where it was, though the resize had cut the scroll short', () => {
    const { to, place, turn } = opened();
    place.scrolled(200, UPRIGHT.width);
    turn(ACROSS);
    expect(to).toHaveBeenLastCalledWith(200);
    turn(UPRIGHT);
    expect(to).toHaveBeenLastCalledWith(200);
  });

  it('remembers it past a way up that shows the whole page', () => {
    const { to, place, turn } = opened();
    place.scrolled(200, UPRIGHT.width);
    turn({ ...ACROSS, content: ACROSS.height });
    expect(to).toHaveBeenLastCalledWith(0);
    place.scrolled(0, ACROSS.width);
    turn(UPRIGHT);
    expect(to).toHaveBeenLastCalledWith(200);
  });

  it('follows a scroll made after the turn, by hand or by a screen reader', () => {
    const { to, place, turn } = opened();
    place.scrolled(200, UPRIGHT.width);
    turn(ACROSS);
    place.scrolled(90, ACROSS.width);
    turn(UPRIGHT);
    expect(to).toHaveBeenLastCalledWith(90);
  });

  it('leaves the page alone once it is touched, and on its first drawing', () => {
    const { to, place } = opened();
    vi.runAllTimers();
    expect(to).not.toHaveBeenCalled();
    place.scrolled(200, UPRIGHT.width);
    place.laidOut(ACROSS.width, ACROSS.height);
    place.touched();
    vi.runAllTimers();
    expect(to).not.toHaveBeenCalled();
  });
});
