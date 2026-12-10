import { describe, expect, it } from 'vitest';

import { NOTE_SHORTEST, NOTE_TALLEST, noteBoxTallest } from './noteBox.ts';

describe('noteBoxTallest (sc-138190)', () => {
  it('leaves the cap off while the sheet is not yet measured', () => {
    expect(noteBoxTallest(null)).toBeNull();
  });

  it("gives half an iPhone SE's sheet with the keys up", () => {
    expect(noteBoxTallest(390)).toBe(195);
  });

  it('keeps four lines on a sheet on its side', () => {
    expect(noteBoxTallest(120)).toBe(NOTE_SHORTEST);
  });

  it('stops at ten lines on a tall sheet', () => {
    expect(noteBoxTallest(1200)).toBe(NOTE_TALLEST);
  });
});
