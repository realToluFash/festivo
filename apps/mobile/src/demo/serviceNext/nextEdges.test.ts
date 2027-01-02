import { describe, expect, it } from 'vitest';

import { linesStay, sightOf } from './nextEdges.ts';

/** A request 217 tall at 500 in a list 600 tall: lines of 82, buttons of 50 from 137. */
const at = (offset: number, tall = 600) =>
  sightOf({
    card: { top: 500, tall: 217 },
    lines: 82,
    row: { top: 69, tall: 50 },
    offset,
    tall,
    gap: 8,
  });

describe('a request’s two buttons', () => {
  it('are whole while they stand between its lines and the list’s end', () => {
    expect(at(101)).toBe('whole');
    expect(at(400)).toBe('whole');
  });

  it('are not there at all while the list’s end cuts them', () => {
    expect(at(100)).toBe('none');
    expect(at(0)).toBe('none');
  });

  it('are not there at all once its own lines would cover them', () => {
    expect(at(561)).toBe('whole');
    expect(at(562)).toBe('none');
  });

  it('come into view whole under lines too tall to stay over them', () => {
    const long = (offset: number) =>
      sightOf({
        card: { top: 500, tall: 535 },
        lines: 400,
        row: { top: 69, tall: 50 },
        offset,
        tall: 420,
        gap: 8,
      });

    expect(long(500)).toBe('none');
    expect(long(599)).toBe('whole');
    expect(long(969)).toBe('whole');
    expect(long(970)).toBe('none');
  });

  it('are not there once they would go under a notice that stays above their lines', () => {
    const under = (offset: number, lines = 82) =>
      sightOf({
        card: { top: 500, tall: 217 },
        lines,
        row: { top: 69, tall: 50 },
        offset,
        tall: 600,
        gap: 8,
        above: 90,
      });

    expect(under(471)).toBe('whole');
    expect(under(472)).toBe('none');
    expect(under(879, 400 + 60)).toBe('whole');
    expect(under(940, 400 + 60)).toBe('none');
  });

  it('are there until the list has been measured', () => {
    expect(at(0, 0)).toBe('whole');
  });
});

it('keeps the lines at the edge only where the buttons fit under them', () => {
  const stay = (lines: number) =>
    linesStay({ lines, row: { top: 0, tall: 50 }, tall: 420, gap: 8 });

  expect(stay(362)).toBe(true);
  expect(stay(363)).toBe(false);
});
