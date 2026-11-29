import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { TOOLBAR_BESIDE, toolbarWraps } from './calendarToolbar.ts';

const board = readFileSync(join('src', 'components', 'CalendarBoard.tsx'), 'utf8');
const tablet = board.slice(
  board.indexOf('  ) : (\n    <View\n      style={['),
  board.indexOf('const emptyLine'),
);

describe('the tablet toolbar takes a second row when one cannot hold it (sc-108434)', () => {
  it('wraps where the month group and the view group cannot share the room', () => {
    expect(toolbarWraps({ room: 704, month: 420, view: 300 })).toBe(true);
    expect(toolbarWraps({ room: 704, month: 404, view: 300 - TOOLBAR_BESIDE + 1 })).toBe(true);
  });

  it('stays on one row where they can, to the exact fit', () => {
    expect(toolbarWraps({ room: 872, month: 420, view: 300 })).toBe(false);
    expect(toolbarWraps({ room: 720, month: 400, view: 300 })).toBe(false);
    expect(toolbarWraps({ room: 720, month: 400, view: 300 - TOOLBAR_BESIDE })).toBe(false);
  });

  it('keeps main one row until all three are measured', () => {
    expect(toolbarWraps({ room: 0, month: 420, view: 300 })).toBe(false);
    expect(toolbarWraps({ room: 704, month: 0, view: 300 })).toBe(false);
    expect(toolbarWraps({ room: 704, month: 420, view: 0 })).toBe(false);
  });

  it('puts the month and its stepper first, then Month / Agenda and Show, on either row', () => {
    const month = tablet.indexOf('<MonthName');
    const stepper = tablet.indexOf('{stepper}');
    const view = tablet.indexOf('{viewSwitch}');
    const show = tablet.indexOf('{showButton}');

    expect(month).toBeGreaterThan(-1);
    expect(month).toBeLessThan(stepper);
    expect(stepper).toBeLessThan(view);
    expect(view).toBeLessThan(show);
    expect(tablet).toMatch(/twoRows \? styles\.rows : styles\.row/u);
    expect(tablet).toMatch(/\{!twoRows && <View style=\{styles\.grow\} \/>\}/u);
  });

  it('never draws the month heading on one cut line', () => {
    expect(tablet).toMatch(/<MonthName name=\{monthWords\} size=\{22\} wraps \/>/u);
    expect(tablet).not.toMatch(/<MonthName name=\{monthWords\} size=\{22\} \/>/u);
  });

  it('measures the room and both groups, and decides only off the phone', () => {
    expect(tablet).toMatch(/onLayout=\{measuredAs\('room'\)\}/u);
    expect(tablet).toMatch(/onLayout=\{measuredAs\('month'\)\}/u);
    expect(tablet).toMatch(/onLayout=\{measuredAs\('view'\)\}/u);
    expect(board).toMatch(/const twoRows = !phone && toolbarWraps\(measures\);/u);
  });
});
