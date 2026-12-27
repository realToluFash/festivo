import { describe, expect, it } from 'vitest';

import { COLS, courseCells, personCells, ranOutCells, summaryOf } from './HowServiceWentModel.ts';
import { pairsOf, personPairs, rowLabel } from './howServiceWentLayout.ts';

const night = summaryOf('populated');

describe('a row as its own block', () => {
  it('pairs each heading after the first with its figure', () => {
    const starter = night.courses[0];
    expect(starter && pairsOf(COLS.courses, courseCells(starter))[0]).toEqual({
      label: 'Fired at',
      value: '19:40',
    });
  });

  it('gives a person no Median wait', () => {
    const mei = night.sections[0]?.people[0];
    const labels = mei ? personPairs(personCells(mei)).map((p) => p.label) : [];
    expect(labels).toEqual([
      'Tables',
      'Guests served',
      'Trays',
      'Requests done',
      'Requests declined',
    ]);
  });
});

describe('a table row read out', () => {
  it('pairs every heading with its figure, skipping an empty cell', () => {
    const mei = night.sections[0]?.people[0];
    expect(mei && rowLabel(COLS.sections, personCells(mei))).toBe(
      'Mei Chen, Tables 5, Guests served 38, Trays 31, Requests done 4, Requests declined 1',
    );
  });

  it('reads each Got instead line in turn', () => {
    const chicken = night.ranOut[0];
    expect(chicken && rowLabel(COLS.ranOut, ranOutCells(chicken))).toContain(
      'Got instead Grilled fish · 6, Without Chicken · 3',
    );
  });
});
