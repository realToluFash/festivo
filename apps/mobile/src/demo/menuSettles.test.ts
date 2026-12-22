import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Anchor } from '../components/Summary.tsx';
import {
  FOLLOW_TRIES,
  SETTLE_EVERY_MS,
  SETTLE_TRIES,
  SHEET_AFTER_MS,
  hasSettled,
  openOnceSettled,
  settleSheetLater,
  sheetSettledAtFirst,
} from './menuSettles.ts';

const at = (x: number, y: number, width: number): Anchor => ({ x, y: y + 44, width, top: y });
const UNDER = at(280, 212, 96);
const NOT_LAID_OUT = at(0, 0, 0);
const AT_THE_TOP = at(280, 0, 96);

function shownAfter(place: ReturnType<typeof vi.fn>, shown: Anchor | null): Anchor | null {
  return place.mock.calls.reduce<Anchor | null>((now, [next]) => {
    return typeof next === 'function' ? (next as (was: Anchor | null) => Anchor | null)(now) : next;
  }, shown);
}

function button(...measures: (Anchor | null)[]) {
  let i = 0;
  return (then: (now: Anchor | null) => void) =>
    then(measures[Math.min(i++, measures.length - 1)]!);
}

describe('a demo state that opens its menu by itself', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('settles only on two agreeing measures of a laid-out button', () => {
    expect(hasSettled(NOT_LAID_OUT, NOT_LAID_OUT)).toBe(false);
    expect(hasSettled(null, UNDER)).toBe(false);
    expect(hasSettled(at(280, 412, 96), UNDER)).toBe(false);
    expect(hasSettled(UNDER, UNDER)).toBe(true);
  });

  it('waits while the button is not laid out or still sliding in, then opens under it', () => {
    const open = vi.fn();
    openOnceSettled(button(NOT_LAID_OUT, null, at(280, 412, 96), UNDER, UNDER), open, 700);
    vi.advanceTimersByTime(700 + 3 * SETTLE_EVERY_MS);
    expect(open).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SETTLE_EVERY_MS);
    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith(UNDER);
  });

  it('opens on the last measure once the tries run out, if the button has a width', () => {
    const open = vi.fn();
    let y = 0;
    openOnceSettled((then) => then(at(280, (y += 10), 96)), open, 700);
    vi.advanceTimersByTime(700 + SETTLE_TRIES * SETTLE_EVERY_MS);
    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith(at(280, SETTLE_TRIES * 10, 96));
  });

  it('never opens on a button that was never laid out', () => {
    const open = vi.fn();
    openOnceSettled(button(NOT_LAID_OUT), open, 700);
    vi.advanceTimersByTime(700 + 2 * SETTLE_TRIES * SETTLE_EVERY_MS);
    expect(open).not.toHaveBeenCalled();
  });

  it('stops measuring once the screen is left', () => {
    const open = vi.fn();
    const measure = vi.fn(button(NOT_LAID_OUT, UNDER, UNDER));
    const leave = openOnceSettled(measure, open, 700);
    vi.advanceTimersByTime(700);
    leave();
    vi.advanceTimersByTime(SETTLE_TRIES * SETTLE_EVERY_MS);
    expect(measure).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });

  it('follows its button once open, when it settles somewhere else', () => {
    const place = vi.fn();
    openOnceSettled(button(AT_THE_TOP, AT_THE_TOP, AT_THE_TOP, UNDER, UNDER), place, 700);
    vi.advanceTimersByTime(700 + 2 * SETTLE_EVERY_MS);
    expect(shownAfter(place, null)).toEqual(AT_THE_TOP);
    vi.advanceTimersByTime(2 * SETTLE_EVERY_MS);
    expect(shownAfter(place, null)).toEqual(UNDER);
  });

  it('does not open again a menu that was closed before its button moved', () => {
    const place = vi.fn();
    openOnceSettled(button(AT_THE_TOP, AT_THE_TOP, UNDER, UNDER), place, 700);
    vi.advanceTimersByTime(700 + FOLLOW_TRIES * SETTLE_EVERY_MS);
    const moved = place.mock.calls.at(-1)?.[0] as (was: Anchor | null) => Anchor | null;
    expect(moved(null)).toBeNull();
  });

  it('keeps looking when a measure never answers', () => {
    const place = vi.fn();
    let i = 0;
    openOnceSettled(
      (then) => {
        i += 1;
        if (i > 2) then(UNDER);
      },
      place,
      700,
    );
    vi.advanceTimersByTime(700 + 3 * SETTLE_EVERY_MS);
    expect(place).toHaveBeenCalledWith(UNDER);
  });

  it('stops following in the end', () => {
    const measure = vi.fn(button(UNDER));
    openOnceSettled(measure, vi.fn(), 700);
    vi.advanceTimersByTime(700 + 2 * FOLLOW_TRIES * SETTLE_EVERY_MS);
    expect(measure).toHaveBeenCalledTimes(FOLLOW_TRIES);
  });
});

const source = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), 'utf8');

describe('a phone sheet a demo state opens by itself', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits on a phone and is ready at once off one', () => {
    expect(sheetSettledAtFirst(true)).toBe(false);
    expect(sheetSettledAtFirst(false)).toBe(true);
  });

  it('opens after the wait, not before', () => {
    const settle = vi.fn();
    settleSheetLater(false, settle);
    vi.advanceTimersByTime(SHEET_AFTER_MS - 1);
    expect(settle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(settle).toHaveBeenCalledOnce();
  });

  it('does not open once the screen has gone', () => {
    const settle = vi.fn();
    settleSheetLater(false, settle)?.();
    vi.advanceTimersByTime(SHEET_AFTER_MS);
    expect(settle).not.toHaveBeenCalled();
  });

  it('does nothing more once settled', () => {
    const settle = vi.fn();
    expect(settleSheetLater(true, settle)).toBeUndefined();
    vi.advanceTimersByTime(SHEET_AFTER_MS);
    expect(settle).not.toHaveBeenCalled();
  });

  it('is the hook the screens use', () => {
    const hook = source('menuSettles.ts');
    expect(hook).toContain('useState(sheetSettledAtFirst(phone))');
    expect(hook).toContain('settleSheetLater(settled, () => setSettled(true))');
  });

  it.each([
    ['MessagesScreen.tsx', ['m.picking', 'm.inserting === true', 'm.filtering', 'stop.menu']],
    ['Preview.tsx', ['as.choosing']],
  ])('gates every sheet %s opens by itself on the wait', (file, sheets) => {
    const screen = source('messages', file);
    for (const sheet of sheets) {
      const open = screen.split('\n').find((line) => line.includes(`open={${sheet} &&`));
      expect(open, sheet).toMatch(/\(phone \? sheetSettled : \w+ != null\)\}$/);
    }
    expect(screen).not.toMatch(/phone \|\|/);
  });
});
