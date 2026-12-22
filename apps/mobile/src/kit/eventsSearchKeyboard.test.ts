import { describe, expect, it } from 'vitest';

import { barAwayForSearch, editToFollow, searchRest } from './eventsSearchKeyboard.ts';

describe('The bottom navigation while Search is typed in (sc-201410, sc-201460)', () => {
  it('hides on an Android phone while Search has the keyboard', () => {
    expect(barAwayForSearch('android', true, true)).toBe(true);
  });

  it('is there with the keyboard down', () => {
    expect(barAwayForSearch('android', true, false)).toBe(false);
  });

  it('stays on an iPhone and on a tablet', () => {
    expect(barAwayForSearch('ios', true, true)).toBe(false);
    expect(barAwayForSearch('android', false, true)).toBe(false);
  });

  it('uses the full screen for the portrait-only product interaction', () => {
    expect(barAwayForSearch('android', true, true, { width: 360, height: 640 })).toBe(true);
    expect(barAwayForSearch('android', true, true, { width: 640, height: 360 })).toBe(false);
  });
});

describe('What brings Search back as it is typed in (sc-201460)', () => {
  it('is each change of the query on a phone on its side', () => {
    expect(editToFollow('luc', { width: 640, height: 360 })).toBe('luc');
  });

  it('is nothing upright, where the list stays as it was scrolled', () => {
    expect(editToFollow('luc', { width: 360, height: 640 })).toBeNull();
  });
});

describe('Where Search rests while it is typed in (sc-201410)', () => {
  it('goes to the top of the list, the gap above it, with room to get there', () => {
    expect(searchRest(300, 18, { y: 24, height: 616 }, 341)).toEqual({
      to: 282,
      minHeight: 282 + 616,
      covered: 24 + 616 - 341,
    });
  });

  it('has the same gap on its side, where the keyboard leaves a short strip', () => {
    expect(searchRest(120, 18, { y: 24, height: 336 }, 121)).toEqual({
      to: 102,
      minHeight: 102 + 336,
      covered: 24 + 336 - 121,
    });
  });

  it('has nothing covered where the window has shrunk above the keyboard', () => {
    expect(searchRest(300, 18, { y: 24, height: 317 }, 341).covered).toBe(0);
  });

  it('leaves enough scroll room when a shorter keyboard grows the viewport', () => {
    const fullHeight = 616;
    const before = searchRest(218, 18, { y: 24, height: 366 }, 390, fullHeight);
    const after = searchRest(218, 18, { y: 24, height: 416 }, 440, fullHeight);

    expect(before.minHeight - 416).toBeGreaterThanOrEqual(before.to);
    expect(before.minHeight - fullHeight).toBe(before.to);
    expect(after).toEqual(before);
  });

  it('never scrolls above the top of the list', () => {
    expect(searchRest(4, 18, { y: 24, height: 616 }, 341).to).toBe(0);
  });
});
