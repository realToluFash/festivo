import { describe, expect, it } from 'vitest';

import {
  COLUMNS,
  IMPORT_PAGES,
  IMPORT_STATES,
  KEPT_CREATED,
  applyLike,
  choose,
  decide,
  firstMissing,
  forgetRow,
  importStart,
  keptImport,
  likeCounts,
  likeImport,
  likeOffer,
  likeRows,
  likelyNumbers,
  missingOf,
  mostCommonCode,
  sampleImport,
  sampleProblems,
  shown,
  shownHeld,
  stillBulk,
  summaryOf,
  undo,
  undoPress,
  undoRows,
} from './guestImport.ts';
import type { Bulks, Decisions } from './guestImport.ts';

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

describe('one fix on every row like it (sc-147758)', () => {
  const on = likeImport();
  const rowOf = (inFile: string) =>
    on.problems.find((problem) => problem.inFile === inFile)?.row ?? 0;
  const offer = (decisions: Decisions, bulks: Bulks, row: number) => {
    const problem = on.problems.find((one) => one.row === row);
    if (problem == null) throw new Error(`no row ${row}`);

    return likeOffer(problem, decisions, bulks, likeCounts(on.problems, decisions));
  };

  it('counts the open rows like it that offer the same fix, and none for Drop this row', () => {
    expect(likeRows(on.problems, decide({}, 3, 'code'), 3)).toHaveLength(28);
    expect(likeRows(on.problems, decide({}, 3, 'empty'), 3)).toHaveLength(28);
    expect(likeRows(on.problems, decide({}, 3, 'drop'), 3)).toEqual([]);
    expect(likeRows(on.problems, decide({}, 32, 'create'), 32)).toHaveLength(11);
    expect(likeRows(on.problems, decide({}, 62, 'preference'), 62)).toHaveLength(4);
    expect(likeRows(on.problems, {}, 3)).toEqual([]);
  });

  it('matches letter for letter, spaces at either end ignored', () => {
    const cased = likeImport(true);
    const rows = likeRows(cased.problems, decide({}, 32, 'create'), 32);

    expect(rows).toHaveLength(10);
    expect(rows).toContain(34);
    expect(rows).not.toContain(33);
  });

  it('leaves a row decided another way as it was, and offers nothing on other kinds', () => {
    const decisions = decide(decide({}, 4, 'empty'), 3, 'code');

    expect(likeRows(on.problems, decisions, 3)).not.toContain(4);
    expect(likeRows(sampleProblems(), decide({}, 31, 'suggest'), 31)).toEqual([]);
    expect(rowOf('no nuts!!')).toBe(62);
  });

  it('Undo all returns only the rows the press decided that it still decides', () => {
    const before = decide({}, 3, 'code');
    const rows = likeRows(on.problems, before, 3);
    const after = undo(applyLike(before, rows, 'code'), 4);
    const bulk = { key: 'code', rows };

    expect(offer(after, { 3: bulk }, 3)).toEqual({ kind: 'undoAll', count: 27 });
    const back = undoRows(after, stillBulk(bulk, after));

    expect(back).toEqual(before);
    expect(offer(back, {}, 3)).toEqual({ kind: 'apply', count: 28 });
    expect(summaryOf(on, applyLike(before, rows, 'code')).open).toBe(35);
  });

  it('Undo all leaves out a row undone and then decided again by hand', () => {
    const before = decide({}, 3, 'code');
    const rows = likeRows(on.problems, before, 3);
    const bulks = forgetRow({ 3: { key: 'code', rows } }, 4);
    const after = decide(undo(applyLike(before, rows, 'code'), 4), 4, 'code');

    expect(offer(after, bulks, 3)).toEqual({ kind: 'undoAll', count: 27 });
    expect(undoRows(after, stillBulk(bulks[3], after))[4]).toBe('code');
  });

  it('a row Undo all returns leaves its own press, so it offers Apply afresh', () => {
    const before = decide({}, 3, 'code');
    const rows = likeRows(on.problems, before, 3);
    const pressed = undo(applyLike(before, rows, 'code'), 31);
    const twice = applyLike(pressed, likeRows(on.problems, pressed, 4), 'code');
    const bulks = { 3: { key: 'code', rows }, 4: { key: 'code', rows: [31] } };

    expect(offer(twice, bulks, 4)).toEqual({ kind: 'undoAll', count: 1 });
    const back = undoPress(twice, bulks, 3);
    const again = decide(back.decisions, 4, 'code');

    expect(back.bulks[4]).toBeUndefined();
    expect(offer(again, back.bulks, 4)).toEqual({
      kind: 'apply',
      count: likeRows(on.problems, again, 4).length,
    });
    expect(likeRows(on.problems, again, 4).length).toBeGreaterThan(1);
  });

  it('keeps the row just decided under Still to decide while it is held', () => {
    const decisions = decide({}, 3, 'code');

    expect(shownHeld(on.problems, decisions, 'open', 3).map((p) => p.row)).toContain(3);
    expect(shownHeld(on.problems, decisions, 'open', null).map((p) => p.row)).not.toContain(3);
  });

  it('answers a 5,000-row file in one pass', () => {
    const first = on.problems[0];
    if (first == null) throw new Error('no row');
    const many = Array.from({ length: 5_000 }, (_, at) => ({ ...first, row: at + 2 }));
    const rows = likeRows(many, decide({}, 2, 'code'), 2);

    expect(rows).toHaveLength(4_999);
  });

  it('offers each row the count Apply would decide, from one count per render', () => {
    const first = on.problems[0];
    if (first == null) throw new Error('no row');
    const many = Array.from({ length: 5_000 }, (_, at) => ({ ...first, row: at + 2 }));
    const half = Object.fromEntries(
      many.filter((_, at) => at % 2 === 0).map((p) => [p.row, 'code']),
    );
    const counts = likeCounts(many, half);

    expect(likeOffer(many[0] ?? first, half, {}, counts)).toEqual({ kind: 'apply', count: 2_500 });
    expect(likeOffer(many[1] ?? first, half, {}, counts)).toBeNull();
    for (const [decisions, row] of [
      [decide({}, 3, 'code'), 3],
      [decide({}, 32, 'create'), 32],
      [decide(decide({}, 4, 'empty'), 3, 'code'), 3],
      [decide({}, 62, 'preference'), 62],
      [decide({}, 3, 'drop'), 3],
    ] as const) {
      expect(offer(decisions, {}, row)?.count ?? 0).toBe(
        likeRows(on.problems, decisions, row).length,
      );
    }
  });
});

describe('a file row’s phone length names its country in full, with “the” (sc-181268)', () => {
  it('reads “too short for the United Kingdom” on row 57', () => {
    expect(sampleProblems().find((one) => one.row === 57)?.sentence).toBe(
      'This number is too short for the United Kingdom.',
    );
  });
});
