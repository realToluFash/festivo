import { describe, expect, it } from 'vitest';

import type { BandRoom } from '../routes/app/bandRoom.ts';
import { nextBarSteps } from './phoneBar.ts';

/** "Ire Events" in the bar's name: 76 px whole, 52 px as "Ire Ev…". */
function now(room: number, frees: number): BandRoom {
  return { room, need: 52, whole: 76, frees };
}

describe('nextBarSteps (sc-171004)', () => {
  it('takes Assistant’s word first where the name is short of six characters', () => {
    expect(nextBarSteps(0, now(30, 76), [], 0)).toBe(1);
  });

  it('keeps every word where the name shows whole', () => {
    expect(nextBarSteps(0, now(80, 76), [], 0)).toBe(0);
  });

  it('takes Assistant’s word where that shows a cut name whole', () => {
    expect(nextBarSteps(0, now(60, 30), [], 0)).toBe(1);
  });

  it('starts a bar with no Assistant at Menu’s word, and keeps it where the name fits', () => {
    expect(nextBarSteps(1, now(80, 42), [0], 1)).toBe(1);
  });

  it('gives a bar with no Assistant Menu’s word next, never going back past its start', () => {
    expect(nextBarSteps(1, now(30, 42), [0], 1)).toBe(2);
  });

  it('takes the mark only after Menu’s word', () => {
    expect(nextBarSteps(2, now(40, 27), [0, 42], 1)).toBe(3);
  });

  it('gives the mark back first, where putting it back still shows the name whole', () => {
    expect(nextBarSteps(3, now(76 + 27 + 4, 0), [0, 42, 27], 1)).toBe(2);
  });

  it('keeps a step where giving it back would cut the name again', () => {
    expect(nextBarSteps(3, now(90, 0), [0, 42, 27], 1)).toBe(3);
  });
});
