import { describe, expect, it } from 'vitest';

import {
  COLUMNS,
  IMPORT_PAGES,
  IMPORT_STATES,
  KEPT_CREATED,
  choose,
  decide,
  firstMissing,
  importStart,
  keptImport,
  likelyNumbers,
  missingOf,
  mostCommonCode,
  sampleImport,
  sampleProblems,
  shown,
  summaryOf,
  undo,
} from './guestImport.ts';

describe('the import’s rules (sc-3781)', () => {
  it('draws one row for each problem in the AC’s table', () => {
    const kinds = sampleProblems().map((problem) => problem.kind);

    expect(new Set(kinds)).toEqual(
      new Set([
        'noName',
        'longName',
        'email',
        'noCode',
        'phoneLength',
        'companions',
        'dietary',
        'group',
        'twice',
        'onList',
      ]),
    );
  });

  it('suggests the file’s most common country code, never a fixed one', () => {
    expect(mostCommonCode({ '+44': 3, '+234': 9 })).toBe('+234');
    expect(mostCommonCode({})).toBeNull();
    const fix = sampleProblems({ '+33': 5 }).find((problem) => problem.kind === 'noCode');

    expect(fix?.fixes[0]?.label).toBe('Add +33');
  });

  it('offers each likely number from 1 to 10 the text names', () => {
    expect(likelyNumbers('yes, 2 kids')).toEqual([2]);
    expect(likelyNumbers('plus one or two')).toEqual([1, 2]);
    expect(likelyNumbers('12 of them')).toEqual([]);
  });

  it('counts what will be created with every fix, drop and undo', () => {
    const on = sampleImport();
    const start = summaryOf(on, {});

    expect(start).toMatchObject({ created: 204, open: 10, fixed: 0 });
    const fixed = decide({}, 31, 'suggest');
    expect(summaryOf(on, fixed)).toMatchObject({ created: 205, open: 9, fixed: 1 });
    const dropped = decide(fixed, 57, 'drop');
    expect(summaryOf(on, dropped)).toMatchObject({ created: 205, dropped: 1, open: 8 });
    const skipped = decide(dropped, 118, 'skip');
    expect(summaryOf(on, skipped)).toMatchObject({ created: 205, skipped: 1 });
    expect(summaryOf(on, undo(skipped, 31))).toMatchObject({ created: 204, open: 8 });
  });

  it('counts an updated guest and a merged twin as fixed, never as created', () => {
    const on = sampleImport();
    const both = decide(decide({}, 118, 'update'), 140, 'one');

    expect(summaryOf(on, both)).toMatchObject({ created: 204, fixed: 2, updated: 1 });
  });

  it('filters into Still to decide and Decided', () => {
    const problems = sampleProblems();
    const decisions = decide({}, 14, 'useEmail');

    expect(shown(problems, decisions, 'all')).toHaveLength(10);
    expect(shown(problems, decisions, 'open')).toHaveLength(9);
    expect(shown(problems, decisions, 'decided').map((problem) => problem.row)).toEqual([14]);
  });

  it('says what Columns still misses, and where focus goes', () => {
    expect(missingOf(COLUMNS)).toEqual({ kind: 'undecided', count: 1 });
    expect(firstMissing(COLUMNS)).toBe(6);
    const decided = choose(COLUMNS, 6, 'note');
    expect(missingOf(decided)).toBeNull();
    const twoNames = choose(decided, 6, 'name');
    expect(missingOf(twoNames)).toEqual({ kind: 'twoNames' });
    expect(firstMissing(twoNames)).toBe(6);
    expect(missingOf(choose(decided, 0, 'note'))).toEqual({ kind: 'noName' });
  });

  it('lists the rows to fix in the file’s order, by row number', () => {
    const rows = sampleProblems().map((problem) => problem.row);

    expect(rows).toEqual([...rows].sort((a, b) => a - b));
  });

  it('reopens only the kept rows, with nothing else to create', () => {
    const kept = keptImport();

    expect(kept.problems.map((problem) => problem.row)).toEqual([31, 63, 78, 118]);
    expect(summaryOf(kept, {})).toMatchObject({ created: 0, open: 4 });
  });

  it('says the guests created before the rows were kept stay, as Created counted them', () => {
    const created = importStart('createdKept');

    expect(KEPT_CREATED).toBe(summaryOf(created.on, created.decisions).created);
    expect(importStart('keptDiscard')).toMatchObject({ reopened: true, discarding: true });
  });

  it('links every state from the demo’s home', () => {
    const linked = IMPORT_PAGES.flatMap((page) => page.states.map((state) => state.to));

    for (const state of IMPORT_STATES) {
      expect(linked).toContain(`/demo/guests/import?state=${state}`);
      expect(importStart(state)).toBeDefined();
    }
  });
});
