import { describe, expect, it } from 'vitest';

import { sightOf } from './nextEdges.ts';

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

  it('are there until the list has been measured', () => {
    expect(at(0, 0)).toBe('whole');
  });
});
