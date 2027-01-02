import { describe, expect, it } from 'vitest';

import { type Scrolls, holdingOf, scrollsOf, standsOf } from './holds.ts';

describe('telling a hold’s own scrolls from any other', () => {
  const hears = (scrolls: Scrolls, times: number) =>
    Array.from({ length: times }, () => scrolls.heard());

  it('lets a stray scroll by, and hears a run of them', () => {
    const scrolls = scrollsOf();
    scrolls.watches();
    expect(hears(scrolls, 3)).toEqual([false, false, true]);
  });

  it('takes the first scroll after asking as its own, and starts the count again', () => {
    const scrolls = scrollsOf();
    scrolls.watches();
    hears(scrolls, 2);
    scrolls.asked();
    expect(hears(scrolls, 4)).toEqual([false, false, false, true]);
  });

  it('hears nothing before the hold begins, nor while the iPad turns', () => {
    const scrolls = scrollsOf();
    expect(hears(scrolls, 4)).toEqual([false, false, false, false]);
    scrolls.watches();
    scrolls.rests();
    expect(hears(scrolls, 4)).toEqual([false, false, false, false]);
    scrolls.watches();
    expect(hears(scrolls, 3)).toEqual([false, false, true]);
  });

  it('waits a step after a stray, and never adds up strays that come apart', () => {
    const scrolls = scrollsOf();
    expect(scrolls.watches()).toBe(false);
    for (let stray = 0; stray < 4; stray += 1) {
      expect(scrolls.heard()).toBe(false);
      expect([scrolls.watches(), scrolls.watches()]).toEqual([true, false]);
    }
  });

  it('keeps waiting while a slow run goes on, until it is heard', () => {
    const scrolls = scrollsOf();
    scrolls.watches();
    expect([scrolls.heard(), scrolls.watches()]).toEqual([false, true]);
    expect([scrolls.heard(), scrolls.watches()]).toEqual([false, true]);
    expect(scrolls.heard()).toBe(true);
  });

  it('does not wait for the scroll it asked for', () => {
    const scrolls = scrollsOf();
    scrolls.watches();
    scrolls.asked();
    scrolls.heard();
    expect(scrolls.watches()).toBe(false);
  });

  it('stops expecting its own scroll where the list could not move', () => {
    const scrolls = scrollsOf();
    scrolls.watches();
    scrolls.asked();
    scrolls.watches();
    expect(hears(scrolls, 3)).toEqual([false, false, true]);
  });
});

describe('a hold that another ends', () => {
  it('hands its row over once, the first row of the list too', () => {
    const holding = holdingOf();
    expect(holding.letsGo()).toBeNull();
    holding.holds(0);
    expect(holding.row()).toBe(0);
    expect([holding.letsGo(), holding.row(), holding.letsGo()]).toEqual([0, null, null]);
  });
});

describe('a row that stands', () => {
  const steps = (times: number, step: () => boolean) =>
    Array.from({ length: times }, step).lastIndexOf(false) + 1;

  it('is let go once five more steps find it in its place', () => {
    const stands = standsOf();
    expect(steps(6, () => stands(900, 4000, true))).toBe(5);
  });

  it('is counted afresh once a row above it is measured and moves it', () => {
    const stands = standsOf();
    steps(5, () => stands(900, 4000, true));
    expect(stands(940, 4000, false)).toBe(false);
    expect(steps(5, () => stands(980, 4000, true))).toBe(4);
  });

  it('is held while the content changes its height, though it has not moved yet', () => {
    const stands = standsOf();
    steps(5, () => stands(900, 4000, true));
    expect(stands(900, 4012, true)).toBe(false);
    expect(steps(6, () => stands(900, 4012, true))).toBe(4);
  });

  it('is let go where the list ends before the row can reach its place', () => {
    const stands = standsOf();
    expect(steps(6, () => stands(5000, 9000, false))).toBe(5);
  });
});
