import { describe, expect, it } from 'vitest';

import {
  type Analysis,
  type Bulks,
  type Decisions,
  type ImportProblem,
  analyse,
  applyLike,
  columnsOf,
  decide,
  forgetProblem,
  likeCounts,
  likeOffer,
  likeProblems,
  planOf,
  shownHeld,
  shownProblems,
  undecide,
  undoPress,
} from './guestImport.ts';

/** sc-147758's Given: 30 guests, 29 phones with no code, Family 12, Friends 10, Work 8, five “no nuts!!”. */
function given(cells: (at: number, group: string) => string = (_, group) => group): Analysis {
  const groups = [
    ...Array<string>(12).fill('Family'),
    ...Array<string>(10).fill('Friends'),
    ...Array<string>(8).fill('Work'),
  ];
  const rows = groups.map((group, at) => ({
    row: at + 2,
    cells: [
      `Guest ${String(at + 1)}`,
      at === 0 ? '+44 7400 200001' : `07400 2000${String(at + 1).padStart(2, '0')}`,
      cells(at, group),
      at >= 25 ? 'no nuts!!' : '',
    ],
  }));
  const sheet = { headings: ['Name', 'Mobile', 'Group', 'Dietary'], rows };

  return analyse(sheet.rows, columnsOf(sheet), { groups: [], guests: [], homeCountry: null });
}

function first(analysis: Analysis, kind: ImportProblem['kind'], typed?: string): ImportProblem {
  const found = analysis.problems.find(
    (problem) => problem.kind === kind && (typed == null || problem.inFile === typed),
  );
  if (found == null) throw new Error(`no ${kind}`);

  return found;
}

function press(analysis: Analysis, decisions: Decisions, id: string): Decisions {
  const key = decisions[id];
  if (key == null) throw new Error('not decided');

  return applyLike(decisions, likeProblems(analysis.problems, decisions, id), key);
}

function offer(analysis: Analysis, decisions: Decisions, id: string, bulks: Bulks = {}) {
  const problem = analysis.problems.find((one) => one.id === id);
  if (problem == null) throw new Error('no problem');

  return likeOffer(problem, decisions, bulks, likeCounts(analysis.problems, decisions));
}

const open = (analysis: Analysis, decisions: Decisions) =>
  shownProblems(analysis.problems, decisions, 'open').length;

describe('one fix on every problem like it (sc-147758)', () => {
  it('decides the Given in ten presses', () => {
    const analysis = given();
    expect(open(analysis, {})).toBe(64);
    let decisions: Decisions = {};

    const phone = first(analysis, 'noCode');
    decisions = decide(decisions, phone.id, 'addCode');
    expect(offer(analysis, decisions, phone.id)).toEqual({ kind: 'apply', count: 28 });
    decisions = press(analysis, decisions, phone.id);
    expect(open(analysis, decisions)).toBe(35);

    for (const group of ['Family', 'Friends', 'Work']) {
      const one = first(analysis, 'group', group);
      decisions = decide(decisions, one.id, 'createGroup');
      decisions = press(analysis, decisions, one.id);
    }
    const diet = first(analysis, 'dietary');
    const fix = diet.fixes.find((one) => one.key !== 'allergy')?.key ?? '';
    decisions = decide(decisions, diet.id, fix);
    expect(offer(analysis, decisions, diet.id)).toEqual({ kind: 'apply', count: 4 });
    decisions = press(analysis, decisions, diet.id);

    expect(open(analysis, decisions)).toBe(0);
    const plan = planOf(analysis, decisions);
    expect(plan.created).toBe(30);
    expect(plan.rows.every((row) => row.mobile?.countryCode === 'GB')).toBe(true);
    const named = plan.rows.map((row) => (row.group as { name?: string } | null)?.name);
    expect(named.filter((name) => name === 'Family')).toHaveLength(12);
    expect(named.filter((name) => name === 'Friends')).toHaveLength(10);
    expect(named.filter((name) => name === 'Work')).toHaveLength(8);
  });

  it('counts a group cell letter for letter, with its ends trimmed', () => {
    const analysis = given((at, group) => (at === 1 ? 'family' : at === 2 ? 'Family ' : group));
    const one = first(analysis, 'group', 'Family');
    const decisions = decide({}, one.id, 'createGroup');
    const like = likeProblems(analysis.problems, decisions, one.id);

    expect(like).toHaveLength(10);
    expect(like).toContain('4:group');
    expect(like).not.toContain('3:group');
  });

  it('never offers a press after Drop this row, nor on another kind', () => {
    const analysis = given();
    const phone = first(analysis, 'noCode');
    const dropped = decide({}, phone.id, 'drop');

    expect(offer(analysis, dropped, phone.id)).toBeNull();
    expect(likeProblems(analysis.problems, dropped, phone.id)).toEqual([]);
  });

  it('leaves a row dropped through another problem, and one decided another way, as they were', () => {
    const analysis = given();
    const phone = first(analysis, 'noCode');
    let decisions = decide({}, '4:group', 'drop');
    decisions = decide(decisions, '5:noCode', 'phoneEmpty');
    decisions = decide(decisions, phone.id, 'addCode');

    const like = likeProblems(analysis.problems, decisions, phone.id);
    expect(like).toHaveLength(26);
    expect(like).not.toContain('4:noCode');
    expect(like).not.toContain('5:noCode');
    const after = applyLike(decisions, like, 'addCode');
    expect(after['5:noCode']).toBe('phoneEmpty');
    expect(after['4:noCode']).toBeUndefined();
    expect(after['6:group']).toBeUndefined();
  });

  it('Undo all returns what the press decided that it still decides, and the offer is counted afresh', () => {
    const analysis = given();
    const phone = first(analysis, 'noCode');
    const before = decide({}, phone.id, 'addCode');
    const ids = likeProblems(analysis.problems, before, phone.id);
    const decisions = applyLike(before, ids, 'addCode');
    let bulks: Bulks = { [phone.id]: { key: 'addCode', ids } };

    expect(offer(analysis, decisions, phone.id, bulks)).toEqual({ kind: 'undoAll', count: 28 });
    expect(offer(analysis, decisions, '4:noCode', bulks)).toBeNull();

    const one = undecide(decisions, '4:noCode');
    bulks = forgetProblem(bulks, '4:noCode');
    expect(offer(analysis, one, phone.id, bulks)).toEqual({ kind: 'undoAll', count: 27 });
    expect(offer(analysis, decide(one, '4:noCode', 'addCode'), phone.id, bulks)).toEqual({
      kind: 'undoAll',
      count: 27,
    });

    const undone = undoPress(one, bulks, phone.id);
    expect(undone.back).toHaveLength(27);
    expect(undone.decisions).toEqual(before);
    expect(undone.bulks).toEqual({});
    expect(offer(analysis, undone.decisions, phone.id, undone.bulks)).toEqual({
      kind: 'apply',
      count: 28,
    });
  });

  it('Undo on the problem the press sits on leaves the others decided, and Undo all goes', () => {
    const analysis = given();
    const phone = first(analysis, 'noCode');
    const before = decide({}, phone.id, 'addCode');
    const ids = likeProblems(analysis.problems, before, phone.id);
    const decisions = undecide(applyLike(before, ids, 'addCode'), phone.id);
    const bulks = forgetProblem({ [phone.id]: { key: 'addCode', ids } }, phone.id);

    expect(bulks).toEqual({});
    expect(open(analysis, decisions)).toBe(36);
    expect(offer(analysis, decisions, '4:noCode', bulks)).toEqual({ kind: 'apply', count: 1 });
  });

  it('keeps the problem just decided under Still to decide while held', () => {
    const analysis = given();
    const phone = first(analysis, 'noCode');
    const decisions = decide({}, phone.id, 'addCode');

    expect(shownHeld(analysis.problems, decisions, 'open', phone.id)).toHaveLength(64);
    expect(shownHeld(analysis.problems, decisions, 'open', null)).toHaveLength(63);
    expect(shownHeld(analysis.problems, decisions, 'decided', phone.id)).toHaveLength(1);
  });

  it('decides 4,999 problems in one press on a 5,000-row file', () => {
    const rows = Array.from({ length: 5000 }, (_, at) => ({
      row: at + 2,
      cells: [`Guest ${String(at)}`, `07400 ${String(100000 + at)}`],
    }));
    const sheet = { headings: ['Name', 'Mobile'], rows };
    const analysis = analyse(sheet.rows, columnsOf(sheet), {
      groups: [],
      guests: [],
      homeCountry: 'GB',
    });
    const decisions = decide({}, '2:noCode', 'addCode');
    const started = performance.now();
    const after = press(analysis, decisions, '2:noCode');
    const counts = likeCounts(analysis.problems, after);
    const shown = shownProblems(analysis.problems, after, 'open');

    expect(Object.keys(after)).toHaveLength(5000);
    expect(counts.size).toBe(0);
    expect(shown).toHaveLength(0);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
